import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creditPackPrice, proMonthlyPrice, powerMonthlyPrice } from "@/lib/shop";

export type UpgradeTier = "credits" | "pro" | "power";

export interface VerifyUpgradePayload {
  reference: string;
  tier: UpgradeTier;
}

export interface StartUpgradePayload {
  tier: UpgradeTier;
}

const TIER_CONFIG: Record<UpgradeTier, { amountNaira: number; planType: string }> = {
  credits: { amountNaira: creditPackPrice, planType: "booster_50" },
  pro: { amountNaira: proMonthlyPrice, planType: "pro_monthly" },
  power: { amountNaira: powerMonthlyPrice, planType: "power_monthly" },
};

export const startPaystackUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: StartUpgradePayload) => input)
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const tierConfig = data.tier ? TIER_CONFIG[data.tier] : undefined;

    if (!tierConfig) {
      throw new Error("Invalid upgrade tier.");
    }

    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const randomPart = crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const reference = `SC-TXN-${yearMonth}-${randomPart}`;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Reuse an unconfirmed attempt for the same plan from the last 24 hours
    // so a second tap never hides an earlier transfer.
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: existingPending } = await supabaseAdmin
      .from("platform_transactions")
      .select("reference, amount, plan_type")
      .eq("vendor_id", userId)
      .eq("plan_type", tierConfig.planType)
      .eq("amount", tierConfig.amountNaira)
      .eq("status", "pending")
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPending) {
      return {
        reference: existingPending.reference,
        amountNaira: existingPending.amount,
        planType: existingPending.plan_type,
      };
    }

    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const randomPart = crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const reference = `SC-TXN-${yearMonth}-${randomPart}`;

    const { error } = await supabaseAdmin.from("platform_transactions").insert({
      vendor_id: userId,
      reference,
      amount: tierConfig.amountNaira,
      currency: "NGN",
      plan_type: tierConfig.planType,
      payment_channel: "paystack_bank_transfer",
      status: "pending",
      notes: `Initiated server-side Paystack bank transfer for ${tierConfig.planType}`,
    });

    if (error) {
      throw new Error(`Could not start payment record: ${error.message}`);
    }

    return {
      reference,
      amountNaira: tierConfig.amountNaira,
      planType: tierConfig.planType,
    };
  });

