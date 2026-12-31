import { supabase } from "@/integrations/supabase/client";
import type {
  UpgradeTier,
  StartUpgradePayload,
  VerifyUpgradePayload,
  AdminVerifyUpgradePayload,
} from "@/lib/paystack.functions";

const FALLBACK_PAYMENT_API_BASE = "https://sendcart.lovable.app";

function getPaymentEndpoint(): string {
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".lovable.app")
    ) {
      return `${window.location.origin}/api/public/paystack-action`;
    }
  }
  return `${FALLBACK_PAYMENT_API_BASE}/api/public/paystack-action`;
}

async function callPaymentAction<T>(payload: Record<string, unknown>): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Please sign in again before upgrading.");
  }

  const res = await fetch(getPaymentEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof body["error"] === "string" ? body["error"] : `Payment request failed (${res.status})`;
    throw new Error(msg);
  }

  return body as T;
}

export function startPaystackUpgrade(args: { data: StartUpgradePayload }) {
  return callPaymentAction<{
    reference: string;
    amountNaira: number;
    planType: string;
  }>({
    action: "start",
    tier: args.data.tier,
  });
}

export function verifyPaystackUpgrade(args: { data: VerifyUpgradePayload }) {
  return callPaymentAction<
    | { success: true; tier: UpgradeTier; order_credits: number }
    | { success: true; tier: UpgradeTier; plan: "pro" | "power"; plan_expires_at: string }
  >({
    action: "verify",
    reference: args.data.reference,
    tier: args.data.tier,
  });
}

export function adminVerifyPaystackUpgrade(args: { data: AdminVerifyUpgradePayload }) {
  return callPaymentAction<{
    verified: boolean;
    reference: string;
    channel: string;
    paidAt: string | null;
  }>({
    action: "admin_verify",
    transactionId: args.data.transactionId,
  });
}

export function adminGenerateResetLink(args: { data: { email: string; reason: string } }) {
  return callPaymentAction<
    | { googleOnly: true; email: string; message: string }
    | { googleOnly: false; email: string; actionLink: string }
  >({
    action: "admin_generate_reset_link",
    email: args.data.email,
    reason: args.data.reason,
  });
}
