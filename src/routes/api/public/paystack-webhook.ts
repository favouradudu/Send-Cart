import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";
import { creditPackPrice, proMonthlyPrice, powerMonthlyPrice } from "@/lib/shop";

const PLAN_TYPE_AMOUNT_NAIRA: Record<string, number> = {
  booster_50: creditPackPrice,
  pro_monthly: proMonthlyPrice,
  power_monthly: powerMonthlyPrice,
};

const paystackWebhookSchema = z.object({
  event: z.string(),
  data: z.object({
    reference: z.string().min(1),
    status: z.string(),
    amount: z.number(),
    currency: z.string(),
    channel: z.string().optional().nullable(),
    paid_at: z.string().optional().nullable(),
    metadata: z
      .object({
        vendor_id: z.string().uuid().optional(),
        plan_type: z.string().optional(),
      })
      .optional()
      .nullable(),
  }),
});

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secretKey = process.env["PAYSTACK_SECRET_KEY"];
        if (!secretKey) {
          console.error("[Paystack webhook] Missing PAYSTACK_SECRET_KEY");
          return new Response("Webhook not configured", { status: 500 });
        }

        const signature = request.headers.get("x-paystack-signature");
        const rawBody = await request.text();

        const expectedSignature = createHmac("sha512", secretKey).update(rawBody).digest("hex");
        const sigBuf = Buffer.from(signature ?? "", "utf8");
        const expBuf = Buffer.from(expectedSignature, "utf8");

        if (!signature || sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        const parsed = paystackWebhookSchema.safeParse(parsedBody);
        if (!parsed.success) {
          return new Response("Invalid payload", { status: 400 });
        }

        const { event, data } = parsed.data;
        if (event !== "charge.success" || data.status !== "success") {
          return Response.json({ received: true });
        }

        const vendorId = data.metadata?.vendor_id;
        const planType = data.metadata?.plan_type;
        const expectedNaira = planType ? PLAN_TYPE_AMOUNT_NAIRA[planType] : undefined;

        if (!vendorId || !planType || !expectedNaira) {
          return Response.json({ received: true, ignored: "non-upgrade-payment" });
        }

        if (data.currency !== "NGN" || data.amount < expectedNaira * 100) {
          console.error("[Paystack webhook] Amount/currency mismatch", {
            reference: data.reference,
            currency: data.currency,
            amount: data.amount,
          });
          return Response.json({ received: true, ignored: "amount-or-currency-mismatch" });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: tx } = await supabaseAdmin
          .from("platform_transactions")
          .select("id, vendor_id, plan_type, status")
          .eq("reference", data.reference)
          .eq("vendor_id", vendorId)
          .eq("plan_type", planType)
          .maybeSingle();

        if (!tx) {
          return Response.json({ received: true, ignored: "transaction-not-found" });
        }

        if (tx.status !== "pending") {
          return Response.json({ received: true, alreadyProcessed: true });
        }

        const notes = `Auto-confirmed via Paystack webhook. Channel: ${data.channel || "bank_transfer"}. Paid at: ${data.paid_at || new Date().toISOString()}`;

        const { error: rpcErr } = await supabaseAdmin.rpc(
          "complete_paystack_upgrade" as never,
          {
            p_reference: data.reference,
            p_vendor_id: vendorId,
            p_plan_type: planType,
            p_notes: notes,
          } as never,
        );

        if (rpcErr && !rpcErr.message.toLowerCase().includes("already been used")) {
          console.error("[Paystack webhook] RPC failed", rpcErr.message);
          return new Response("Upgrade failed", { status: 500 });
        }

        return Response.json({ received: true });
      },
    },
  },
});
