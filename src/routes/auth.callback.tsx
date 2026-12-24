import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({
    meta: [
      { title: "Verifying Authentication · SendCart" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    // 1. Listen for auth state change (exchange OAuth code/token for session)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        void navigate({ to: "/dashboard" });
      }
    });

        let timer: ReturnType<typeof setTimeout> | undefined;

    // 2. Check if session is already hydrated
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        void navigate({ to: "/dashboard" });
      } else {
        // Fallback: If no session after 3 seconds, route to dashboard where user can retry
        timer = setTimeout(() => {
          void navigate({ to: "/dashboard" });
        }, 3000);
      }
    });

    return () => {
      if (timer) clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [navigate]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "var(--background)",
        color: "var(--foreground)",
      }}
    >
      <div
        style={{
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <Loader2 className="animate-spin" size={32} style={{ color: "#F97316" }} />
        <p style={{ fontSize: "14px", fontWeight: 500 }}>Completing authentication…</p>
      </div>
    </div>
  );
}