export const verifyPaystackUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: VerifyUpgradePayload) => input)
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const secretKey = process.env["PAYSTACK_SECRET_KEY"];

    if (!secretKey) {
      console.error("[Paystack] Missing PAYSTACK_SECRET_KEY environment variable.");
      throw new Error("Payment gateway is currently not configured on the server.");
    }

    const reference = data.reference?.trim();
    const tierConfig = data.tier ? TIER_CONFIG[data.tier] : undefined;

    if (!reference || !tierConfig) {
      throw new Error("Invalid payload: missing reference or upgrade tier.");
    }

    const expectedAmountKobo = tierConfig.amountNaira * 100;

    // Load supabaseAdmin dynamically inside the server handler (bypasses RLS for secure plan activation)
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Pre-check that this reference belongs to this seller, matches the tier, and is still pending
    const { data: pendingTx, error: lookupErr } = await supabaseAdmin
      .from("platform_transactions")
      .select("id, status, plan_type")
      .eq("reference", reference)
      .eq("vendor_id", userId)
      .maybeSingle();

    if (lookupErr) {
      throw new Error(`Could not look up transaction: ${lookupErr.message}`);
    }

    if (!pendingTx) {
      throw new Error("Payment reference not found for your account.");
    }

    if (pendingTx.plan_type !== tierConfig.planType) {
      throw new Error("Payment reference does not match the selected upgrade plan.");
    }

    if (pendingTx.status !== "pending") {
      throw new Error("This payment reference has already been used.");
    }

    // 2. Server-to-server verification with Paystack
    const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`;
    const res = await fetch(verifyUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("[Paystack] Verification HTTP error:", res.status, errText);
      throw new Error(`Paystack verification request failed with status ${res.status}`);
    }

    const paystackResult = await res.json();

    if (!paystackResult.status || paystackResult.data?.status !== "success") {
      const gatewayMsg =
        paystackResult.data?.gateway_response || paystackResult.message || "Payment not approved";
      throw new Error(`Transaction verification failed: ${gatewayMsg}`);
    }

    const txData = paystackResult.data;

    // Validate Currency
    if (txData.currency !== "NGN") {
      throw new Error(`Invalid transaction currency: expected NGN, received ${txData.currency}`);
    }

    // Validate Amount in Kobo
    if (typeof txData.amount !== "number" || txData.amount < expectedAmountKobo) {
      throw new Error(
        `Underpaid transaction: expected at least ${expectedAmountKobo} Kobo, received ${txData.amount} Kobo.`
      );
    }

    // Validate Paystack metadata belongs to this exact seller and plan
    if (txData.metadata?.vendor_id !== userId) {
      throw new Error("This payment does not belong to your account.");
    }

    if (txData.metadata?.plan_type !== tierConfig.planType) {
      throw new Error("This payment was made for a different upgrade plan.");
    }

    // 3. Atomically mark payment completed and upgrade plan/credits in one DB transaction
    const notes = `Server verified with Paystack. Channel: ${txData.channel || "bank_transfer"}. Paid at: ${txData.paid_at || new Date().toISOString()}`;

    const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc(
      "complete_paystack_upgrade" as never,
      {
        p_reference: reference,
        p_vendor_id: userId,
        p_plan_type: tierConfig.planType,
        p_notes: notes,
      } as never,
    );

    if (rpcErr) {
      throw new Error(rpcErr.message);
    }

    const result = rpcResult as
      | { success: true; tier: "credits"; order_credits: number }
      | { success: true; tier: "pro" | "power"; plan: "pro" | "power"; plan_expires_at: string };

    if (result.tier === "credits") {
      return { success: true, tier: data.tier, order_credits: result.order_credits };
    }

    return {
      success: true,
      tier: data.tier,
      plan: result.plan,
      plan_expires_at: result.plan_expires_at,
    };
  });

export interface AdminVerifyUpgradePayload {
  transactionId: string;
}

const PLAN_TYPE_AMOUNT_NAIRA: Record<string, number> = {
  booster_50: creditPackPrice,
  pro_monthly: proMonthlyPrice,
  power_monthly: powerMonthlyPrice,
};

export const adminVerifyPaystackUpgrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: AdminVerifyUpgradePayload) => input)
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;

    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr || !isAdmin) {
      throw new Error("Forbidden: admin access required.");
    }

    const secretKey = process.env["PAYSTACK_SECRET_KEY"];
    if (!secretKey) {
      throw new Error("Payment gateway is currently not configured on the server.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: tx, error: txErr } = await supabaseAdmin
      .from("platform_transactions")
      .select("id, vendor_id, reference, plan_type, status")
      .eq("id", data.transactionId)
      .maybeSingle();

    if (txErr || !tx) {
      throw new Error("Upgrade request not found.");
    }
    if (tx.status !== "pending") {
      throw new Error("This request has already been reviewed.");
    }

    const expectedAmountNaira = PLAN_TYPE_AMOUNT_NAIRA[tx.plan_type];
    if (!expectedAmountNaira) {
      throw new Error("Unsupported plan type on this transaction.");
    }
    const expectedAmountKobo = expectedAmountNaira * 100;

    const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(tx.reference)}`;
    const res = await fetch(verifyUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      throw new Error(`Paystack did not confirm this payment (HTTP ${res.status}).`);
    }

    const paystackResult = await res.json();
    if (!paystackResult.status || paystackResult.data?.status !== "success") {
      const msg =
        paystackResult.data?.gateway_response ||
        paystackResult.message ||
        "Payment not completed on Paystack";
      throw new Error(`Cannot approve: ${msg}`);
    }

    const txData = paystackResult.data;
    if (txData.currency !== "NGN") {
      throw new Error(`Cannot approve: expected NGN, got ${txData.currency}.`);
    }
    if (typeof txData.amount !== "number" || txData.amount < expectedAmountKobo) {
      throw new Error(
        `Cannot approve: expected at least ${expectedAmountKobo} Kobo, got ${txData.amount} Kobo.`,
      );
    }
    if (txData.metadata?.vendor_id !== tx.vendor_id) {
      throw new Error("Cannot approve: Paystack payment belongs to a different account.");
    }
    if (txData.metadata?.plan_type !== tx.plan_type) {
      throw new Error("Cannot approve: Paystack payment was for a different plan.");
    }

    return {
      verified: true,
      reference: tx.reference,
      channel: txData.channel || "bank_transfer",
      paidAt: txData.paid_at || null,
    };
  });

