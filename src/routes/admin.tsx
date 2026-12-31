import { useEffect, useState } from "react";
import { SendCartLogo } from "@/components/SendCartLogo";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ShieldAlert,
  ShieldCheck,
  Store,
  ShoppingBag,
  TrendingUp,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  LogOut,
  Sliders,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Mail,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { formatNaira } from "@/lib/shop";
import { adminVerifyPaystackUpgrade, adminGenerateResetLink } from "@/lib/paystack-client";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "SendCart God-Eye · Admin Command Office" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminOfficeRoute,
});

type DashboardSummary = {
  vendors_total: number;
  stores_active: number;
  products_total: number;
  products_live: number;
  orders_total: number;
  orders_today: number;
  gmv_total: number;
  gmv_today: number;
  upgrade_requests_pending: number;
  upgrade_amount_pending: number;
  platform_revenue_verified: number;
};

type VendorRow = {
  id: string;
  store_name: string;
  store_slug: string;
  plan: string;
  order_credits: number;
  store_active: boolean;
  whatsapp_phone: string;
  created_at: string;
};

type UpgradeTransaction = {
  id: string;
  reference: string;
  vendor_id: string;
  plan_type: string;
  amount: number;
  currency: string;
  status: string;
  notes: string | null;
  created_at: string;
};

type OrderRow = {
  id: string;
  order_number: string;
  vendor_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_zone: string;
  total: number;
  status: string;
  created_at: string;
};

type ActionLogRow = {
  id: string;
  actor_user_id: string;
  action: string;
  target_table: string;
  target_id: string;
  reason: string;
  details: any;
  created_at: string;
};

