import { type FormEvent, useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { SendCartLogo } from "@/components/SendCartLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset Password · SendCart" },
      {
        name: "description",
        content: "Set a new password for your SendCart seller account.",
      },
      { property: "og:title", content: "Reset Password · SendCart" },
      {
        property: "og:description",
        content: "Set a new password for your SendCart seller account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    const isRecoveryHash = hash.includes("type=recovery");

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (isRecoveryHash && session)) {
        setStatus("ready");
      }
    });

    let timer: ReturnType<typeof setTimeout> | undefined;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && isRecoveryHash) {
        setStatus("ready");
      } else if (isRecoveryHash) {
        // Wait briefly for the auth client to finish exchanging the recovery token
        timer = setTimeout(() => {
          supabase.auth.getSession().then(({ data }) => {
            setStatus(data.session ? "ready" : "invalid");
          });
        }, 2500);
      } else if (session) {
        // Recovery hash may already have been consumed before mount
        setStatus("ready");
      } else {
        setStatus("invalid");
      }
    });

    return () => {
      if (timer) clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password updated! Taking you to your dashboard.");
      void navigate({ to: "/dashboard" });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update your password."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <Link to="/dashboard" className="auth-back-link">
        <ArrowRight className="back-arrow" aria-hidden="true" />
        Back to sign in
      </Link>
      <div style={{ position: "absolute", top: "20px", right: "clamp(20px, 5vw, 60px)" }}>
        <ThemeToggle />
      </div>

      <div className="auth-card">
        <div style={{ marginBottom: "20px" }}>
          <SendCartLogo size="md" />
        </div>

        {status === "checking" ? (
          <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "24px 0" }}>
            <Loader2 className="animate-spin" size={18} aria-hidden="true" />
            <span style={{ fontSize: "13px", color: "var(--muted-foreground)" }}>
              Checking your reset link…
            </span>
          </div>
        ) : status === "invalid" ? (
          <>
            <p className="eyebrow">
              <span aria-hidden="true" />
              <span>Link expired</span>
            </p>
            <h1>Reset link unavailable.</h1>
            <p className="auth-description">
              This password reset link is missing or has expired. Go back to the sign-in screen and request a fresh one.
            </p>
            <Button asChild className="auth-submit">
              <Link to="/dashboard">Back to sign in</Link>
            </Button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <p className="eyebrow">
              <span aria-hidden="true" />
              <span>Account recovery</span>
            </p>
            <h1>Set a new password.</h1>
            <p className="auth-description">
              Choose a new password for your SendCart seller account.
            </p>

            <Label htmlFor="new-password">New password</Label>
            <div style={{ position: "relative" }}>
              <Input
                id="new-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete="new-password"
                required
                minLength={6}
                style={{ paddingRight: "38px" }}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "transparent",
                  border: 0,
                  cursor: "pointer",
                  color: "var(--muted-foreground)",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input
              id="confirm-password"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              required
              minLength={6}
            />

            <Button type="submit" className="auth-submit" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  Updating password…
                </>
              ) : (
                <>
                  <Lock aria-hidden="true" />
                  Update password
                </>
              )}
            </Button>

            <p className="auth-switch">
              Remembered your password?{" "}
              <Link to="/dashboard" style={{ color: "var(--foreground)", fontWeight: 600 }}>
                Sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
