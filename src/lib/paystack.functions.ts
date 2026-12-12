import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creditPackPrice, proMonthlyPrice, powerMonthlyPrice } from "@/lib/shop";

export type UpgradeTier = "credits" | "pro" | "power";

export interface VerifyUpgradePayload {
  reference: string;
  tier: UpgradeTier;
}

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

    if (!data.reference || !data.tier) {
      throw new Error("Invalid payload: missing reference or upgrade tier.");
    }

    // Determine expected amount in Kobo (1 Naira = 100 Kobo)
    const expectedAmountNaira =
      data.tier === "credits"
        ? creditPackPrice
        : data.tier === "pro"
          ? proMonthlyPrice
          : powerMonthlyPrice;

    const expectedAmountKobo = expectedAmountNaira * 100;

    // Server-to-server verification with Paystack
    const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(data.reference)}`;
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
      const gatewayMsg = paystackResult.data?.gateway_response || paystackResult.message || "Payment not approved";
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

    // Load supabaseAdmin dynamically inside the server handler (bypasses RLS for secure plan activation)
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Update platform_transactions status to success
    await supabaseAdmin
      .from("platform_transactions")
      .update({
        status: "success",
        notes: `Server verified with Paystack. Channel: ${txData.channel || "bank_transfer"}. Paid at: ${txData.paid_at || new Date().toISOString()}`,
      })
      .eq("reference", data.reference)
      .eq("vendor_id", userId);

    // 2. Activate vendor tier or add credits
    if (data.tier === "credits") {
      const { data: currentProfile } = await supabaseAdmin
        .from("profiles")
        .select("order_credits")
        .eq("id", userId)
        .single();

      const updatedCredits = (currentProfile?.order_credits || 0) + 50;

      const { error: updateErr } = await supabaseAdmin
        .from("profiles")
        .update({ order_credits: updatedCredits })
        .eq("id", userId);

      if (updateErr) {
        throw new Error(`Failed to credit account: ${updateErr.message}`);
      }

      return { success: true, tier: data.tier, order_credits: updatedCredits };
    } else {
      const newPlan = data.tier; // "pro" | "power"

      const { error: updateErr } = await supabaseAdmin
        .from("profiles")
        .update({ plan: newPlan })
        .eq("id", userId);

      if (updateErr) {
        throw new Error(`Failed to activate plan: ${updateErr.message}`);
      }

      return { success: true, tier: data.tier, plan: newPlan };
    }
  });