function AdminOfficeRoute() {
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // Sign-in state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  
  // Admin Data State
  const [activeTab, setActiveTab] = useState<"upgrades" | "vendors" | "orders" | "feedback" | "audit">("upgrades");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [upgrades, setUpgrades] = useState<UpgradeTransaction[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [logs, setLogs] = useState<ActionLogRow[]>([]);
  const [vendorSearch, setVendorSearch] = useState("");
  const [showStaleUpgrades, setShowStaleUpgrades] = useState(false);
  
  // Action Dialogs
  const [reviewDialog, setReviewDialog] = useState<{ open: boolean; tx: UpgradeTransaction | null; approve: boolean }>({
    open: false,
    tx: null,
    approve: true,
  });
  const [creditDialog, setCreditDialog] = useState<{ open: boolean; vendor: VendorRow | null }>({
    open: false,
    vendor: null,
  });
  const [creditDelta, setCreditDelta] = useState<number>(50);
  const [actionReason, setActionReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [generatedResetLink, setGeneratedResetLink] = useState("");
  const [resetResultNote, setResetResultNote] = useState("");
  const [resetError, setResetError] = useState("");
  
  useEffect(() => {
    let active = true;

    const verifyUser = async (user: any) => {
      setCurrentUser(user);
      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (!active) return;

      if (roleData) {
        setIsAdmin(true);
        await loadDashboardData();
      } else {
        setIsAdmin(false);
      }
      setLoading(false);
    };

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (session?.user) {
        await verifyUser(session.user);
      } else if (event === "SIGNED_OUT") {
        setCurrentUser(null);
        setIsAdmin(false);
        setLoading(false);
      }
    });

    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) {
        void verifyUser(data.user);
      } else if (active) {
        setLoading(false);
      }
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const loadDashboardData = async () => {
    try {
      const { data: sumData, error: sumErr } = await (supabase.rpc as any)("admin_get_dashboard_summary");
      if (!sumErr && sumData) setSummary(sumData as DashboardSummary);

      const { data: upgData } = await supabase
        .from("platform_transactions")
        .select("*")
        .order("created_at", { ascending: false });
      if (upgData) setUpgrades(upgData as UpgradeTransaction[]);

      const { data: vndData } = await supabase
        .from("profiles")
        .select("id, store_name, store_slug, plan, order_credits, store_active, whatsapp_phone, created_at")
        .order("created_at", { ascending: false });
      if (vndData) setVendors(vndData as VendorRow[]);

      const { data: ordData } = await supabase
        .from("orders")
        .select("id, order_number, vendor_id, customer_name, customer_phone, delivery_zone, total, status, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (ordData) setOrders(ordData as OrderRow[]);

      const { data: logData } = await supabase
        .from("admin_action_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (logData) setLogs(logData as ActionLogRow[]);
      
      const { data: feedbackData } = await supabase
        .from("feedback_messages")
        .select("*")
        .order("created_at", { ascending: false });
      setFeedbacks(feedbackData || []);
      
   } catch (e: any) {
      toast.error(e.message || "Failed to load admin data");
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Signed in");
    }
    setAuthLoading(false);
  };

    const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/admin`,
        },
      });
      if (error) throw error;
    } catch (err: any) {
      toast.error(err.message || "Failed to initiate Google sign-in");
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setIsAdmin(false);
    toast.success("Signed out");
  };

  const handleReviewUpgrade = async () => {
    if (!reviewDialog.tx || !actionReason.trim()) {
      toast.error("Please provide an audit reason of at least 4 characters.");
      return;
    }
    setSubmittingAction(true);
    try {
      let reason = actionReason.trim();
      if (reviewDialog.approve) {
        const verified = await adminVerifyPaystackUpgrade({
          data: { transactionId: reviewDialog.tx.id },
        });
        reason = `${reason} (Paystack verified: ${verified.reference}, ${verified.channel})`;
      }
      const { error } = await (supabase.rpc as any)("admin_review_upgrade", {
        p_transaction_id: reviewDialog.tx.id,
        p_approve: reviewDialog.approve,
        p_reason: reason,
      });
      if (error) throw error;
      toast.success(reviewDialog.approve ? "Payment verified & upgrade approved!" : "Upgrade rejected.");
      setReviewDialog({ open: false, tx: null, approve: true });
      setActionReason("");
      await loadDashboardData();
    } catch (err: any) {
      toast.error(err.message || "Failed to review upgrade");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAdjustCredits = async () => {
    if (!creditDialog.vendor || !actionReason.trim()) {
      toast.error("Please provide an audit reason.");
      return;
    }
    setSubmittingAction(true);
    try {
      const { error } = await (supabase.rpc as any)("admin_adjust_vendor_credits", {
        p_vendor_id: creditDialog.vendor.id,
        p_delta: creditDelta,
        p_reason: actionReason.trim(),
      });
      if (error) throw error;
      toast.success(`Adjusted ${creditDelta > 0 ? "+" : ""}${creditDelta} credits for ${creditDialog.vendor.store_name}`);
      setCreditDialog({ open: false, vendor: null });
      setActionReason("");
      await loadDashboardData();
    } catch (err: any) {
      toast.error(err.message || "Failed to adjust credits");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleToggleStoreStatus = async (vendor: VendorRow) => {
    const newStatus = !vendor.store_active;
    const reason = prompt(`Enter reason to ${newStatus ? "ACTIVATE" : "SUSPEND"} store "${vendor.store_name}":`);
    if (!reason || reason.trim().length < 4) {
      toast.error("An administrative reason is required.");
      return;
    }
    try {
      const { error } = await (supabase.rpc as any)("admin_update_vendor", {
        p_vendor_id: vendor.id,
        p_field: "store_active",
        p_value: { value: newStatus },
        p_reason: reason.trim(),
      });
      if (error) throw error;
      toast.success(`Store ${newStatus ? "activated" : "suspended"}.`);
      await loadDashboardData();
    } catch (err: any) {
      toast.error(err.message || "Failed to toggle store status");
    }
  };

  const handleUpdateFeedbackStatus = async (id: string, newStatus: "replied" | "resolved" | "unread") => {
    const { error } = await supabase
      .from("feedback_messages")
      .update({ status: newStatus })
      .eq("id", id);
    if (error) {
      toast.error("Could not update status");
    } else {
      toast.success(`Marked feedback as ${newStatus}`);
      setFeedbacks((prev) => prev.map((f) => (f.id === id ? { ...f, status: newStatus } : f)));
    }
  };
  
 if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-950 text-stone-200">
        <RefreshCw className="h-6 w-6 animate-spin text-amber-500" />
      </div>
    );
  }

  // Not logged in: Show Admin Sign In
  if (!currentUser) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-950 px-4 text-stone-100">
        <div className="w-full max-w-sm rounded-2xl border border-stone-800 bg-stone-900 p-8 shadow-2xl">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">SendCart Admin Office</h1>
            <p className="mt-1 text-xs text-stone-400">Platform Command & God-Eye Oversight</p>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={authLoading}
            onClick={handleGoogleSignIn}
            className="w-full border-stone-700 bg-stone-800 text-stone-100 hover:bg-stone-700 font-medium flex items-center justify-center gap-2 mb-4"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
            </svg>
            Continue with Google
          </Button>

          <div className="relative my-4 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-stone-800" /></div>
            <span className="relative bg-stone-900 px-2 text-[11px] uppercase tracking-wider text-stone-500">or admin credentials</span>
          </div>

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-300">Admin Email</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hellosendcart@gmail.com"
                required
                className="border-stone-700 bg-stone-950 text-stone-100 placeholder:text-stone-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-300">Password</label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="border-stone-700 bg-stone-950 text-stone-100"
              />
            </div>
            <Button type="submit" disabled={authLoading} className="w-full bg-amber-500 text-stone-950 hover:bg-amber-400 font-semibold">
              {authLoading ? "Verifying..." : "Access God-Eye"}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // Logged in but not superadmin
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-950 px-4 text-stone-100">
        <div className="w-full max-w-md rounded-2xl border border-rose-900/40 bg-stone-900 p-8 text-center shadow-2xl">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-rose-500" />
          <h2 className="text-xl font-bold">Unauthorized Admin Access</h2>
          <p className="mt-2 text-sm text-stone-400">
            Signed in as <span className="font-mono text-amber-400">{currentUser.email}</span>. This account does not possess the <code className="text-xs bg-stone-800 px-1 py-0.5 rounded text-rose-300">admin</code> role in <code className="text-xs bg-stone-800 px-1 py-0.5 rounded text-stone-300">public.user_roles</code>.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="outline" onClick={handleSignOut} className="border-stone-700 text-stone-300 hover:bg-stone-800">
              Sign Out
            </Button>
            <Link to="/dashboard" className="inline-flex items-center justify-center rounded-md bg-stone-800 px-4 py-2 text-sm text-stone-200 hover:bg-stone-700">
              Go to Vendor Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const filteredVendors = vendors.filter(
    (v) =>
      v.store_name?.toLowerCase().includes(vendorSearch.toLowerCase()) ||
      v.store_slug?.toLowerCase().includes(vendorSearch.toLowerCase()) ||
      v.id.includes(vendorSearch)
  );

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      {/* Top God-Eye Nav */}
      <header className="border-b border-stone-800/80 bg-stone-900/60 backdrop-blur sticky top-0 z-40 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <a href="/admin" className="no-underline">
            <SendCartLogo size="md" variant="dark" />
          </a>
          <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
            GOD-EYE ACTIVE
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Notification Bell */}
          <button
            type="button"
            onClick={() => setActiveTab("feedback")}
            className="relative p-2 rounded-lg text-stone-300 hover:text-stone-100 hover:bg-stone-800 transition-colors"
            title="Feedback & Support Inbox"
          >
            <Bell className="h-4 w-4" />
            {feedbacks.filter((f) => f.status === "unread").length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white shadow-sm ring-2 ring-stone-950 animate-pulse">
                {feedbacks.filter((f) => f.status === "unread").length}
              </span>
            )}
          </button>

          <Button variant="ghost" size="sm" onClick={loadDashboardData} className="text-stone-400 hover:text-stone-200 hover:bg-stone-800 text-xs">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
          </Button>
          <div className="text-right hidden sm:block">
            <p className="text-xs font-mono text-stone-300">{currentUser.email}</p>
            <p className="text-[10px] text-stone-500">Superadmin</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleSignOut} className="border-stone-800 bg-stone-900 text-stone-300 hover:bg-stone-800 text-xs">
            <LogOut className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Real-time KPI summary */}
        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-stone-800 bg-stone-900/40 p-4">
              <div className="flex items-center justify-between text-stone-400 mb-1">
                <span className="text-xs font-medium uppercase tracking-wider">Platform GMV</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-emerald-400">{formatNaira(summary.gmv_total)}</p>
              <p className="text-[11px] text-stone-400 mt-1">Today: <span className="text-stone-200">{formatNaira(summary.gmv_today)}</span></p>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-900/40 p-4">
              <div className="flex items-center justify-between text-stone-400 mb-1">
                <span className="text-xs font-medium uppercase tracking-wider">Total Orders</span>
                <ShoppingBag className="h-4 w-4 text-sky-400" />
              </div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-stone-100">{summary.orders_total}</p>
              <p className="text-[11px] text-stone-400 mt-1">Today: <span className="text-stone-200">{summary.orders_today} orders</span></p>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-900/40 p-4">
              <div className="flex items-center justify-between text-stone-400 mb-1">
                <span className="text-xs font-medium uppercase tracking-wider">Vendors / Stores</span>
                <Store className="h-4 w-4 text-amber-400" />
              </div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-stone-100">{summary.vendors_total}</p>
              <p className="text-[11px] text-stone-400 mt-1">Active: <span className="text-emerald-400">{summary.stores_active} stores live</span></p>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-900/40 p-4">
              <div className="flex items-center justify-between text-stone-400 mb-1">
                <span className="text-xs font-medium uppercase tracking-wider">Pending Upgrades</span>
                <Clock className="h-4 w-4 text-amber-400" />
              </div>
              <p className="text-xl sm:text-2xl font-bold font-mono text-amber-400">{formatNaira(summary.upgrade_amount_pending)}</p>
              <p className="text-[11px] text-stone-400 mt-1">{summary.upgrade_requests_pending} waiting review</p>
            </div>
          </div>
        )}

        {/* Tab Selector */}
        <div className="flex gap-2 border-b border-stone-800 pb-2 overflow-x-auto text-sm">
          <button
            onClick={() => setActiveTab("upgrades")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              activeTab === "upgrades" ? "bg-amber-500 text-stone-950" : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            Pending Upgrades ({upgrades.filter((u) => u.status === "pending" && Date.now() - new Date(u.created_at).getTime() <= 24 * 60 * 60 * 1000).length})
          </button>
          <button
            onClick={() => setActiveTab("vendors")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              activeTab === "vendors" ? "bg-amber-500 text-stone-950" : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            All Vendors ({vendors.length})
          </button>
          <button
            onClick={() => setActiveTab("orders")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              activeTab === "orders" ? "bg-amber-500 text-stone-950" : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            Global Orders ({orders.length})
          </button>
          <button
            onClick={() => setActiveTab("feedback")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "feedback" ? "bg-amber-500 text-stone-950" : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            Feedback Inbox
            {feedbacks.filter((f) => f.status === "unread").length > 0 && (
              <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                {feedbacks.filter((f) => f.status === "unread").length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("audit")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              activeTab === "audit" ? "bg-amber-500 text-stone-950" : "text-stone-400 hover:text-stone-200 hover:bg-stone-900"
            }`}
          >
            Audit Trail ({logs.length})
          </button>
        </div>

        {/* TAB 1: PENDING UPGRADES */}
        {activeTab === "upgrades" && (() => {
          const allPending = upgrades.filter((u) => u.status === "pending");
          const cutoffMs = 24 * 60 * 60 * 1000;
          const recentPending = allPending.filter((u) => Date.now() - new Date(u.created_at).getTime() <= cutoffMs);
          const staleCount = allPending.length - recentPending.length;
          const displayedPending = showStaleUpgrades ? allPending : recentPending;

          return (
          <div className="rounded-xl border border-stone-800 bg-stone-900/30 overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-stone-100">Bank Transfer Upgrades & Credit Requests</h3>
                <p className="text-xs text-stone-400">Approving verifies payment with Paystack first. Attempts older than 24 hours are hidden.</p>
              </div>
              {staleCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStaleUpgrades((prev) => !prev)}
                  className="text-xs text-stone-400 hover:text-stone-200 underline whitespace-nowrap"
                >
                  {showStaleUpgrades ? "Hide older than 24h" : `Show ${staleCount} older`}
                </button>
              )}
            </div>

            {displayedPending.length === 0 ? (
              <div className="p-8 text-center text-sm text-stone-500">
                {staleCount > 0
                  ? `No pending attempts from the last 24 hours (${staleCount} older hidden).`
                  : "No pending upgrade requests right now."}
              </div>
            ) : (
              <div className="divide-y divide-stone-800">
                {displayedPending.map((tx) => {
                    const vendor = vendors.find((v) => v.id === tx.vendor_id);
                    return (
                      <div key={tx.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                              {tx.reference}
                            </span>
                            <span className="text-xs text-stone-400 font-medium">Plan: <strong className="text-stone-200">{tx.plan_type}</strong></span>
                            <span className="text-xs font-bold font-mono text-emerald-400">{formatNaira(tx.amount)}</span>
                          </div>
                          <p className="text-sm font-medium text-stone-200">
                            Vendor: <span className="text-amber-200">{vendor ? vendor.store_name : tx.vendor_id}</span>
                            {vendor && (
                              <Link to="/s/$storeSlug" params={{ storeSlug: vendor.store_slug }} target="_blank" className="ml-2 text-xs text-sky-400 hover:underline">
                                /s/{vendor.store_slug}
                              </Link>
                            )}
                          </p>
                          {tx.notes && <p className="text-xs text-stone-400 font-mono bg-stone-950 p-2 rounded">{tx.notes}</p>}
                          <p className="text-[11px] text-stone-500">Submitted: {new Date(tx.created_at).toLocaleString("en-NG")}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => {
                              setReviewDialog({ open: true, tx, approve: true });
                              setActionReason("Bank transfer verified in SendCart bank account");
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve & Credit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReviewDialog({ open: true, tx, approve: false });
                              setActionReason("No matching bank transfer received");
                            }}
                            className="border-rose-900/60 text-rose-400 hover:bg-rose-950 text-xs"
                          >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" /> Reject
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
         );
        })()}

        {/* TAB 2: VENDORS INSPECTOR */}
        {activeTab === "vendors" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-500" />
                <Input
                  placeholder="Search by store name, slug, or vendor ID..."
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  className="pl-9 bg-stone-900 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs sm:text-sm"
                />
              </div>
              <Button
                variant="outline"
                onClick={() => {
                  setResetEmail("");
                  setResetReason("Verified owner via Gmail");
                  setGeneratedResetLink("");
                  setResetResultNote("");
                  setResetError("");
                  setResetDialogOpen(true);
                }}
                className="border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs h-9"
              >
                Reset link
              </Button>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-900/30 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-900/60 border-b border-stone-800 text-stone-400 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Store</th>
                    <th className="px-4 py-3">Slug</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Credits</th>
                    <th className="px-4 py-3">WhatsApp</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">God-Eye Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800">
                  {filteredVendors.map((vnd) => (
                    <tr key={vnd.id} className="hover:bg-stone-900/40">
                      <td className="px-4 py-3 font-medium text-stone-200">
                        {vnd.store_name}
                        <p className="text-[10px] font-mono text-stone-500">{vnd.id}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Link to="/s/$storeSlug" params={{ storeSlug: vnd.store_slug }} target="_blank" className="text-sky-400 hover:underline flex items-center gap-1">
                          {vnd.store_slug} <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold uppercase tracking-wider text-[11px] text-amber-400">
                          {vnd.plan}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-stone-200">{vnd.order_credits}</td>
                      <td className="px-4 py-3 font-mono text-stone-400">{vnd.whatsapp_phone || "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                          vnd.store_active ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                        }`}>
                          {vnd.store_active ? "LIVE" : "SUSPENDED"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setCreditDialog({ open: true, vendor: vnd });
                            setCreditDelta(50);
                            setActionReason("Goodwill credit top-up");
                          }}
                          className="border-stone-800 bg-stone-900 text-stone-300 hover:bg-stone-800 text-[11px] h-7"
                        >
                          <Sliders className="h-3 w-3 mr-1" /> +/- Credits
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleStoreStatus(vnd)}
                          className={`text-[11px] h-7 ${
                            vnd.store_active
                              ? "border-rose-900/50 text-rose-400 hover:bg-rose-950"
                              : "border-emerald-900/50 text-emerald-400 hover:bg-emerald-950"
                          }`}
                        >
                          {vnd.store_active ? "Suspend" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: GLOBAL ORDERS */}
        {activeTab === "orders" && (
          <div className="rounded-xl border border-stone-800 bg-stone-900/30 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-900/60 border-b border-stone-800 text-stone-400 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Delivery Zone</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Placed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800">
                {orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-stone-900/40">
                    <td className="px-4 py-3 font-mono font-bold text-amber-400">{ord.order_number}</td>
                    <td className="px-4 py-3 text-stone-200">
                      {ord.customer_name}
                      <p className="text-[10px] text-stone-500 font-mono">{ord.customer_phone}</p>
                    </td>
                    <td className="px-4 py-3 text-stone-400">{ord.delivery_zone}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">{formatNaira(ord.total)}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] bg-stone-800 px-2 py-0.5 rounded text-stone-300">
                        {ord.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-stone-500">
                      {new Date(ord.created_at).toLocaleString("en-NG")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: FEEDBACK & INBOX */}
        {activeTab === "feedback" && (
          <div className="rounded-xl border border-stone-800 bg-stone-900/30 overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-stone-100 text-sm">Feedback & Direct Support Desk</h3>
                <p className="text-xs text-stone-400">Incoming notes, feature ideas, and bugs from visitors and vendors.</p>
              </div>
            </div>

            <div className="divide-y divide-stone-800/80">
              {feedbacks.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500">No feedback submitted yet.</div>
              ) : (
                feedbacks.map((item) => {
                  const cleanPhone = (item.sender_contact || "").replace(/\D/g, "");
                  const isPhone = cleanPhone.length >= 10;
                  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                    `Hi ${item.sender_name || "there"}, regarding your SendCart feedback on ${item.category}: "${item.message.slice(0, 50)}..."`
                  )}`;
                  const emailUrl = `mailto:${item.sender_contact}?subject=${encodeURIComponent(
                    `SendCart Feedback Response: ${item.category}`
                  )}&body=${encodeURIComponent(`Hi ${item.sender_name || ""},\n\nThank you for reaching out with your note:\n"${item.message}"\n\n`)}`;

                  return (
                    <div key={item.id} className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 justify-between items-start">
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                              item.category === "issue"
                                ? "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                                : item.category === "idea"
                                ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                                : "bg-blue-500/10 text-blue-400 border border-blue-500/30"
                            }`}
                          >
                            {item.category}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              item.status === "unread"
                                ? "bg-rose-500 text-white"
                                : item.status === "replied"
                                ? "bg-blue-500/20 text-blue-300"
                                : "bg-emerald-500/20 text-emerald-300"
                            }`}
                          >
                            {item.status.toUpperCase()}
                          </span>
                          <span className="text-[11px] text-stone-400 font-mono">
                            {new Date(item.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm text-stone-200 whitespace-pre-wrap">{item.message}</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-400 pt-1">
                          <span>
                            From: <strong className="text-stone-200">{item.sender_name || "Anonymous"}</strong>
                          </span>
                          <span>
                            Contact: <strong className="text-amber-400 font-mono">{item.sender_contact}</strong>
                          </span>
                          {item.page_url && <span className="font-mono text-stone-400">Page: {item.page_url}</span>}
                        </div>
                      </div>

                      <div className="flex sm:flex-col gap-2 shrink-0 w-full sm:w-auto">
                        {isPhone ? (
                          <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs h-8">
                            <a href={whatsappUrl} target="_blank" rel="noreferrer">
                              <MessageSquare className="h-3.5 w-3.5 mr-1" /> Reply on WhatsApp
                            </a>
                          </Button>
                        ) : (
                          <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-500 text-white text-xs h-8">
                            <a href={emailUrl}>
                              <Mail className="h-3.5 w-3.5 mr-1" /> Reply via Email
                            </a>
                          </Button>
                        )}

                        {item.status !== "resolved" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleUpdateFeedbackStatus(item.id, "resolved")}
                            className="border-stone-700 hover:bg-stone-800 text-xs h-8 text-stone-300"
                          >
                            Mark Resolved
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleUpdateFeedbackStatus(item.id, "unread")}
                            className="text-stone-400 hover:text-stone-200 text-xs h-8"
                          >
                            Mark Unread
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: AUDIT TRAIL */}
        {activeTab === "audit" && (
          <div className="rounded-xl border border-stone-800 bg-stone-900/30 divide-y divide-stone-800">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-stone-500">No admin interventions recorded yet.</div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-stone-500 font-mono">{new Date(log.created_at).toLocaleString("en-NG")}</span>
                  </div>
                  <p className="text-xs text-stone-300">
                    Target: <span className="font-mono text-stone-400">{log.target_table} ({log.target_id})</span>
                  </p>
                  <p className="text-xs text-stone-400 italic">"Reason: {log.reason}"</p>
                  {log.details && (
                    <pre className="text-[10px] font-mono bg-stone-950 p-2 rounded text-stone-400 overflow-x-auto">
                      {JSON.stringify(log.details, null, 2)}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* REVIEW UPGRADE DIALOG */}
      <Dialog open={reviewDialog.open} onOpenChange={(open) => !open && setReviewDialog({ open: false, tx: null, approve: true })}>
        <DialogContent className="bg-stone-900 border-stone-800 text-stone-100">
          <DialogHeader>
            <DialogTitle className="text-stone-100">
              {reviewDialog.approve ? "Approve & Credit Vendor" : "Reject Upgrade Request"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-stone-400">
              {reviewDialog.approve
                ? `You are confirming payment for reference "${reviewDialog.tx?.reference}". The vendor's tier or credits will be updated automatically in the database.`
                : `You are declining this transaction. The vendor's plan will remain unchanged.`}
            </p>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Mandatory Audit Reason</label>
              <Textarea
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Reason for approving/rejecting..."
                className="bg-stone-950 border-stone-700 text-stone-100 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewDialog({ open: false, tx: null, approve: true })} className="border-stone-700 text-stone-300">
              Cancel
            </Button>
            <Button
              disabled={submittingAction}
              onClick={handleReviewUpgrade}
              className={reviewDialog.approve ? "bg-emerald-600 hover:bg-emerald-500 text-white" : "bg-rose-600 hover:bg-rose-500 text-white"}
            >
              {submittingAction ? "Processing..." : reviewDialog.approve ? "Confirm Approval" : "Confirm Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADJUST CREDITS DIALOG */}
      <Dialog open={creditDialog.open} onOpenChange={(open) => !open && setCreditDialog({ open: false, vendor: null })}>
        <DialogContent className="bg-stone-900 border-stone-800 text-stone-100">
          <DialogHeader>
            <DialogTitle className="text-stone-100">Adjust Order Credits</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-stone-400">
              Adjust credits for <strong className="text-stone-200">{creditDialog.vendor?.store_name}</strong> (Current: {creditDialog.vendor?.order_credits}).
            </p>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Credits Delta (positive or negative)</label>
              <Input
                type="number"
                value={creditDelta}
                onChange={(e) => setCreditDelta(parseInt(e.target.value, 10) || 0)}
                className="bg-stone-950 border-stone-700 text-stone-100 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Mandatory Audit Reason</label>
              <Textarea
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="e.g. Goodwill topup for onboarding delay"
                className="bg-stone-950 border-stone-700 text-stone-100 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreditDialog({ open: false, vendor: null })} className="border-stone-700 text-stone-300">
              Cancel
            </Button>
            <Button disabled={submittingAction} onClick={handleAdjustCredits} className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold">
              {submittingAction ? "Updating..." : "Apply Adjustment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* GENERATE PASSWORD RESET LINK DIALOG */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="bg-stone-900 border-stone-800 text-stone-100">
          <DialogHeader>
            <DialogTitle className="text-stone-100">Generate Password Reset Link</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-stone-400">
              Only generate a link after confirming the seller emailed from their registered address.
              The link works once and opens <span className="font-mono text-stone-300">/reset-password</span>.
            </p>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Registered Email</label>
              <Input
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="seller@example.com"
                className="bg-stone-950 border-stone-700 text-stone-100 text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Mandatory Audit Reason</label>
              <Textarea
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="e.g. Verified owner via Gmail"
                className="bg-stone-950 border-stone-700 text-stone-100 text-xs"
              />
            </div>
            {resetError && (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                {resetError}
              </p>
            )}
            {resetResultNote && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {resetResultNote}
              </p>
            )}
            {generatedResetLink && (
              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                <p className="text-xs font-medium text-emerald-300">
                  One-time reset link ready — copy and reply in Gmail:
                </p>
                <Input
                  readOnly
                  value={generatedResetLink}
                  className="bg-stone-950 border-stone-700 text-stone-100 font-mono text-[11px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-950 text-xs"
                  onClick={async () => {
                    await navigator.clipboard.writeText(generatedResetLink);
                    toast.success("Reset link copied.");
                  }}
                >
                  Copy link
                </Button>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setResetDialogOpen(false)}
              className="border-stone-700 text-stone-300"
            >
              Close
            </Button>
            <Button
              disabled={resetBusy || !resetEmail.trim() || resetReason.trim().length < 4}
              className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold"
              onClick={async () => {
                setResetBusy(true);
                setGeneratedResetLink("");
                setResetResultNote("");
                setResetError("");
                try {
                  const res = await adminGenerateResetLink({
                    data: { email: resetEmail.trim(), reason: resetReason.trim() },
                  });
                  if (res.googleOnly) {
                    setResetResultNote(res.message);
                  } else {
                    setGeneratedResetLink(res.actionLink);
                    toast.success("One-time reset link generated.");
                  }
                } catch (err) {
                  const message = err instanceof Error ? err.message : "Could not generate reset link.";
                  setResetError(message);
                  toast.error(message);
                } finally {
                  setResetBusy(false);
                }
              }}
            >
              {resetBusy ? "Generating..." : "Generate reset link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
