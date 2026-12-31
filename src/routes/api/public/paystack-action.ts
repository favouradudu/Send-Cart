import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { creditPackPrice, proMonthlyPrice, powerMonthlyPrice } from "@/lib/shop";
import type { Database } from "@/integrations/supabase/types";

const ALLOWED_ORIGINS = new Set([
  "https://sendcart.vercel.app",
  "https://sendcart.lovable.app",
  "https://id-preview--27c8045e-fa98-440c-b15d-3a1a17eaba0f.lovable.app",
  "http://localhost:8080",
  "http://localhost:5173",
]);

const TIER_CONFIG = {
  credits: { amountNaira: creditPackPrice, planType: "booster_50" },
  pro: { amountNaira: proMonthlyPrice, planType: "pro_monthly" },
  power: { amountNaira: powerMonthlyPrice, planType: "power_monthly" },
} as const;

const PLAN_TYPE_AMOUNT_NAIRA: Record<string, number> = {
  booster_50: creditPackPrice,
  pro_monthly: proMonthlyPrice,
  power_monthly: powerMonthlyPrice,
};

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    tier: z.enum(["credits", "pro", "power"]),
  }),
  z.object({
    action: z.literal("verify"),
    reference: z.string().min(1),
    tier: z.enum(["credits", "pro", "power"]),
  }),
    z.object({
    action: z.literal("admin_verify"),
    transactionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("admin_generate_reset_link"),
    email: z.string().trim().email(),
    reason: z.string().trim().min(4).max(300),
  }),
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://sendcart.vercel.app";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonWithCors(
  body: unknown,
  status: number,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin),
    },
  });
}

function isOpaqueKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createAuthFetch(apiKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (isOpaqueKey(apiKey) && headers.get("Authorization") === `Bearer ${apiKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

export const Route = createFileRoute("/api/public/paystack-action")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const origin = request.headers.get("origin");
        return new Response(null, { status: 204, headers: corsHeaders(origin) });
      },

      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        if (origin && !ALLOWED_ORIGINS.has(origin)) {
          return jsonWithCors({ error: "Origin not allowed." }, 403, origin);
        }

        const supabaseUrl = process.env["SUPABASE_URL"];
        const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!supabaseUrl || !publishableKey) {
          return jsonWithCors({ error: "Server auth is not configured." }, 500, origin);
        }

        const authHeader = request.headers.get("authorization");
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
          return jsonWithCors({ error: "Unauthorized: please sign in again." }, 401, origin);
        }
        const token = authHeader.slice("Bearer ".length).trim();
        if (!token || token.split(".").length !== 3) {
          return jsonWithCors({ error: "Unauthorized: invalid session token." }, 401, origin);
        }

        const supabase = createClient<Database>(supabaseUrl, publishableKey, {
          global: {
            fetch: createAuthFetch(publishableKey),
            headers: { Authorization: `Bearer ${token}` },
          },
          auth: {
            storage: undefined,
            persistSession: false,
            autoRefreshToken: false,
          },
        });

        const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims(token);
        const userId = claimsData?.claims?.sub;
        if (claimsErr || !userId) {
          return jsonWithCors({ error: "Unauthorized: session expired." }, 401, origin);
        }

        let rawBody: unknown;
        try {
          rawBody = await request.json();
        } catch {
          return jsonWithCors({ error: "Invalid JSON body." }, 400, origin);
        }

        const parsed = actionSchema.safeParse(rawBody);
        if (!parsed.success) {
          return jsonWithCors({ error: "Invalid request payload." }, 400, origin);
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const input = parsed.data;

        try {
          if (input.action === "start") {
            const tierConfig = TIER_CONFIG[input.tier];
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
              return jsonWithCors(
                {
                  reference: existingPending.reference,
                  amountNaira: existingPending.amount,
                  planType: existingPending.plan_type,
                },
                200,
                origin,
              );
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
              return jsonWithCors(
                { error: `Could not start payment record: ${error.message}` },
                400,
                origin,
              );
            }

            return jsonWithCors(
              {
                reference,
                amountNaira: tierConfig.amountNaira,
                planType: tierConfig.planType,
              },
              200,
              origin,
            );
          }

          if (input.action === "admin_generate_reset_link") {
            const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
              _user_id: userId,
              _role: "admin",
            });
            if (roleErr || !isAdmin) {
              return jsonWithCors({ error: "Forbidden: admin access required." }, 403, origin);
            }

            const targetEmail = input.email.toLowerCase();
            const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
              type: "recovery",
              email: targetEmail,
              options: {
                redirectTo: "https://sendcart.vercel.app/reset-password",
              },
            });

            if (linkErr || !linkData?.properties?.action_link || !linkData.user) {
              return jsonWithCors(
                { error: linkErr?.message || "Could not generate a reset link for that email." },
                400,
                origin,
              );
            }

            const providers = Array.isArray(linkData.user.app_metadata?.providers)
              ? (linkData.user.app_metadata.providers as string[])
              : [];
            const usesGoogleOnly = providers.includes("google") && !providers.includes("email");

            await supabaseAdmin.from("admin_action_log").insert({
              actor_user_id: userId,
              action: usesGoogleOnly
                ? "checked_google_only_account"
                : "generate_password_reset_link",
              target_table: "auth.users",
              target_id: linkData.user.id,
              reason: input.reason,
              details: { email: targetEmail, providers },
            });

            if (usesGoogleOnly) {
              return jsonWithCors(
                {
                  googleOnly: true,
                  email: targetEmail,
                  message:
                    "This account uses Google sign-in (no password). Tell the seller to tap Continue with Google.",
                },
                200,
                origin,
              );
            }

            return jsonWithCors(
              {
                googleOnly: false,
                email: targetEmail,
                actionLink: linkData.properties.action_link,
              },
              200,
              origin,
            );
          }

          const secretKey = process.env["PAYSTACK_SECRET_KEY"];

          if (!secretKey) {
            return jsonWithCors(
              { error: "Payment gateway is currently not configured on the server." },
              500,
              origin,
            );
          }

          if (input.action === "verify") {
            const reference = input.reference.trim();
            const tierConfig = TIER_CONFIG[input.tier];
            const expectedAmountKobo = tierConfig.amountNaira * 100;

            const { data: pendingTx, error: lookupErr } = await supabaseAdmin
              .from("platform_transactions")
              .select("id, status, plan_type")
              .eq("reference", reference)
              .eq("vendor_id", userId)
              .maybeSingle();

            if (lookupErr) {
              return jsonWithCors(
                { error: `Could not look up transaction: ${lookupErr.message}` },
                400,
                origin,
              );
            }
            if (!pendingTx) {
              return jsonWithCors(
                { error: "Payment reference not found for your account." },
                404,
                origin,
              );
            }
            if (pendingTx.plan_type !== tierConfig.planType) {
              return jsonWithCors(
                { error: "Payment reference does not match the selected upgrade plan." },
                400,
                origin,
              );
            }
           
            if (pendingTx.status === "completed") {
              const { data: rawVendorProfile } = await supabaseAdmin
                .from("profiles")
                .select("order_credits, plan, plan_expires_at" as "order_credits, plan")
                .eq("id", userId)
                .maybeSingle();

              const vendorProfile = rawVendorProfile as {
                order_credits?: number | null;
                plan?: string | null;
                plan_expires_at?: string | null;
              } | null;

              if (input.tier === "credits") {
                return jsonWithCors(
                  {
                    success: true,
                    tier: input.tier,
                    order_credits: vendorProfile?.order_credits ?? 0,
                    alreadyCompleted: true,
                  },
                  200,
                  origin,
                );
              }

              const resolvedPlan =
                vendorProfile?.plan === "power" || vendorProfile?.plan === "pro"
                  ? vendorProfile.plan
                  : input.tier;

              return jsonWithCors(
                {
                  success: true,
                  tier: input.tier,
                  plan: resolvedPlan,
                  plan_expires_at: vendorProfile?.plan_expires_at ?? "",
                  alreadyCompleted: true,
                },
                200,
                origin,
              );
            }

            if (pendingTx.status !== "pending") {
              return jsonWithCors(
                { error: "This payment reference has already been used." },
                409,
                origin,
              );
            }

            const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`;
            const res = await fetch(verifyUrl, {
              method: "GET",
              headers: {
                Authorization: `Bearer ${secretKey}`,
                "Content-Type": "application/json",
              },
            });

            if (!res.ok) {
              return jsonWithCors(
                { error: `Paystack verification request failed with status ${res.status}` },
                502,
                origin,
              );
            }

            const paystackResult = (await res.json()) as {
              status?: boolean;
              message?: string;
              data?: {
                status?: string;
                currency?: string;
                amount?: number;
                channel?: string;
                paid_at?: string;
                gateway_response?: string;
                metadata?: { vendor_id?: string; plan_type?: string };
              };
            };

            if (!paystackResult.status || paystackResult.data?.status !== "success") {
              const gatewayMsg =
                paystackResult.data?.gateway_response ||
                paystackResult.message ||
                "Payment not approved";
              return jsonWithCors(
                { error: `Transaction verification failed: ${gatewayMsg}` },
                400,
                origin,
              );
            }

            const txData = paystackResult.data;
            if (txData.currency !== "NGN") {
              return jsonWithCors(
                { error: `Invalid transaction currency: expected NGN, received ${txData.currency}` },
                400,
                origin,
              );
            }
            if (typeof txData.amount !== "number" || txData.amount < expectedAmountKobo) {
              return jsonWithCors(
                {
                  error: `Underpaid transaction: expected at least ${expectedAmountKobo} Kobo, received ${txData.amount} Kobo.`,
                },
                400,
                origin,
              );
            }
            if (txData.metadata?.vendor_id !== userId) {
              return jsonWithCors(
                { error: "This payment does not belong to your account." },
                403,
                origin,
              );
            }
            if (txData.metadata?.plan_type !== tierConfig.planType) {
              return jsonWithCors(
                { error: "This payment was made for a different upgrade plan." },
                400,
                origin,
              );
            }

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
              return jsonWithCors({ error: rpcErr.message }, 400, origin);
            }

            const result = rpcResult as
              | { success: true; tier: "credits"; order_credits: number }
              | { success: true; tier: "pro" | "power"; plan: "pro" | "power"; plan_expires_at: string };

            if (result.tier === "credits") {
              return jsonWithCors(
                { success: true, tier: input.tier, order_credits: result.order_credits },
                200,
                origin,
              );
            }

            return jsonWithCors(
              {
                success: true,
                tier: input.tier,
                plan: result.plan,
                plan_expires_at: result.plan_expires_at,
              },
              200,
              origin,
            );
          }

          // admin_verify
          const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
            _user_id: userId,
            _role: "admin",
          });
          if (roleErr || !isAdmin) {
            return jsonWithCors({ error: "Forbidden: admin access required." }, 403, origin);
          }

          const { data: tx, error: txErr } = await supabaseAdmin
            .from("platform_transactions")
            .select("id, vendor_id, reference, plan_type, status")
            .eq("id", input.transactionId)
            .maybeSingle();

          if (txErr || !tx) {
            return jsonWithCors({ error: "Upgrade request not found." }, 404, origin);
          }
          if (tx.status !== "pending") {
            return jsonWithCors({ error: "This request has already been reviewed." }, 409, origin);
          }

          const expectedAmountNaira = PLAN_TYPE_AMOUNT_NAIRA[tx.plan_type];
          if (!expectedAmountNaira) {
            return jsonWithCors({ error: "Unsupported plan type on this transaction." }, 400, origin);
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
            return jsonWithCors(
              { error: `Paystack did not confirm this payment (HTTP ${res.status}).` },
              502,
              origin,
            );
          }

          const paystackResult = (await res.json()) as {
            status?: boolean;
            message?: string;
            data?: {
              status?: string;
              currency?: string;
              amount?: number;
              channel?: string;
              paid_at?: string;
              gateway_response?: string;
              metadata?: { vendor_id?: string; plan_type?: string };
            };
          };

          if (!paystackResult.status || paystackResult.data?.status !== "success") {
            const msg =
              paystackResult.data?.gateway_response ||
              paystackResult.message ||
              "Payment not completed on Paystack";
            return jsonWithCors({ error: `Cannot approve: ${msg}` }, 400, origin);
          }

          const txData = paystackResult.data;
          if (txData.currency !== "NGN") {
            return jsonWithCors(
              { error: `Cannot approve: expected NGN, got ${txData.currency}.` },
              400,
              origin,
            );
          }
          if (typeof txData.amount !== "number" || txData.amount < expectedAmountKobo) {
            return jsonWithCors(
              {
                error: `Cannot approve: expected at least ${expectedAmountKobo} Kobo, got ${txData.amount} Kobo.`,
              },
              400,
              origin,
            );
          }
          if (txData.metadata?.vendor_id !== tx.vendor_id) {
            return jsonWithCors(
              { error: "Cannot approve: Paystack payment belongs to a different account." },
              400,
              origin,
            );
          }
          if (txData.metadata?.plan_type !== tx.plan_type) {
            return jsonWithCors(
              { error: "Cannot approve: Paystack payment was for a different plan." },
              400,
              origin,
            );
          }

          return jsonWithCors(
            {
              verified: true,
              reference: tx.reference,
              channel: txData.channel || "bank_transfer",
              paidAt: txData.paid_at || null,
            },
            200,
            origin,
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Payment request failed.";
          return jsonWithCors({ error: message }, 500, origin);
        }
      },
    },
  },
});
