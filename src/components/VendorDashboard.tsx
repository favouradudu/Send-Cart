import { useEffect, useMemo, useState } from "react";
import { SendCartLogo } from "@/components/SendCartLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FeedbackModal } from "@/components/FeedbackModal";
import { startPaystackUpgrade, verifyPaystackUpgrade } from "@/lib/paystack-client";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Instagram,
  Lock,
  LogOut,
  Minus,
  Package,
  Palette,
  Plus,
  Search,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  creditPackPrice,
  DEFAULT_DELIVERY_ZONES,
  formatNaira,
  freeProductLimit,
  getEffectivePlan,
  getProductImages,
  monthlyOrderLimit,
  parseVariant,
  powerMonthlyPrice,
  proMonthlyPrice,
  proProductLimit,
  formatWhatsAppPhone,
  type ShopProduct,
  type ShopProfile,
} from "@/lib/shop";

type OrderStatus = "pending_confirmation" | "paid" | "dispatched" | "delivered" | "cancelled";
type OrderRecord = Omit<Tables<"orders">, "status"> & { status: OrderStatus };
type VendorAuthMode = "signin" | "signup";
type DashboardTab = "overview" | "products" | "orders" | "settings";

const statusLabels: Record<OrderStatus, string> = {
  pending_confirmation: "Pending confirmation",
  paid: "Payment confirmed",
  dispatched: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled / Unresponsive",
};

const PAYSTACK_LIVE_PUBLIC_KEY = "pk_live_8c3ccd00f010eb636a069f2b1026935e23ffc06d";

function loadPaystackScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as unknown as { PaystackPop?: unknown }).PaystackPop) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src*="paystack.co"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

function compressImage(
  file: File,
  maxDimension = 1400,
  quality = 0.80,
): Promise<{ blob: Blob; ext: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not initialize image processor"));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      // Try modern WebP first (supported by all modern iOS Safari & Android Chrome), fallback to JPEG
      canvas.toBlob(
        (webpBlob) => {
          if (webpBlob && webpBlob.type === "image/webp") {
            resolve({ blob: webpBlob, ext: "webp", mimeType: "image/webp" });
          } else {
            canvas.toBlob(
              (jpegBlob) => {
                if (jpegBlob) {
                  resolve({ blob: jpegBlob, ext: "jpg", mimeType: "image/jpeg" });
                } else {
                  reject(new Error("Could not compress photo"));
                }
              },
              "image/jpeg",
              quality,
            );
          }
        },
        "image/webp",
        quality,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode image"));
    };

    img.src = objectUrl;
  });
              }

export function VendorDashboard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<string>("Good day");
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  useEffect(() => {
    setGreeting(getTimeGreeting());
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const mode = new URLSearchParams(window.location.search).get("mode");
      if (mode === "signup") setAuthMode("signup");
      else if (mode === "signin") setAuthMode("signin");
    }
  }, []);

    const [authMode, setAuthMode] = useState<"signin" | "signup" | "forgot">(() => {
    if (typeof window !== "undefined") {
      const mode = new URLSearchParams(window.location.search).get("mode");
      if (mode === "signup") return "signup";
    }
    return "signin";
  });
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isEmailConfirmed, setIsEmailConfirmed] = useState<boolean>(true);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [profile, setProfile] = useState<ShopProfile | null>(null);
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [monthCount, setMonthCount] = useState(0);
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [orderFilter, setOrderFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [settings, setSettings] = useState<ShopProfile | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [dispatchOrderModal, setDispatchOrderModal] = useState<OrderRecord | null>(null);
  const [dispatchRiderPhone, setDispatchRiderPhone] = useState("");
  const [dispatchWaybillNote, setDispatchWaybillNote] = useState("");
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [dispatchImageUrl, setDispatchImageUrl] = useState<string | null>(null);
  
  type VariantRow = { name: string; price: string };

  const [draftProduct, setDraftProduct] = useState({
    name: "",
    category: "New Arrivals",
    description: "",
    price: "",
    compare_at_price: "",
    price_negotiable: false,
    stock: "",
    variantRows: [] as VariantRow[],
    images: [] as string[],
    imageLinkInput: "",
    visible: true,
  });

  const addVariantRow = (name = "", price = "") => {
    setDraftProduct((prev) => ({
      ...prev,
      variantRows: [...prev.variantRows, { name, price }],
    }));
  };

  const updateVariantRow = (index: number, field: "name" | "price", value: string) => {
    setDraftProduct((prev) => ({
      ...prev,
      variantRows: prev.variantRows.map((row, i) =>
        i === index ? { ...row, [field]: value } : row
      ),
    }));
  };

  const removeVariantRow = (index: number) => {
    setDraftProduct((prev) => ({
      ...prev,
      variantRows: prev.variantRows.filter((_, i) => i !== index),
    }));
  };

  const addImageLink = () => {
    const url = draftProduct.imageLinkInput.trim();
    if (!url) return;
    if (draftProduct.images.length >= 4) {
      toast.error("You can add up to 4 photos per item.");
      return;
    }
    setDraftProduct((prev) => ({
      ...prev,
      images: prev.images.includes(url) ? prev.images : [...prev.images, url],
      imageLinkInput: "",
    }));
  };

  const removeProductImage = (index: number) => {
    setDraftProduct((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };
  
  const [productFilter, setProductFilter] = useState<"all" | "active" | "archived">("all");
  const [newZone, setNewZone] = useState("");
  const [newZoneFee, setNewZoneFee] = useState("");
  const [uploadStep, setUploadStep] = useState<string | null>(null);
  const [upgradeTier, setUpgradeTier] = useState<"credits" | "pro" | "power" | null>(null);
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [pendingUpgrades, setPendingUpgrades] = useState<
    Array<{
      reference: string;
      plan_type: string;
      amount: number;
      created_at: string;
    }>
  >([]);
  const [recheckingUpgrade, setRecheckingUpgrade] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderItems, setOrderItems] = useState<
    Array<{ id: string; product_name: string; quantity: number; unit_price: number; variant: string }>
  >([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const openOrderDetails = async (order: OrderRecord) => {
    setSelectedOrder(order);
    setLoadingItems(true);
    const { data, error } = await supabase
      .from("order_items")
      .select("id, product_name, quantity, unit_price, variant")
      .eq("order_id", order.id);
    if (error) {
      toast.error("Couldn't load items for this order.");
      setOrderItems([]);
    } else {
      setOrderItems(data ?? []);
    }
    setLoadingItems(false);
  };

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const remaining = 4 - draftProduct.images.length;
    if (remaining <= 0) {
      toast.error("You can add up to 4 photos per item.");
      if (event.target) event.target.value = "";
      return;
    }

    const toUpload = files.slice(0, remaining);
    if (!userId) {
      toast.error("Please sign in to upload photos.");
      return;
    }

    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < toUpload.length; i += 1) {
        const file = toUpload[i];
        if (!file || !file.type.startsWith("image/")) {
          toast.error("Please select image files (JPG, PNG, WebP).");
          continue;
        }
        if (file.size > 25 * 1024 * 1024) {
          toast.error("A photo was over 25MB and was skipped.");
          continue;
        }
        setUploadStep(`Shrinking photo ${i + 1}/${toUpload.length}…`);
        const { blob: compressedBlob, ext, mimeType } = await compressImage(file, 1400, 0.80);
        setUploadStep(`Saving photo ${i + 1}/${toUpload.length}…`);
        const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("store-media")
          .upload(filePath, compressedBlob, {
            contentType: mimeType,
            cacheControl: "31536000",
            upsert: true,
          });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from("store-media").getPublicUrl(filePath);
        uploadedUrls.push(urlData.publicUrl);
      }
      if (uploadedUrls.length > 0) {
        setDraftProduct((prev) => ({
          ...prev,
          images: [...prev.images, ...uploadedUrls].slice(0, 4),
        }));
        toast.success(
          uploadedUrls.length === 1
            ? "Photo uploaded successfully!"
            : `${uploadedUrls.length} photos uploaded!`
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Upload failed";
      toast.error(`Could not upload photo: ${message}`);
    } finally {
      setUploadStep(null);
      if (event.target) event.target.value = "";
    }
  };
  
  const handleUpgradeConfirm = async () => {
    if (!userId || !profile || !upgradeTier) return;
    setUpgradeBusy(true);
    try {
      const isLoaded = await loadPaystackScript();
      if (!isLoaded || !(window as unknown as { PaystackPop?: { setup: (opts: unknown) => { openIframe: () => void } } }).PaystackPop) {
        toast.error("Could not load Paystack. Please check your internet connection and try again.");
        setUpgradeBusy(false);
        return;
      }

      const planName =
        upgradeTier === "credits"
          ? "Booster Pack (+50 Order Credits)"
          : upgradeTier === "pro"
            ? "Pro Merchant (Up to 50 Products · Unlimited Orders)"
            : "Power Store (Unlimited Products · Unlimited Orders)";

      // 1. Create the pending transaction and unguessable reference on the server
      const {
        reference: txnReference,
        amountNaira: amount,
        planType,
      } = await startPaystackUpgrade({
        data: { tier: upgradeTier },
      });
      setPendingUpgrades((prev) => {
        const nextItem = {
          reference: txnReference,
          plan_type: planType,
          amount,
          created_at: new Date().toISOString(),
        };
        return [nextItem, ...prev.filter((tx) => tx.reference !== txnReference)];
      });
      

      // 2. Resolve vendor email for the Paystack receipt
      const userEmail =
        (await supabase.auth.getUser()).data.user?.email ||
        `${profile.whatsapp_phone.replace(/\D/g, "") || "vendor"}@sendcart.app`;

      // 3. Launch Paystack Inline restricted exclusively to Bank Transfer
      const paystack = (window as unknown as { PaystackPop: { setup: (opts: unknown) => { openIframe: () => void } } }).PaystackPop.setup({
        key: PAYSTACK_LIVE_PUBLIC_KEY,
        email: userEmail,
        amount: amount * 100, // amount in Kobo
        currency: "NGN",
        channels: ["bank_transfer"],
        ref: txnReference,
        metadata: {
          vendor_id: userId,
          plan_type: planType,
          store_name: profile.store_name,
          custom_fields: [
            { display_name: "Store Name", variable_name: "store_name", value: profile.store_name },
            { display_name: "Plan", variable_name: "plan", value: planName },
          ],
        },
        callback: (response: { reference: string }) => {
          void (async () => {
            try {
              toast.loading("Verifying bank transfer with Paystack...", { id: "paystack-verify" });

                // Server-to-server verification and database activation
              const result = await verifyPaystackUpgrade({
                data: {
                  reference: response.reference,
                  tier: upgradeTier,
                },
              });

              toast.dismiss("paystack-verify");

              // Sync local state from the authoritative server response
              if (
                result.tier === "credits" &&
                "order_credits" in result &&
                typeof result.order_credits === "number"
              ) {
                const credits = result.order_credits;
                setProfile((prev) => (prev ? { ...prev, order_credits: credits } : prev));
                toast.success("50 order credits added to your store! Thank you.");
              } else if ("plan" in result && result.plan) {
                const nextPlan = result.plan;
                const nextExpiry = result.plan_expires_at ?? null;
                setProfile((prev) =>
                  prev
                    ? {
                        ...prev,
                        plan: nextPlan,
                        plan_expires_at: nextExpiry,
                      }
                    : prev,
                );
                toast.success(
                  nextPlan === "power"
                    ? "Your store is upgraded to Power Store!"
                    : "Your store is upgraded to Pro Merchant! Enjoy unlimited orders.",
                );
              }

              setPendingUpgrades((prev) => prev.filter((tx) => tx.reference !== response.reference));
              setUpgradeTier(null);
            } catch (verifyErr: unknown) {
              toast.dismiss("paystack-verify");
              const msg = verifyErr instanceof Error ? verifyErr.message : "Verification failed";
              toast.error(`Payment verification error: ${msg}. Please contact support if your account was debited.`);
            } finally {
              setUpgradeBusy(false);
            }
          })();
        },
        onClose: () => {
          setUpgradeBusy(false);
          toast.info("Window closed. If you already transferred, tap \"I've paid, check again\" on your Overview tab.");
        },
      });

      paystack.openIframe();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Payment initialization failed";
      toast.error(`Could not start payment: ${message}`);
      setUpgradeBusy(false);
    }
  };

  const PLAN_TYPE_TO_TIER: Record<string, "credits" | "pro" | "power"> = {
    booster_50: "credits",
    pro_monthly: "pro",
    power_monthly: "power",
  };

  const handleRecheckPendingUpgrade = async () => {
    if (pendingUpgrades.length === 0) return;
    setRecheckingUpgrade(true);
    toast.loading("Checking your bank transfer with Paystack...", { id: "paystack-recheck" });

    let confirmedAny = false;
    let lastError = "Payment not confirmed yet";
    const confirmedRefs: string[] = [];

    try {
      for (const tx of pendingUpgrades) {
        const tier = PLAN_TYPE_TO_TIER[tx.plan_type];
        if (!tier) continue;
        try {
          const result = await verifyPaystackUpgrade({
            data: { reference: tx.reference, tier },
          });
          confirmedAny = true;
          confirmedRefs.push(tx.reference);

          if (
            result.tier === "credits" &&
            "order_credits" in result &&
            typeof result.order_credits === "number"
          ) {
            const credits = result.order_credits;
            setProfile((prev) => (prev ? { ...prev, order_credits: credits } : prev));
            toast.success("50 order credits added to your store! Thank you.");
          } else if ("plan" in result && result.plan) {
            const nextPlan = result.plan;
            const nextExpiry = result.plan_expires_at ?? null;
            setProfile((prev) =>
              prev
                ? {
                    ...prev,
                    plan: nextPlan,
                    plan_expires_at: nextExpiry,
                  }
                : prev,
            );
            toast.success(
              nextPlan === "power"
                ? "Your store is upgraded to Power Store!"
                : "Your store is upgraded to Pro Merchant! Enjoy unlimited orders.",
            );
          }
          break;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Payment not confirmed yet";
          lastError = msg;
          if (msg.toLowerCase().includes("already been used")) {
            confirmedRefs.push(tx.reference);
          }
        }
    }

      if (confirmedRefs.length > 0) {
        setPendingUpgrades((prev) => prev.filter((tx) => !confirmedRefs.includes(tx.reference)));
      }

      toast.dismiss("paystack-recheck");
      if (!confirmedAny) {
        toast.error(`${lastError}. If your bank just debited you, wait a moment and try again.`);
      }
    } finally {
      setRecheckingUpgrade(false);
    }
  };
  
  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED")) return;
      setUserId(session?.user.id ?? null);
      setUserEmail(session?.user.email ?? null);
      setIsEmailConfirmed(Boolean(session?.user.email_confirmed_at));
    });
    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) {
        setUserId(data.user.id);
        setUserEmail(data.user.email ?? null);
        setIsEmailConfirmed(Boolean(data.user.email_confirmed_at));
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
     if (!userId) {
        setProfile(null);
        setProducts([]);
        setOrders([]);
        setPendingUpgrades([]);
        setLoading(false);
        setIsAdminUser(false);
        return;
      }
      setLoading(true);
      const [profileResult, catalogResult, orderResult, roleResult, pendingTxResult] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("products").select("*").eq("vendor_id", userId).order("created_at", { ascending: false }),
        supabase.from("orders").select("*").eq("vendor_id", userId).order("created_at", { ascending: false }).limit(200),
        supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
        supabase
          .from("platform_transactions")
          .select("reference, plan_type, amount, created_at")
          .eq("vendor_id", userId)
          .eq("status", "pending")
          .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
          .order("created_at", { ascending: false })
      ]);
      if (!active) return;
      setPendingUpgrades(pendingTxResult.data ?? []);
      setIsAdminUser(Boolean(roleResult?.data));
      if (catalogResult.error) toast.error("We couldn’t load your products.");
      if (orderResult.error) toast.error("We couldn’t load your orders.");

      let currentProfile: ShopProfile | null = (profileResult.data as unknown as ShopProfile) ?? null;

      // Auto-provision profile if authenticated user has no profile row yet
      if (!currentProfile) {
        const { data: authUserData } = await supabase.auth.getUser();
        const userEmail = authUserData.user?.email ?? "";
        const emailSlug = (userEmail.split("@")[0] ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase() || "shop";
        const autoSlug = `${emailSlug}-${userId.slice(0, 6)}`;
        const storeName = emailSlug ? emailSlug.charAt(0).toUpperCase() + emailSlug.slice(1) + " Store" : "My Boutique";

        const newProfile = {
          id: userId,
          store_slug: autoSlug,
          store_name: storeName,
          bio: "Welcome! Browse our collection and order directly on WhatsApp.",
          avatar_url: "",
          whatsapp_phone: "",
          instagram_handle: "",
          bank_name: "Access Bank",
          bank_account: "",
          bank_account_name: "",
          delivery_zones: DEFAULT_DELIVERY_ZONES,
          store_active: false,
          plan: "free" as const,
          order_credits: 0,
          store_theme: "modern",
        };

        const { data: created, error: createError } = await supabase
          .from("profiles")
          .insert(newProfile as any)
          .select()
          .maybeSingle();
        
        if (!createError && created) {
          currentProfile = created as unknown as ShopProfile;
          toast.success("Welcome! We set up your starter shop.");
        } else {
          // If insert failed due to network or duplicate, try one final fetch
          const { data: refetched } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
          if (refetched) {
            currentProfile = refetched as unknown as ShopProfile;
          } else {
            toast.error("Could not set up your profile automatically. Please refresh.");
          }
        }
      }

      if (currentProfile) {
        setProfile(currentProfile);
        setSettings(currentProfile);
      }

      setProducts((catalogResult.data ?? []) as unknown as ShopProduct[]);
      const orderRows = (orderResult.data ?? []) as unknown as OrderRecord[];
      setOrders(orderRows);
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      setMonthCount(orderRows.filter((row) => new Date(row.created_at) >= startOfMonth).length);
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId]);
      
  const visibleProducts = useMemo(() => products.filter((product) => product.visible), [products]);
  const activeProductsCount = useMemo(() => products.filter((p) => p.visible).length, [products]);
  const archivedProductsCount = useMemo(() => products.filter((p) => !p.visible).length, [products]);
  const effectivePlan = getEffectivePlan(profile);
  const hasUnlimitedOrders = effectivePlan === "pro" || effectivePlan === "power" || effectivePlan === "unlimited";
  const productLimit = effectivePlan === "power" ? Infinity : effectivePlan === "pro" ? proProductLimit : freeProductLimit;

  const displayedProducts = useMemo(() => {
    if (productFilter === "active") return products.filter((p) => p.visible);
    if (productFilter === "archived") return products.filter((p) => !p.visible);
    return products;
  }, [products, productFilter]);
  const pendingOrders = orders.filter((order) => order.status === "pending_confirmation").length;
    const customerRiskProfiles = useMemo(() => {
    const profiles: Record<
      string,
      { total: number; confirmed: number; pendingOrCancelled: number; isRisk: boolean }
    > = {};

    orders.forEach((ord) => {
      const phoneKey = (ord.customer_phone || "").replace(/\D/g, "");
      if (!phoneKey) return;

      if (!profiles[phoneKey]) {
        profiles[phoneKey] = { total: 0, confirmed: 0, pendingOrCancelled: 0, isRisk: false };
      }

      profiles[phoneKey].total += 1;
      if (ord.status === "paid" || (ord.status as string) === "confirmed" || ord.status === "delivered" || ord.status === "dispatched") {
        profiles[phoneKey].confirmed += 1;
      } else if (ord.status === "pending_confirmation" || ord.status === "cancelled") {
        profiles[phoneKey].pendingOrCancelled += 1;
      }
    });

    // Mark as Risk if a phone number has placed 2+ orders without ever completing or confirming one
    Object.keys(profiles).forEach((k) => {
      const p = profiles[k];
      if (p && p.total >= 2 && p.confirmed === 0) {
        p.isRisk = true;
      }
    });

    return profiles;
  }, [orders]);
  const storeLink = typeof window === "undefined" || !profile ? "" : `${window.location.origin}/s/${profile.store_slug}`;

  const signIn = async () => {
    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${window.location.origin}/dashboard` },
        });
        if (error) throw error;

        // Day 1 Activation: Immediate session entry
        if (data?.session) {
          setUserId(data.session.user.id);
          setUserEmail(data.session.user.email ?? email.trim());
          setIsEmailConfirmed(Boolean(data.session.user.email_confirmed_at));
          toast.success("Welcome! Your shop is ready.");
          return;
        }

        // Automatic fallback: Try instant login with the password just created
        const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (!loginError && loginData?.user) {
          setUserId(loginData.user.id);
          setUserEmail(loginData.user.email ?? email.trim());
          setIsEmailConfirmed(Boolean(loginData.user.email_confirmed_at));
          toast.success("Welcome! Your shop is ready.");
          return;
        }

        setAuthMode("signin");
        toast.info("Your account was created. Please sign in to open your shop.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        const { data } = await supabase.auth.getUser();
        setUserId(data.user?.id ?? null);
        setUserEmail(data.user?.email ?? null);
        setIsEmailConfirmed(Boolean(data.user?.email_confirmed_at));
        toast.success("Welcome back to your shop.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn’t sign you in.");
    } finally {
      setAuthBusy(false);
    }
  };

  const socialSignIn = async (provider: "google") => {
    setAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn’t sign you in.");
      setAuthBusy(false);
    }
  };
  
  const signOut = async () => {
    await supabase.auth.signOut();
    setUserId(null);
    setProfile(null);
    setProducts([]);
    setOrders([]);
    setPendingUpgrades([]);
    setEmail("");
    setPassword("");
    toast.success("You’re signed out.");
  };

  const resetProductForm = (keepCategory?: string) => {
    setDraftProduct({
      name: "",
      category: keepCategory || "New Arrivals",
      description: "",
      price: "",
      compare_at_price: "",
      price_negotiable: false,
      stock: "",
      variantRows: [],
      images: [],
      imageLinkInput: "",
      visible: true,
    });
    setEditingProductId(null);
  };

  const toVariantRows = (variants: string[] | undefined, basePrice: number): VariantRow[] =>
    (variants ?? [])
      .filter(Boolean)
      .map((raw) => {
        const parsed = parseVariant(raw, basePrice);
        return {
          name: parsed.name,
          price: parsed.price !== basePrice ? String(parsed.price) : "",
        };
      });

  const editProduct = (product: ShopProduct) => {
    setDraftProduct({
      name: product.name,
      category: product.category,
      description: product.description,
      price: String(product.price),
      compare_at_price: product.compare_at_price ? String(product.compare_at_price) : "",
      price_negotiable: Boolean(product.price_negotiable),
      stock: String(product.stock),
      variantRows: toVariantRows(product.variants, product.price),
      images: getProductImages(product),
      imageLinkInput: "",
      visible: product.visible,
    });
    setEditingProductId(product.id);
    document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const duplicateProduct = (product: ShopProduct) => {
    setDraftProduct({
      name: `${product.name} (Copy)`,
      category: product.category,
      description: product.description,
      price: String(product.price),
      compare_at_price: product.compare_at_price ? String(product.compare_at_price) : "",
      price_negotiable: Boolean(product.price_negotiable),
      stock: String(product.stock),
      variantRows: toVariantRows(product.variants, product.price),
      images: getProductImages(product),
      imageLinkInput: "",
      visible: true,
    });
    setEditingProductId(null);
    toast.info("Copied! Update the name or photo and save.");
    document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => document.getElementById("product-name")?.focus(), 200);
  };

  const saveProduct = async (addAnother = false) => {
    const allImages = [
      ...draftProduct.images,
      ...(draftProduct.imageLinkInput.trim() ? [draftProduct.imageLinkInput.trim()] : []),
    ].slice(0, 4);

    if (!userId || !draftProduct.name.trim() || !draftProduct.price || !draftProduct.stock || allImages.length === 0) {
      toast.error("Add a name, at least one photo, price, and stock quantity first.");
      return;
    }

    let finalVisibility = draftProduct.visible;
    const currentIsVisible = editingProductId ? products.find((p) => p.id === editingProductId)?.visible : false;
    const isClaimingSlot = finalVisibility && (!editingProductId || !currentIsVisible);

    if (isClaimingSlot && activeProductsCount >= productLimit) {
      finalVisibility = false;
      toast.info(`Active slots full (${productLimit}/${productLimit}). Saved to Backroom / Archive!`);
    }

    const price = Number(draftProduct.price);
    const stock = Number(draftProduct.stock);
    const compareAt = Number(draftProduct.compare_at_price);
    if (!Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(stock) || stock < 0 || (draftProduct.compare_at_price && (!Number.isSafeInteger(compareAt) || compareAt < price))) {
      toast.error("Price must be at least ₦1, and check your stock and sale price values.");
      return;
        }

    // Serialize Option name + optional Price rows so the live RPC parses them accurately
    const variants: string[] = [];
    for (const row of draftProduct.variantRows) {
      const name = row.name.trim();
      if (!name) continue;
      const customPriceRaw = row.price.trim();
      if (customPriceRaw) {
        const customPrice = Number(customPriceRaw);
        if (!Number.isSafeInteger(customPrice) || customPrice <= 0) {
          toast.error(`Enter a valid price for option "${name}" (or leave it blank to use the base price).`);
          return;
        }
        variants.push(`${name}: ₦${customPrice.toLocaleString("en-NG")}`);
      } else {
        variants.push(name);
      }
    }

    const values = {
      vendor_id: userId,
      name: draftProduct.name.trim(),
      category: draftProduct.category,
      description: draftProduct.description.trim(),
      price,
      compare_at_price: draftProduct.compare_at_price ? compareAt : null,
      price_negotiable: draftProduct.price_negotiable,
      stock,
      variants,
      image_url: allImages[0] ?? "",
      images: allImages,
      visible: finalVisibility,
    };

    setBusy(true);
    const result = editingProductId
      ? await supabase.from("products").update(values as never).eq("id", editingProductId).eq("vendor_id", userId).select().single()
      : await supabase.from("products").insert(values as never).select().single();
    setBusy(false);

    if (result.error) {
      toast.error(result.error.message || "We couldn’t save this product. Please check the details and try again.");
      return;
    }

    const saved = result.data as unknown as ShopProduct;
    setProducts((current) =>
      editingProductId
        ? current.map((product) => (product.id === saved.id ? saved : product))
        : [saved, ...current]
    );
    toast.success(
      editingProductId
        ? "Product updated."
        : finalVisibility
          ? "Product live on storefront."
          : "Saved to Backroom / Archive."
    );

    if (addAnother && !editingProductId) {
      resetProductForm(draftProduct.category);
      document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => document.getElementById("product-name")?.focus(), 150);
    } else {
      resetProductForm();
    }
  };

  const toggleProduct = async (product: ShopProduct) => {
    if (!userId) return;

    // Guard: Prevent unhiding when all slots are in use
    if (!product.visible && activeProductsCount >= productLimit) {
      toast.error(`All ${productLimit} active display slots are in use. Archive an active piece or upgrade to Pro!`);
      setUpgradeTier("pro");
      return;
    }

    const { error } = await supabase.from("products").update({ visible: !product.visible }).eq("id", product.id).eq("vendor_id", userId);
    if (error) {
      toast.error(error.message || "We couldn’t update this product.");
      return;
    }
    setProducts((current) => current.map((item) => item.id === product.id ? { ...item, visible: !item.visible } : item));
    toast.success(product.visible ? "Moved to Backroom / Archived." : "Product is now live on your shop floor!");
  };
  
  const deleteProduct = async (product: ShopProduct) => {
    if (!userId || !window.confirm(`Remove ${product.name} from your catalog?`)) return;
    const { error } = await supabase.from("products").delete().eq("id", product.id).eq("vendor_id", userId);
    if (error) {
      const message = error.code === "23503"
        ? "This product is linked to past orders. Archive it instead of deleting."
        : "We couldn’t remove this product.";
      toast.error(message);
      return;
    }
    setProducts((current) => current.filter((item) => item.id !== product.id));
    toast.success("Product removed.");
  };

  const updateProductStock = async (product: ShopProduct, deltaOrSet: number | { set: number }) => {
    if (!userId) return;
    const currentStock = Number(product.stock) || 0;
    const newStock =
      typeof deltaOrSet === "number"
        ? Math.max(0, currentStock + deltaOrSet)
        : Math.max(0, deltaOrSet.set);

    if (newStock === currentStock && typeof deltaOrSet === "number") return;

    // 1. Optimistic UI update for instant feedback
    setProducts((current) =>
      current.map((item) => (item.id === product.id ? { ...item, stock: newStock } : item))
    );

    // 2. Persist to database
    const { error } = await supabase
      .from("products")
      .update({ stock: newStock })
      .eq("id", product.id)
      .eq("vendor_id", userId);

    if (error) {
      // Revert on error
      setProducts((current) =>
        current.map((item) => (item.id === product.id ? { ...item, stock: currentStock } : item))
      );
      toast.error("Couldn't update stock. Please try again.");
      return;
    }

    if (newStock === 0) {
      toast.info(`${product.name} marked as Sold Out`);
    } else {
      toast.success(`${product.name} stock set to ${newStock}`);
    }
  };

  const saveSettings = async () => {
    if (!settings || !userId) return;
  const whatsappDigits = settings.whatsapp_phone.replace(/\D/g, "");
    if (!settings.store_name.trim() || !/^\d{10,15}$/.test(whatsappDigits) || !/^\d{10}$/.test(settings.bank_account.replace(/\D/g, ""))) {
      toast.error("Add your shop name, a valid WhatsApp number (10–15 digits), and a 10-digit account number.");
      return;
    }

    // Clean and validate store handle/slug
    const cleanSlug = (settings.store_slug || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "");

    if (!cleanSlug || cleanSlug.length < 3) {
      toast.error("Store handle must be at least 3 letters or numbers.");
      return;
    }

    if (cleanSlug.length > 40) {
      toast.error("Store handle cannot exceed 40 characters.");
      return;
    }

    const reservedSlugs = ["admin", "dashboard", "api", "terms", "privacy", "auth", "s", "shop", "login", "signup"];
    if (reservedSlugs.includes(cleanSlug)) {
      toast.error(`The handle "/s/${cleanSlug}" is reserved for system use. Please choose another.`);
      return;
    }

    const wasUnconfigured =
      !/^\d{10,15}$/.test((profile?.whatsapp_phone || "").replace(/\D/g, "")) ||
      !/^\d{10}$/.test((profile?.bank_account || "").replace(/\D/g, ""));

    const payload: Record<string, any> = {
      store_name: settings.store_name.trim(),
      store_slug: cleanSlug,
      store_location: settings.store_location?.trim() || "",
      bio: settings.bio.trim(),
      avatar_url: settings.avatar_url.trim(),
      whatsapp_phone: settings.whatsapp_phone.trim(),
      instagram_handle: settings.instagram_handle.replace(/^@/, "").trim(),
      bank_name: settings.bank_name.trim(),
      bank_account: settings.bank_account.replace(/\D/g, ""),
      bank_account_name: settings.bank_account_name.trim(),
      delivery_zones: settings.delivery_zones,
      store_theme: settings.store_theme || "modern",
      ...(wasUnconfigured ? { store_active: true } : {}),
    };

    let { error } = await supabase
      .from("profiles")
      .update(payload as any)
      .eq("id", userId);

    // Duplicate slug collision check (unique constraint violation)
    if (
      error &&
      (error.code === "23505" ||
        error.message?.toLowerCase().includes("unique") ||
        error.message?.toLowerCase().includes("duplicate") ||
        error.message?.includes("profiles_store_slug_key"))
    ) {
      toast.error(`The link "/s/${cleanSlug}" is already taken by another vendor. Please choose a different handle.`);
      return;
    }

    // Graceful fallback if database column is still being migrated
    if (error && error.message?.includes("store_location")) {
      delete payload["store_location"];
      const retry = await supabase
        .from("profiles")
        .update(payload as any)
        .eq("id", userId);
      error = retry.error;
    }

    if (error) {
      toast.error("We couldn’t save your shop settings.");
      return;
    }

    const updatedProfile = {
      ...settings,
      store_slug: cleanSlug,
      ...(wasUnconfigured ? { store_active: true } : {}),
    };
    setSettings(updatedProfile);
    setProfile(updatedProfile);
    toast.success("Your shop details and link are saved.");
  };

  const copyStoreLink = async () => {
    if (!storeLink) return;
    try {
      await navigator.clipboard.writeText(storeLink);
      toast.success("Your shop link is copied and ready to share.");
    } catch {
      toast.error("Couldn’t copy your link just now.");
    }
  };

  const handleStatusChangeRequest = (order: OrderRecord, status: OrderStatus) => {
    if (status === "dispatched") {
      setDispatchOrderModal(order);
      setDispatchRiderPhone("");
      setDispatchWaybillNote("");
      return;
    }
    void saveOrderStatus(order, status);
  };

    const saveOrderStatus = async (
    order: OrderRecord,
    status: OrderStatus,
    dispatchInfo?: { riderPhone?: string; waybillNote?: string }
  ) => {
    if (!userId) return;

    // Compile the dispatch note if vendor provided phone or waybill info
    let noteText: string | undefined = undefined;
    if (dispatchInfo) {
      const parts: string[] = [];
      if (dispatchInfo.riderPhone) parts.push(`Rider: ${dispatchInfo.riderPhone}`);
      if (dispatchInfo.waybillNote) parts.push(`Waybill / Note: ${dispatchInfo.waybillNote}`);
      if (parts.length > 0) noteText = parts.join(" · ");
    }

    const updatePayload: Record<string, any> = { status };
    if (noteText) {
      updatePayload["dispatch_note"] = noteText;
    }

    const { error } = await supabase
      .from("orders")
      .update(updatePayload as any)
      .eq("id", order.id)
      .eq("vendor_id", userId);

     if (error) {
      toast.error(
        error.message?.includes("Cancelled orders can't be reopened")
          ? "Cancelled orders can’t be reopened. Ask the buyer to order again."
          : "We couldn’t update this order."
      );
      return;
        }

    setOrders((current) =>
      current.map((item) => (item.id === order.id ? { ...item, status, ...(noteText ? { dispatch_note: noteText } : {}) } : item))
    );
    toast.success(`Order ${order.order_number} marked ${statusLabels[status]?.toLowerCase() ?? status}.`);
      
    const phone = formatWhatsAppPhone(order.customer_phone);
    if (phone.length >= 8) {
      let message = "";

    if (status === "dispatched") {
        const dest = order.delivery_address || order.delivery_zone;
        message =
          `Hello ${order.customer_name}, great news from ${profile?.store_name}!\n\n` +
          `Your order ${order.order_number} has been dispatched!\n\n` +
          `Destination: ${dest}\n` +
          (dispatchInfo?.riderPhone ? `Rider / Driver Phone: ${dispatchInfo.riderPhone}\n` : "") +
          (dispatchInfo?.waybillNote ? `Waybill / Park Note: ${dispatchInfo.waybillNote}\n` : "") +
          `\nPlease keep your phone reachable. Thank you for shopping with us!`;
      } else if (status === "paid") {
        message =
          `Hello ${order.customer_name}, your payment for order ${order.order_number} has been confirmed by ${profile?.store_name}!\n\n` +
          `We are currently preparing and packing your package for dispatch.`;
      } else if (status === "delivered") {
        message =
          `Hello ${order.customer_name}, your order ${order.order_number} from ${profile?.store_name} has been marked as delivered!\n\n` +
          `Thank you for trusting us! Please let us know if everything arrived safely.`;
      } else {
        message = `Hello ${order.customer_name}, update from ${profile?.store_name}: your order ${order.order_number} is now ${statusLabels[status]?.toLowerCase() ?? status}.`;
      }

      window.open(
        `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  };

  const addDeliveryZone = () => {
    if (!settings || !newZone.trim() || Object.hasOwn(settings.delivery_zones, newZone.trim()) || !Number.isSafeInteger(Number(newZoneFee)) || Number(newZoneFee) < 0) {
      toast.error("Give your new zone a unique name and a flat delivery rate.");
      return;
    }
    setSettings({ ...settings, delivery_zones: { ...settings.delivery_zones, [newZone.trim()]: { fee: Number(newZoneFee) } } });
    setNewZone("");
    setNewZoneFee("");
  };

  if (loading) return (
    <main className="dashboard-loading">
      <SendCartLogo size="lg" variant="light" />
      <p style={{ marginTop: "16px" }}>Opening your little corner of the internet…</p>
    </main>
  );
  
  if (!userId || !profile) {
    if (authMode === "forgot") {
      return (
        <main className="auth-page">
          <a href="/" className="auth-back-link"><ArrowRight className="back-arrow" /> Back to the shop</a>
          <div className="auth-card">
            <span className="auth-monogram">S</span>
            <p className="eyebrow">Account recovery</p>
            <h1>Get back into your shop.</h1>
            <p className="auth-description">
              If you signed up with Google, tap the button below — you don’t need a password.
            </p>
            <Button
              variant="outline"
              className="social-login-button"
              disabled={authBusy}
              onClick={() => void socialSignIn("google")}
            >
              <GoogleMark /> Continue with Google
            </Button>
            <div className="form-divider"><span>email &amp; password account?</span></div>
            <p className="auth-description">
              Send an email from the address you registered with (include your shop name or link) to{" "}
              <a href="mailto:hellosendcart@gmail.com?subject=SendCart%20Account%20Recovery">
                hellosendcart@gmail.com
              </a>
              . We’ll verify you own the shop before helping you back in.
            </p>
            <Button asChild className="auth-submit">
              <a href="mailto:hellosendcart@gmail.com?subject=SendCart%20Account%20Recovery">
                Email support <ArrowRight />
              </a>
            </Button>
            <p className="auth-switch">
              Remembered your details?{" "}
              <button type="button" onClick={() => setAuthMode("signin")}>
                Back to sign in
              </button>
            </p>
            <p className="auth-footnote">
              For your security, we only handle recovery through your registered email address.
            </p>
          </div>
        </main>
      );
    }

    return (
      <main className="auth-page">
        <a href="/" className="auth-back-link"><ArrowRight className="back-arrow" /> Back to the shop</a>
        <div className="auth-card">
          <span className="auth-monogram">S</span>
          <p className="eyebrow">{authMode === "signin" ? "Seller dashboard" : "Live in 2 minutes"}</p>
          <h1>{authMode === "signin" ? "Welcome back" : "Create your free shop link."}</h1>
          <p className="auth-description">{authMode === "signin" ? "Sign in to manage your orders and products." : "No BVN, no card, no commission. Add your items right after you join."}</p>
          <Button variant="outline" className="social-login-button" disabled={authBusy} onClick={() => void socialSignIn("google")}><GoogleMark /> Continue with Google</Button>
          <div className="form-divider"><span>or with your email</span></div>
          <label htmlFor="vendor-email">Email address</label><Input id="vendor-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "10px 0 6px" }}>
            <label htmlFor="vendor-password" style={{ margin: 0 }}>Password</label>
            {authMode === "signin" && (
              <button
                type="button"
                className="forgot-password-link"
                onClick={() => setAuthMode("forgot")}
              >
                Forgot password?
              </button>
            )}
          </div>
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <Input
              id="vendor-password"
              type={showPassword ? "text" : "password"}
              autoComplete={authMode === "signin" ? "current-password" : "new-password"}
              placeholder="At least 6 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void signIn();
              }}
              style={{ paddingRight: "40px" }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              style={{
                position: "absolute",
                right: "10px",
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--muted-foreground)",
                display: "grid",
                placeItems: "center",
                padding: "4px",
              }}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <Button className="auth-submit" disabled={authBusy || !email.trim() || password.length < 6} onClick={() => void signIn()}>{authBusy ? "One moment…" : authMode === "signin" ? "Sign in" : "Create my shop"} <ArrowRight /></Button>
          <p className="auth-switch">{authMode === "signin" ? "New around here?" : "Already have an account?"} <button onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}>{authMode === "signin" ? "Create your shop" : "Sign in"}</button></p>
          <p className="auth-footnote">Your customers browse without an account. You keep every payment directly.</p>
        </div>
      </main>
    );
    }

  const generateDispatchGraphic = () => {
    // Collect today's orders (or all non-cancelled orders if today is empty)
    const todayStr = new Date().toISOString().slice(0, 10);
    let targetOrders = orders.filter((o) => o.created_at.startsWith(todayStr) && o.status !== "cancelled");
    if (!targetOrders.length) {
      targetOrders = orders.filter((o) => o.status !== "cancelled").slice(0, 15);
    }

    if (!targetOrders.length) {
      toast.error("No active orders found to generate a dispatch card.");
      return;
    }

    const totalRevenue = targetOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const totalPackages = targetOrders.length;
    const destinations = Array.from(new Set(targetOrders.map((o) => o.delivery_zone).filter(Boolean))).slice(0, 4);

    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 1. Dark Luxury Background
    const bgGradient = ctx.createLinearGradient(0, 0, 0, 1920);
    bgGradient.addColorStop(0, "#090D16");
    bgGradient.addColorStop(0.5, "#0E1726");
    bgGradient.addColorStop(1, "#05080E");
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, 1080, 1920);

    // Subtle emerald radial glow top-right
    const glow = ctx.createRadialGradient(900, 200, 50, 900, 200, 700);
    glow.addColorStop(0, "rgba(16, 185, 129, 0.18)");
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1000);

    // 2. Header Brand Pill
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.beginPath();
    ctx.roundRect(80, 120, 920, 130, 65);
    ctx.fill();

    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(140, 185, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "bold 42px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(profile?.store_name || "Merchant Store", 180, 200);

    ctx.font = "600 28px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.textAlign = "right";
    ctx.fillText("Dispatch Summary", 960, 198);
    ctx.textAlign = "left";
    
    // 3. Date & Category Tag
    const dateFormatted = new Date().toLocaleDateString("en-NG", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    ctx.font = "600 32px sans-serif";
    ctx.fillStyle = "#34D399";
    ctx.fillText(`DAILY DISPATCH MANIFEST · ${dateFormatted.toUpperCase()}`, 80, 350);

    // 4. Hero Headline
    ctx.font = "800 84px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("Out For Delivery", 80, 460);

    ctx.font = "400 36px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("All confirmed packages processed & moving with dispatch riders today.", 80, 525);

    // 5. Stat Card Left (Packages)
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    ctx.beginPath();
    ctx.roundRect(80, 620, 440, 320, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = "600 30px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("PACKAGES PACKED", 120, 700);

    ctx.font = "900 110px sans-serif";
    ctx.fillStyle = "#10B981";
    ctx.fillText(String(totalPackages), 120, 840);

    ctx.font = "500 28px sans-serif";
    ctx.fillStyle = "#64748B";
    ctx.fillText("Confirmed orders", 120, 890);

    // 6. Stat Card Right (Volume)
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    ctx.beginPath();
    ctx.roundRect(560, 620, 440, 320, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    ctx.font = "600 30px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("TOTAL VALUE", 600, 700);

    ctx.font = "800 68px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(`₦${totalRevenue.toLocaleString()}`, 600, 830);

    ctx.font = "500 28px sans-serif";
    ctx.fillStyle = "#64748B";
    ctx.fillText("Dispatched volume", 600, 890);

    // 7. Destination Zones
    if (destinations.length) {
      ctx.fillStyle = "rgba(16, 185, 129, 0.08)";
      ctx.beginPath();
      ctx.roundRect(80, 990, 920, 180, 24);
      ctx.fill();
      ctx.strokeStyle = "rgba(16, 185, 129, 0.25)";
      ctx.stroke();

      ctx.font = "600 28px sans-serif";
      ctx.fillStyle = "#34D399";
      ctx.fillText("ACTIVE DESTINATIONS TODAY", 120, 1050);

      ctx.font = "700 36px sans-serif";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(destinations.join("  ·  "), 120, 1115);
    }

    // 8. Trust Banner
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.beginPath();
    ctx.roundRect(80, 1220, 920, 280, 28);
    ctx.fill();

    ctx.font = "700 36px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("📦 Delivery & Transfer Notice", 120, 1290);

    ctx.font = "400 30px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("Thank you for your business! Please keep your WhatsApp active", 120, 1350);
    ctx.fillText("for dispatch rider arrival calls and doorstep confirmations.", 120, 1400);

    // 9. Footer Watermark (The Viral Flywheel Hook)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.beginPath();
    ctx.moveTo(80, 1680);
    ctx.lineTo(1000, 1680);
    ctx.stroke();

    ctx.font = "500 26px sans-serif";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(`Shop catalog: ${window.location.origin}/s/${profile?.store_slug || ""}`, 80, 1745);

    ctx.font = "400 22px sans-serif";
    ctx.fillStyle = "#64748B";
    ctx.fillText("Get your own shop link · sendcart.vercel.app", 80, 1790);

    const dataUrl = canvas.toDataURL("image/png");
    setDispatchImageUrl(dataUrl);
    setDispatchModalOpen(true);
  };

  const matchesOrderSearch = (order: OrderRecord) => `${order.customer_name} ${order.order_number} ${order.customer_phone}`.toLowerCase().includes(orderSearch.toLowerCase());
  const filteredOrders = orders.filter((order) => (orderFilter === "all" || order.status === orderFilter) && matchesOrderSearch(order));
  const exportOrdersToCSV = async () => {
    const listToExport = filteredOrders.length ? filteredOrders : orders;
    if (!listToExport.length) {
      toast.error("No orders to export.");
      return;
    }

    const orderIds = listToExport.map((ord) => ord.id);
    const { data: itemRows, error: itemsError } = await supabase
      .from("order_items")
      .select("order_id, product_name, variant, quantity")
      .in("order_id", orderIds);

    if (itemsError) {
      toast.error("Could not load ordered items for export.");
      return;
    }

    const itemsByOrder = new Map<string, string[]>();
    for (const row of itemRows ?? []) {
      const label = row.variant && row.variant !== "Standard"
        ? `${row.quantity}× ${row.product_name} (${row.variant})`
        : `${row.quantity}× ${row.product_name}`;
      const existing = itemsByOrder.get(row.order_id) ?? [];
      existing.push(label);
      itemsByOrder.set(row.order_id, existing);
    }

    const headers = [
      "Order Number",
      "Date",
      "Customer Name",
      "Customer Phone",
      "Items Ordered",
      "Delivery Zone",
      "Delivery Address / Landmark",
      "Status",
      "Delivery Fee (NGN)",
      "Total (NGN)",
      "Dispatch / Waybill Note",
    ];

    const escapeCSV = (val: string | number | undefined | null) => {
      if (val === undefined || val === null) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = listToExport.map((ord) => [
      escapeCSV(ord.order_number),
      escapeCSV(new Date(ord.created_at).toLocaleDateString("en-NG", { dateStyle: "medium" })),
      escapeCSV(ord.customer_name),
      // \t tab prefix ensures Excel preserves leading zeros in Nigerian numbers (e.g. 080...)
      escapeCSV(ord.customer_phone ? `\t${ord.customer_phone}` : ""),
      escapeCSV((itemsByOrder.get(ord.id) ?? []).join("; ")),
      escapeCSV(ord.delivery_zone),
      escapeCSV(ord.delivery_address || ""),
      escapeCSV(statusLabels[ord.status] || ord.status),
      escapeCSV(ord.delivery_fee ?? 0),
      escapeCSV(ord.total),
      escapeCSV((ord as any).dispatch_note || ""),
    ]);

    // Prepend UTF-8 BOM (\uFEFF) so Excel opens Nigerian special characters and formats cleanly
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute("download", `SendCart_Orders_${profile.store_slug || "export"}_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(`Exported ${listToExport.length} ${listToExport.length === 1 ? "order" : "orders"} to CSV.`);
  };
  
  return (
    <main className="dashboard-page">
      <header className="dashboard-topbar">
        <a href="/" style={{ textDecoration: "none" }}>
    <SendCartLogo size="md" variant="light" />
        </a>
        <span className="dashboard-store-label">
          <Store /> {profile.store_name}
          <span className="dashboard-status">
            <BadgeCheck />{" "}
            {profile.store_active !== false && /^\d{10,15}$/.test((profile.whatsapp_phone || "").replace(/\D/g, ""))
              ? "Shop is open"
              : "Setup needed · closed"}
          </span>
        </span>
        <div className="dashboard-top-actions">
          <ThemeToggle />
          {isAdminUser && (
            <Button asChild variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 text-xs font-semibold gap-1.5 h-9">
              <a href="/admin">
                <ShieldAlert className="h-3.5 w-3.5" /> Admin Office <ArrowUpRight className="h-3 w-3" />
              </a>
            </Button>
          )}
          <Button asChild variant="outline">
            <a href={storeLink} target="_blank" rel="noreferrer"><ExternalLink /> View my shop</a>
          </Button>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()}>
            <LogOut />
          </Button>
        </div>
      </header>
      <section className="dashboard-welcome">
        <div>
          <div className="dashboard-merchant-tag">
            <span className="eyebrow"><span /> YOUR LITTLE CORNER OF THE INTERNET</span>
            {profile.vendor_code && (
              <span className="merchant-id-pill" title="Permanent SendCart Merchant ID">
                Merchant ID: <strong>{profile.vendor_code}</strong>
              </span>
            )}
          </div>
          <h1>{greeting}, <em>{profile.store_name}.</em></h1>
          <p className="dashboard-welcome-note">Here’s what’s happening with your shop.</p>
        </div>
        <Button className="share-shop-button" onClick={() => void copyStoreLink()}><Copy /> Copy shop link <ArrowUpRight /></Button>
      </section>
      <div className="dashboard-tabs-wrap">
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as DashboardTab)}>
          <TabsList className="dashboard-tabs"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="products">Products</TabsTrigger><TabsTrigger value="orders">Orders {pendingOrders > 0 && <span className="tab-notification">{pendingOrders}</span>}</TabsTrigger><TabsTrigger value="settings">Shop settings</TabsTrigger></TabsList>
          <TabsContent value="overview" className="dashboard-tab-content">
            <div className="stats-grid"><article className="stat-block"><span>Orders this month</span><strong>{monthCount}<small> / {hasUnlimitedOrders ? "∞" : monthlyOrderLimit}</small></strong><p>{hasUnlimitedOrders? "Unlimited orders": `${Math.max(0, monthlyOrderLimit - monthCount)} orders left on your free plan${(profile.order_credits || 0) > 0 ? ` + ${profile.order_credits} extra credits`: ""}`}</p></article><article className="stat-block"><span>On the rails</span><strong>{pendingOrders}</strong><p>Waiting for your confirmation</p></article><article className="stat-block"><span>On your shop floor</span><strong>{visibleProducts.length}</strong><p>Products customers can order</p></article></div>
            <div className="dashboard-overview-columns"><section className="dashboard-section orders-preview"><div className="dashboard-section-heading"><div><p className="eyebrow">The latest from your customers</p><h2>Recent orders</h2></div><Button variant="ghost" onClick={() => setActiveTab("orders")}>All orders <ArrowRight /></Button></div>{orders.slice(0, 3).length ? orders.slice(0, 3).map((order) => <OrderRow key={order.id} order={order} onOpen={() => setActiveTab("orders")} />) : <p className="empty-dashboard-note">Your first order will find its way here.</p>}</section><section className="dashboard-section share-preview"><p className="eyebrow">A shop of your own</p><h2>Share a little of<br />what you love.</h2><p>One lovely link for WhatsApp, your bio and everywhere you say hello.</p><div className="share-link-box"><span>{storeLink.replace(/^https?:\/\//, "") || "your-shop-link"}</span><Button size="icon" variant="ghost" aria-label="Copy shop link" onClick={() => void copyStoreLink()}><Copy /></Button></div><div className="share-qr"><QRCodeSVG value={storeLink || "https://example.com"} size={104} includeMargin bgColor="#FFFFFF" fgColor="#000000" aria-label="Shop link QR code" /><span>Point your camera<br />to find our shop</span></div></section></div>
            <section className="plan-strip">
              <div className="plan-icon"></div>
              <div>
                <p className="eyebrow">Commerce Infrastructure</p>
                <h2>Built to protect and scale your trade.</h2>
                <p>Free for up to 8 active products and 30 monthly orders. Upgrade for extra order credits, more product slots, and unlimited orders.</p>
              </div>
              <div className="plan-prices">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="plan-upgrade-btn"
                  onClick={() => setUpgradeTier("credits")}
                >
                  <strong>₦1,000</strong> · Booster (+50 credits)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="plan-upgrade-btn"
                  onClick={() => setUpgradeTier("pro")}
                >
                 <strong>₦4,500</strong> · Pro / mo (50 products · Unlimited orders)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="plan-upgrade-btn"
                  onClick={() => setUpgradeTier("power")}
                >
                  <strong>₦10,000</strong> · Power Store / mo (Unlimited products &amp; orders)
                </Button>
              </div>
              {pendingUpgrades.length > 0 && (
                <div className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs">
                    <p className="font-medium text-foreground">
                      {pendingUpgrades.length === 1
                        ? `Unconfirmed payment: ${pendingUpgrades[0]?.reference} (${formatNaira(pendingUpgrades[0]?.amount ?? 0)})`
                        : `${pendingUpgrades.length} unconfirmed payments (latest: ${pendingUpgrades[0]?.reference})`}
                    </p>
                    <p className="text-muted-foreground">
                      Already transferred? Tap to re-check {pendingUpgrades.length > 1 ? "all attempts" : ""} with Paystack.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={recheckingUpgrade}
                    onClick={() => void handleRecheckPendingUpgrade()}
                  >
                    {recheckingUpgrade ? "Checking..." : "I've paid, check again"}
                  </Button>
                </div>
              )}
            </section>
          </TabsContent>
          <TabsContent value="products" className="dashboard-tab-content">
            <div className="dashboard-section-heading products-page-heading">
              <div>
                <p className="eyebrow">Your inventory & items</p>
                <h2>Your catalog <span>· {products.length}</span></h2>
              </div>
              <Button onClick={() => resetProductForm()}><Plus /> Add product</Button>
            </div>

            {/* PASTE HERE: Shelf Slot Usage Banner */}
            <div className="shelf-status-banner">
              <div className="shelf-status-info">
                <span className="shelf-badge">
                  {effectivePlan === "power" ? "Power Store" : effectivePlan === "pro" ? "Pro Merchant" : "Free Starter"}
                </span>
                <strong>
                  {activeProductsCount} / {effectivePlan === "power" ? "∞" : productLimit} Active Slots in Use
                </strong>
                <span className="shelf-subtext">
                  · {archivedProductsCount} piece{archivedProductsCount === 1 ? "" : "s"} archived in backroom
                </span>
              </div>
              {effectivePlan === "free" && (
                <Button size="sm" variant="outline" onClick={() => setUpgradeTier("pro")}>
                   Upgrade to 50 Slots (₦4,500)
                </Button>
              )}
            </div>
            <div className="product-editor" id="product-editor"><div className="product-editor-heading"><div><p className="eyebrow">{editingProductId ? "Update listing" : "New listing"}</p><h3>{editingProductId ? "Edit product" : "Add to your shop"}</h3></div>{editingProductId && <Button variant="ghost" size="icon" aria-label="Cancel editing" onClick={() => resetProductForm()}><X /></Button>}</div><div className="product-form-grid"><div className="form-span-two"><label htmlFor="product-name">Product name</label><Input id="product-name" placeholder="e.g. iPhone 13 Pro, Amber Vanilla Oil, or Linen Set" value={draftProduct.name} onChange={(event) => setDraftProduct({ ...draftProduct, name: event.target.value })} /></div><div><label htmlFor="product-category">Category / Tag</label><select className="dashboard-select" id="product-category" value={draftProduct.category} onChange={(event) => setDraftProduct({ ...draftProduct, category: event.target.value })}><option>Best Sellers</option><option>New Arrivals</option><option>Sale</option></select></div><div><label htmlFor="product-price">Price · ₦</label><Input id="product-price" type="number" min="0" inputMode="numeric" placeholder="48500" value={draftProduct.price} onChange={(event) => setDraftProduct({ ...draftProduct, price: event.target.value })} /></div><div><label htmlFor="product-sale-price">Original price, if on sale</label><Input id="product-sale-price" type="number" min="0" inputMode="numeric" placeholder="Optional" value={draftProduct.compare_at_price} onChange={(event) => setDraftProduct({ ...draftProduct, compare_at_price: event.target.value })} /></div><div><label htmlFor="product-stock">Available stock / quantity</label><Input id="product-stock" type="number" min="0" inputMode="numeric" placeholder="5" value={draftProduct.stock} onChange={(event) => setDraftProduct({ ...draftProduct, stock: event.target.value })} /></div>
              <div className="form-span-two">
                <label htmlFor="product-image">
                  Product photos <span>· Up to 4 angles (first photo is the cover)</span>
                </label>
                <div className="photo-upload-row">
                  <input
                    type="file"
                    id="product-file-input"
                    accept="image/*"
                    multiple
                    className="hidden"
                    disabled={Boolean(uploadStep) || draftProduct.images.length >= 4}
                    onChange={(event) => void handlePhotoUpload(event)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="photo-upload-btn"
                    disabled={Boolean(uploadStep) || draftProduct.images.length >= 4}
                    onClick={() => document.getElementById("product-file-input")?.click()}
                  >
                    <Upload size={16} />{" "}
                    {uploadStep || (draftProduct.images.length > 0 ? `Add photo (${draftProduct.images.length}/4)` : "Upload photos")}
                  </Button>
                  <span className="photo-upload-or">or paste an image link:</span>
                </div>
                <div className="photo-link-row">
                  <Input
                    id="product-image"
                    type="url"
                    placeholder="https://… (then tap Add link)"
                    value={draftProduct.imageLinkInput}
                    onChange={(event) => setDraftProduct({ ...draftProduct, imageLinkInput: event.target.value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!draftProduct.imageLinkInput.trim() || draftProduct.images.length >= 4}
                    onClick={addImageLink}
                  >
                    <Plus /> Add link
                  </Button>
                </div>
                {draftProduct.images.length > 0 && (
                  <div className="product-preview-grid">
                    {draftProduct.images.map((url, idx) => (
                      <div className="product-preview-tile" key={`${url}-${idx}`}>
                        <img className="product-image-preview" src={url} alt={`Product preview ${idx + 1}`} />
                        {idx === 0 && <span className="product-cover-badge">Cover</span>}
                        <button
                          type="button"
                          className="product-preview-remove"
                          aria-label={`Remove photo ${idx + 1}`}
                          onClick={() => removeProductImage(idx)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-span-two">
                <div className="variant-field-header">
                  <label>
                    Options or variants <span>· Leave price blank to use the base price</span>
                  </label>
                  <div className="variant-quick-chips">
                    <span className="chips-label">Quick fill:</span>
                    <button
                      type="button"
                      className="quick-chip"
                      onClick={() =>
                        setDraftProduct((prev) => ({
                          ...prev,
                          variantRows: ["S", "M", "L", "XL"].map((name) => ({ name, price: "" })),
                        }))
                      }
                    >
                      + S, M, L, XL <span className="chip-category">(Fashion)</span>
                    </button>
                    <button
                      type="button"
                      className="quick-chip"
                      onClick={() =>
                        setDraftProduct((prev) => ({
                          ...prev,
                          variantRows: [
                            { name: "128GB", price: "" },
                            { name: "256GB", price: "490000" },
                            { name: "512GB", price: "550000" },
                          ],
                        }))
                      }
                    >
                      + 128GB / 256GB / 512GB <span className="chip-category">(Gadgets)</span>
                    </button>
                    <button
                      type="button"
                      className="quick-chip"
                      onClick={() =>
                        setDraftProduct((prev) => ({
                          ...prev,
                          variantRows: ["3ml", "6ml", "12ml"].map((name) => ({ name, price: "" })),
                        }))
                      }
                    >
                      + 3ml, 6ml, 12ml <span className="chip-category">(Perfumes)</span>
                    </button>
                    <button
                      type="button"
                      className="quick-chip"
                      onClick={() =>
                        setDraftProduct((prev) => ({
                          ...prev,
                          variantRows: ["UK Used", "Brand New"].map((name) => ({ name, price: "" })),
                        }))
                      }
                    >
                      + UK Used, Brand New <span className="chip-category">(Electronics)</span>
                    </button>
                  </div>
                </div>

                {draftProduct.variantRows.length > 0 && (
                  <div className="variant-rows-list">
                    {draftProduct.variantRows.map((row, idx) => (
                      <div className="variant-row" key={idx}>
                        <Input
                          placeholder="Option name (e.g. 256GB or Size 42)"
                          value={row.name}
                          onChange={(e) => updateVariantRow(idx, "name", e.target.value)}
                        />
                        <Input
                          type="number"
                          min="0"
                          inputMode="numeric"
                          placeholder="Price ₦ (optional)"
                          value={row.price}
                          onChange={(e) => updateVariantRow(idx, "price", e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove option ${row.name || idx + 1}`}
                          onClick={() => removeVariantRow(idx)}
                        >
                          <X />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <Button type="button" variant="outline" size="sm" onClick={() => addVariantRow()}>
                  <Plus /> Add option
                </Button>
              </div>

              {/* --- INSERTION 2: Visibility Checkbox --- */}
              <div className="form-span-two">
                <label className="shelf-checkbox-label">
                  <input
                    type="checkbox"
                    checked={draftProduct.visible}
                    onChange={(e) => setDraftProduct({ ...draftProduct, visible: e.target.checked })}
                  />
                  <span>Display live on shop floor immediately (Uses 1 active slot)</span>
                </label>
              </div>
              <div className="form-span-two">
                <label className="shelf-checkbox-label">
                  <input
                    type="checkbox"
                    checked={draftProduct.price_negotiable}
                    onChange={(e) => setDraftProduct({ ...draftProduct, price_negotiable: e.target.checked })}
                  />
                  <span>Price negotiable (Listed price stays in cart; shows a “Negotiable” label)</span>
                </label>
              </div>
              <div className="form-span-two"><label htmlFor="product-description">Product description</label><Textarea id="product-description" placeholder="Specifications, scent notes, condition, or size details" value={draftProduct.description} onChange={(event) => setDraftProduct({ ...draftProduct, description: event.target.value })} /></div>
            </div>
            <div className="product-form-actions">
              <span>
                <Upload /> Up to 4 photos ·{" "}
                {draftProduct.visible
                  ? "This item will go live immediately."
                  : "This item will be saved as a hidden draft."}
              </span>
              <div className="product-form-btns">
                {!editingProductId && (
                  <Button variant="outline" disabled={busy} onClick={() => void saveProduct(true)}>
                    {busy ? "Saving…" : "Save & add another"} <Plus />
                  </Button>
                )}
                <Button disabled={busy} onClick={() => void saveProduct(false)}>
                  {busy ? "Saving…" : editingProductId ? "Save changes" : "Add this product"} <Check />
                </Button>
              </div>
            </div>
          </div>

          {/* --- INSERTION 3: Filter Tabs --- */}
          <div className="product-filter-tabs">
            <button
              type="button"
              className={`product-filter-btn ${productFilter === "all" ? "is-active" : ""}`}
              onClick={() => setProductFilter("all")}
            >
              All Items ({products.length})
            </button>
            <button
              type="button"
              className={`product-filter-btn ${productFilter === "active" ? "is-active" : ""}`}
              onClick={() => setProductFilter("active")}
            >
              Active on Shop ({activeProductsCount})
            </button>
            <button
              type="button"
              className={`product-filter-btn ${productFilter === "archived" ? "is-active" : ""}`}
              onClick={() => setProductFilter("archived")}
            >
              Archived / Backroom ({archivedProductsCount})
            </button>
          </div>

          <div className="vendor-product-list">
            {displayedProducts.length ? (
              displayedProducts.map((product) => (
                <article className={`vendor-product-row ${product.visible ? "" : "is-hidden"}`} key={product.id}>
                  <img src={product.image_url} alt="" width={68} height={82} />
                  <div className="vendor-product-name">
                    <span>{product.category} · {product.visible ? "Active on shop" : "Archived in backroom"}</span>
                    <h3>{product.name}</h3>
                    
                    {/* Quick 2-Tap Stock Sync */}
                    <div className="product-stock-control">
                      <div className="stock-stepper">
                        <button
                          type="button"
                          className="stock-step-btn"
                          aria-label={`Reduce stock for ${product.name}`}
                          disabled={product.stock <= 0}
                          onClick={() => void updateProductStock(product, -1)}
                        >
                          <Minus />
                        </button>
                        <span className={`stock-count ${product.stock === 0 ? "is-zero" : ""}`}>
                          {product.stock === 0 ? "Sold Out" : `${product.stock} in stock`}
                        </span>
                        <button
                          type="button"
                          className="stock-step-btn"
                          aria-label={`Increase stock for ${product.name}`}
                          onClick={() => void updateProductStock(product, 1)}
                        >
                          <Plus />
                        </button>
                      </div>

                      <button
                        type="button"
                        className={`stock-soldout-btn ${product.stock === 0 ? "is-soldout" : ""}`}
                        onClick={() =>
                          void updateProductStock(
                            product,
                            product.stock === 0 ? { set: 5 } : { set: 0 }
                          )
                        }
                      >
                        {product.stock === 0 ? "Restock (+5)" : "Mark Sold Out"}
                      </button>

                      <small className="product-variants-note">
                        · {product.variants.length
                          ? product.variants.map((v) => parseVariant(v, product.price).name).join(", ")
                          : "Standard"}
                      </small>
                    </div>
                  </div>
                  <strong>
                    {(() => {
                      const prices = product.variants.length
                        ? product.variants.map((v) => parseVariant(v, product.price).price)
                        : [product.price];
                      const min = Math.min(...prices);
                      const max = Math.max(...prices);
                      return min !== max ? `From ${formatNaira(min)}` : formatNaira(product.price);
                    })()}
                  </strong>
                  <Button variant="ghost" size="icon" aria-label={`Duplicate ${product.name}`} title="Duplicate" onClick={() => duplicateProduct(product)}><Copy /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${product.name}`} onClick={() => editProduct(product)}><Settings2 /></Button>
                  <Button variant="ghost" size="icon" aria-label={product.visible ? `Hide ${product.name}` : `Show ${product.name}`} onClick={() => void toggleProduct(product)}>{product.visible ? <EyeOff /> : <Eye />}</Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${product.name}`} onClick={() => void deleteProduct(product)}><Trash2 /></Button>
                </article>
              ))
            ) : (
              <div className="empty-dashboard-note">
                {productFilter === "active"
                  ? "No active products on the shop floor."
                  : productFilter === "archived"
                  ? "No archived products in the backroom."
                  : "No products yet — add your first one above."}
              </div>
            )}
          </div>
          </TabsContent>
          <TabsContent value="orders" className="dashboard-tab-content">
            <div className="dashboard-section-heading orders-page-heading"><div><p className="eyebrow">Every order, in one place</p><h2>On the way to something good.</h2></div><span className="orders-total">{orders.length} {orders.length === 1 ? "order" : "orders"}</span></div>
            <div className="order-tools">
              <div className="order-search">
                <Search />
                <Input
                  aria-label="Find an order"
                  placeholder="Find a customer or order number"
                  value={orderSearch}
                  onChange={(event) => setOrderSearch(event.target.value)}
                />
              </div>
              <select
                className="dashboard-select"
                aria-label="Filter orders by status"
                value={orderFilter}
                onChange={(event) => setOrderFilter(event.target.value)}
              >
                <option value="all">Every order</option>
                {Object.entries(statusLabels).map(([key, label]) => (
                  <option value={key} key={key}>{label}</option>
                ))}
              </select>

              {/* Daily Dispatch Proof Card for WhatsApp Status */}
              <Button
                variant="default"
                className="order-export-btn"
                style={{ background: "#059669", color: "#ffffff", borderColor: "#059669" }}
                onClick={generateDispatchGraphic}
                title="Generate WhatsApp Status Dispatch Card"
              >
                <Share2 className="w-3.5 h-3.5 mr-1.5" /> Daily Dispatch Card
              </Button>

              {/* One-Tap CSV / Excel Export */}
              <Button
                variant="outline"
                className="order-export-btn"
                onClick={() => void exportOrdersToCSV()}
                title="Download orders as Excel / CSV spreadsheet"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" /> Export CSV
              </Button>
            </div>
            <div className="orders-table">
              <div className="orders-table-head">
                <span>ORDER</span>
                <span>YOUR CUSTOMER</span>
                <span>DELIVERY</span>
                <span>TOTAL</span>
                <span>STATUS</span>
                <span>UPDATE</span>
               </div>
               {filteredOrders.length ? (
                 filteredOrders.map((order) => {
                   const phoneKey = (order.customer_phone || "").replace(/\D/g, "");
                   const riskProfile = customerRiskProfiles[phoneKey];
                   return (
                     <OrderRow
                       key={order.id}
                       order={order}
                       orderCount={riskProfile?.confirmed || 1}
                       isRisk={Boolean(riskProfile?.isRisk)}
                       unconfirmedCount={riskProfile?.pendingOrCancelled || 0}
                       onOpen={() => void openOrderDetails(order)}
                       onStatusChange={(status) => handleStatusChangeRequest(order, status)}
                     />
                   );
                 })
               ) : (
                 <div className="empty-dashboard-note">No orders found. When someone orders, you’ll see it here.</div>
               )}
             </div>
          </TabsContent>
          <TabsContent value="settings" className="dashboard-tab-content">
            {settings && (
              <>
                <div className="dashboard-section-heading settings-heading">
                  <div>
                    <p className="eyebrow">The details customers see</p>
                    <h2>Your shop, your way.</h2>
                  </div>
                  <Button onClick={() => void saveSettings()}>
                    Save shop details <Check />
                  </Button>
                </div>

                <div className="settings-columns">
                  {/* === Official Merchant Identity Card === */}
                  <div className="settings-merchant-card">
                    <div>
                      <p className="eyebrow">Legal Merchant Anchor</p>
                      <h3>Official Merchant ID</h3>
                      <p className="settings-section-desc">
                        Your permanent SendCart registration ID. Anchors your store identity, transaction receipts, and WhatsApp vendor support.
                      </p>
                    </div>
                    <div className="merchant-id-display">
                      <code
                        title="Tap to copy Merchant ID"
                        style={{ cursor: "pointer" }}
                        onClick={() => {
                          const code = profile.vendor_code || "SC-VND-00101";
                          void navigator.clipboard.writeText(code);
                          toast.success(`Copied Merchant ID: ${code}`);
                        }}
                      >
                        {profile.vendor_code || "SC-VND-00101"}
                      </code>
                      <span className="merchant-status-badge">Registered Vendor</span>
                    </div>
                  </div>

                  {/* === Day 2+ Progressive Verification Banner (Only if unverified) === */}
                  {!isEmailConfirmed && userEmail && (
                    <div className="account-security-banner">
                      <div className="security-banner-info">
                        <div className="security-banner-icon">
                          <ShieldAlert />
                        </div>
                        <div>
                          <h4>Add a verified recovery email</h4>
                          <p>
                            Verify <strong>{userEmail}</strong> so you can easily restore your catalog, orders, and shop link if you ever switch devices.
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="security-verify-btn"
                        disabled={resendingVerification}
                        onClick={async () => {
                          setResendingVerification(true);
                          try {
                            const { error } = await supabase.auth.resend({
                              type: "signup",
                              email: userEmail,
                              options: { emailRedirectTo: `${window.location.origin}/dashboard` },
                            });
                            if (error) throw error;
                            toast.success(`Verification email sent to ${userEmail}`);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Failed to send verification email.");
                          } finally {
                            setResendingVerification(false);
                          }
                        }}
                      >
                        {resendingVerification ? "Sending…" : "Send verification link"}
                      </Button>
                    </div>
                  )}

                  {/* === Store Vibe & Aesthetics Preset Selector === */}
                  <section className="settings-group theme-setting-group">
                    <div className="settings-group-title">
                      <Palette />
                      <div>
                        <h3>Store Vibe & Aesthetics</h3>
                        <p>Pick a curated design preset tailored to your niche.</p>
                      </div>
                    </div>
                    <div className="theme-presets-grid">
  {/* 1. Modern / High-Velocity (Default) */}
  <button
    type="button"
    className={`theme-card ${(!settings.store_theme || settings.store_theme === "modern") ? "is-active" : ""}`}
    onClick={() => setSettings({ ...settings, store_theme: "modern" })}
  >
    <div className="theme-swatch modern-swatch">
      <span className="swatch-font">Aa</span>
      <span className="swatch-pill">Studio Slate</span>
    </div>
    <div className="theme-info">
      <div className="theme-header">
        <h4>Modern / High-Velocity</h4>
        {(!settings.store_theme || settings.store_theme === "modern") && (
          <span className="theme-active-tag">Default</span>
        )}
      </div>
      <p className="theme-font-tag">Space Grotesk + Cobalt Blue</p>
      <p className="theme-desc">Crisp white, slate & electric blue. Built for gadgets, sneakers, thrift & everyday volume.</p>
    </div>
  </button>

  {/* 2. Editorial Boutique (Opt-in) */}
  <button
    type="button"
    className={`theme-card ${settings.store_theme === "editorial" ? "is-active" : ""}`}
    onClick={() => setSettings({ ...settings, store_theme: "editorial" })}
  >
    <div className="theme-swatch editorial-swatch">
      <span className="swatch-font">Aa</span>
      <span className="swatch-pill">Warm Paper</span>
    </div>
    <div className="theme-info">
      <div className="theme-header">
        <h4>Editorial Boutique</h4>
        {settings.store_theme === "editorial" && (
          <span className="theme-active-tag">Active</span>
        )}
      </div>
      <p className="theme-font-tag">Instrument Serif + Work Sans</p>
      <p className="theme-desc">Warm cream & charcoal. For luxury fashion, bespoke jewelry, perfumes & evening wear.</p>
    </div>
  </button>

  {/* 3. Bold / Street */}
  <button
    type="button"
    className={`theme-card ${settings.store_theme === "bold" ? "is-active" : ""}`}
    onClick={() => setSettings({ ...settings, store_theme: "bold" })}
  >
    <div className="theme-swatch bold-swatch">
      <span className="swatch-font">AA</span>
      <span className="swatch-pill">High Contrast</span>
    </div>
    <div className="theme-info">
      <div className="theme-header">
        <h4>Bold / Street</h4>
        {settings.store_theme === "bold" && (
          <span className="theme-active-tag">Active</span>
        )}
      </div>
      <p className="theme-font-tag">Heavy Display + Monochrome</p>
      <p className="theme-desc">Black & white, boxy borders & punchy badges. For streetwear & drops.</p>
    </div>
  </button>
</div>
                    
                  </section>

                  {/* Column 1: Store info & Bank details */}
                  <div className="settings-column">
                    <section className="settings-group">
                      <div className="settings-group-title">
                        <Store />
                        <div>
                          <h3>A warm hello</h3>
                          <p>Your name and the note that goes with it.</p>
                        </div>
                      </div>
                      <label htmlFor="settings-shop-name">Shop name</label>
                      <Input
                        id="settings-shop-name"
                        value={settings.store_name}
                        onChange={(event) => setSettings({ ...settings, store_name: event.target.value })}
                      />
                      <label htmlFor="settings-store-slug">Store Link / Handle</label>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <div style={{ position: "relative", flex: 1 }}>
                          <span
                            style={{
                              position: "absolute",
                              left: "10px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              fontSize: "11px",
                              color: "var(--muted-foreground)",
                              fontFamily: "monospace",
                              pointerEvents: "none",
                            }}
                          >
                            /s/
                          </span>
                          <Input
                            id="settings-store-slug"
                            style={{ paddingLeft: "32px", fontFamily: "monospace", fontSize: "12px" }}
                            placeholder="e.g. daves-kicks"
                            value={settings.store_slug || ""}
                            onChange={(event) => {
                              const clean = event.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9-]/g, "-")
                                .replace(/-{2,}/g, "-");
                              setSettings({ ...settings, store_slug: clean });
                            }}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          style={{ height: "36px", fontSize: "11px", whiteSpace: "nowrap" }}
                          title="Generate handle from Shop Name"
                          onClick={() => {
                            const generated = settings.store_name
                              .toLowerCase()
                              .trim()
                              .replace(/[^a-z0-9]+/g, "-")
                              .replace(/^-+|-+$/g, "")
                              .slice(0, 35);
                            if (!generated) {
                              toast.info("Type your shop name first to generate a link.");
                              return;
                            }
                            setSettings({ ...settings, store_slug: generated });
                            toast.info(`Generated handle: /s/${generated}`);
                          }}
                        >
                          Auto-fill
                        </Button>
                      </div>
                      <p style={{ margin: "2px 0 6px", fontSize: "10px", color: "var(--muted-foreground)" }}>
                        Your public web link: <strong>{typeof window !== "undefined" ? window.location.host : "sendcart.vercel.app"}/s/{settings.store_slug || "your-handle"}</strong>
                      </p>
                      <label htmlFor="settings-store-location">Store Base / City</label>
                      <Input
                        id="settings-store-location"
                        placeholder="e.g. Ozoro, Delta State or Ikeja, Lagos"
                        value={settings.store_location || ""}
                        onChange={(event) => setSettings({ ...settings, store_location: event.target.value })}
                      />
                      <label htmlFor="settings-bio">A little note about your shop</label>
                      <Textarea
                        id="settings-bio"
                        rows={3}
                        value={settings.bio}
                        onChange={(event) => setSettings({ ...settings, bio: event.target.value })}
                      />
                      <label htmlFor="settings-photo">Shop photo link</label>
                      <Input
                        id="settings-photo"
                        placeholder="https://…"
                        value={settings.avatar_url}
                        onChange={(event) => setSettings({ ...settings, avatar_url: event.target.value })}
                      />
                      <label htmlFor="settings-instagram">Instagram name</label>
                      <Input
                        id="settings-instagram"
                        placeholder="yourshop.ng"
                        value={settings.instagram_handle}
                        onChange={(event) => setSettings({ ...settings, instagram_handle: event.target.value })}
                      />
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-title">
                        <Banknote />
                        <div>
                          <h3>Paid straight to you</h3>
                          <p>Your customers transfer directly to this account.</p>
                        </div>
                      </div>
                      <label htmlFor="settings-bank">Bank name</label>
                      <Input
                        id="settings-bank"
                        placeholder="e.g. Access Bank"
                        value={settings.bank_name}
                        onChange={(event) => setSettings({ ...settings, bank_name: event.target.value })}
                      />
                      <label htmlFor="settings-account-number">Account number</label>
                      <Input
                        id="settings-account-number"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="10 digits"
                        value={settings.bank_account}
                        onChange={(event) =>
                          setSettings({ ...settings, bank_account: event.target.value.replace(/\D/g, "").slice(0, 10) })
                        }
                      />
                      <label htmlFor="settings-account-name">Account name</label>
                      <Input
                        id="settings-account-name"
                        value={settings.bank_account_name}
                        onChange={(event) => setSettings({ ...settings, bank_account_name: event.target.value })}
                      />
                    </section>
                  </div>

                  {/* Column 2: Delivery, WhatsApp & Link */}
                  <div className="settings-column">
                    <section className="settings-group">
                      <div className="settings-group-title">
                        <Truck />
                        <div>
                          <h3>Getting there</h3>
                          <p>Set a flat delivery rate for each area, or enter ₦0 to have buyers pay only for items and confirm shipping on WhatsApp (or pay the rider/driver on arrival).</p>
                        </div>
                      </div>
                      {Object.entries(settings.delivery_zones).map(([zone, detail]) => (
                        <div className="zone-row" key={zone}>
                          <Input
                            aria-label={`${zone} delivery area`}
                            value={zone}
                            onChange={(event) => {
                              const nextZones = { ...settings.delivery_zones };
                              const updated = nextZones[zone];
                              delete nextZones[zone];
                              if (updated) nextZones[event.target.value] = updated;
                              setSettings({ ...settings, delivery_zones: nextZones });
                            }}
                          />
                          <div className="zone-fee-input">
                            <span>₦</span>
                            <Input
                              aria-label={`${zone} delivery fee`}
                              inputMode="numeric"
                              value={detail.fee}
                              onChange={(event) =>
                                setSettings({
                                  ...settings,
                                  delivery_zones: {
                                    ...settings.delivery_zones,
                                    [zone]: { fee: Number(event.target.value) || 0 },
                                  },
                                })
                              }
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${zone}`}
                              onClick={() => {
                                const zones = { ...settings.delivery_zones };
                                delete zones[zone];
                                setSettings({ ...settings, delivery_zones: zones });
                              }}
                            >
                              <X />
                            </Button>
                          </div>
                        </div>
                      ))}

                      {/* One-tap Nigerian Delivery Presets */}
                      <div className="variant-quick-chips" style={{ marginBottom: "12px" }}>
                        <span className="chips-label">Quick add options:</span>
                        <button
                          type="button"
                          className="quick-chip"
                          onClick={() => {
                            setNewZone("Dispatch Rider (Pay rider directly on delivery)");
                            setNewZoneFee("0");
                          }}
                        >
                          + Pay Rider on Arrival (₦0)
                        </button>
                        <button
                          type="button"
                          className="quick-chip"
                          onClick={() => {
                            setNewZone("Motor Park Waybill (Pay driver at park upon collection)");
                            setNewZoneFee("0");
                          }}
                        >
                          + Park Waybill · Pay at Park (₦0)
                        </button>
                        <button
                          type="button"
                          className="quick-chip"
                          onClick={() => {
                            setNewZone("Interstate / Doorstep Courier");
                            setNewZoneFee("0");
                          }}
                        >
                          + Confirm on WhatsApp (₦0)
                        </button>
                        <button
                          type="button"
                          className="quick-chip"
                          onClick={() => {
                            setNewZone("Within City / Local Dispatch");
                            setNewZoneFee("2000");
                          }}
                        >
                          + Within City · ₦2,000
                        </button>
                        <button
                          type="button"
                          className="quick-chip"
                          onClick={() => {
                            setNewZone("Interstate Waybill / Courier");
                            setNewZoneFee("4500");
                          }}
                        >
                          + Interstate · ₦4,500
                        </button>
                      </div>
                        
                      <div className="add-zone-fields">
                        <Input
                          aria-label="New delivery area"
                          placeholder="Area name"
                          value={newZone}
                          onChange={(event) => setNewZone(event.target.value)}
                        />
                        <Input
                          aria-label="New delivery fee"
                          type="number"
                          min="0"
                          placeholder="Delivery fee in ₦"
                          value={newZoneFee}
                          onChange={(event) => setNewZoneFee(event.target.value)}
                        />
                        <Button
                          variant="outline"
                          aria-label="Add delivery area"
                          onClick={addDeliveryZone}
                        >
                          <Plus /> Add area
                        </Button>
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-title">
                        <ShoppingBag />
                        <div>
                          <h3>Say hello on WhatsApp</h3>
                          <p>Order updates and questions go straight to you.</p>
                        </div>
                      </div>
                      <label htmlFor="settings-whatsapp">WhatsApp number</label>
                      <Input
                        id="settings-whatsapp"
                        type="tel"
                        placeholder="080 1234 5678"
                        value={settings.whatsapp_phone}
                        onChange={(event) => setSettings({ ...settings, whatsapp_phone: event.target.value })}
                      />
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-title">
                        <div>
                          <h3>Your little shop link</h3>
                          <p>Made for WhatsApp status, Instagram bio and messages.</p>
                        </div>
                      </div>
                      <div className="share-link-box">
                        <span>{storeLink.replace(/^https?:\/\//, "")}</span>
                        <Button size="icon" variant="ghost" aria-label="Copy shop link" onClick={() => void copyStoreLink()}>
                          <Copy />
                        </Button>
                      </div>
                      <a className="text-link" href={storeLink} target="_blank" rel="noreferrer">
                        Open your shop <ExternalLink />
                      </a>
                    </section>

                    {/* === Account & Credentials Security Card === */}
                    <section className="settings-group security-settings-group">
                      <div className="settings-group-title">
                        <Lock />
                        <div>
                          <h3>Account & Session Security</h3>
                          <p>Your authenticated vendor session and recovery channel.</p>
                        </div>
                      </div>

                      <div className="security-status-row">
                        <div>
                          <span className="security-row-label">Primary Login Email</span>
                          <p className="security-email-display">{userEmail || "Authenticated vendor"}</p>
                        </div>
                        <span className={`security-badge ${isEmailConfirmed ? "is-verified" : "is-pending"}`}>
                          {isEmailConfirmed ? (
                            <>
                              <ShieldCheck className="h-3 w-3" /> Verified Recovery
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="h-3 w-3" /> Unconfirmed Recovery
                            </>
                          )}
                        </span>
                      </div>

                      <div className="security-password-field">
                        <label htmlFor="settings-update-password">Update Password</label>
                        <div className="security-password-input-row">
                          <Input
                            id="settings-update-password"
                            type="password"
                            placeholder="New password (at least 6 characters)"
                            value={newPassword}
                            onChange={(event) => setNewPassword(event.target.value)}
                          />
                          <Button
                            variant="outline"
                            disabled={updatingPassword || newPassword.length < 6}
                            onClick={async () => {
                              setUpdatingPassword(true);
                              try {
                                const { error } = await supabase.auth.updateUser({ password: newPassword });
                                if (error) throw error;
                                toast.success("Password updated successfully.");
                                setNewPassword("");
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Failed to update password.");
                              } finally {
                                setUpdatingPassword(false);
                              }
                            }}
                          >
                            {updatingPassword ? "Saving…" : "Update"}
                          </Button>
                        </div>
                      </div>

                      <div className="security-trust-footnote">
                        <Lock className="h-3 w-3" />
                        <span>Encrypted session · Non-custodial storage</span>
                      </div>
                    </section>
                  </div>
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
      <footer className="dashboard-footer">
        <span>SendCart · Direct orders. Direct payments. Always yours.</span>
        <div className="dashboard-footer-links">
          <a href="/terms#pricing">Platform Pricing</a>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="dashboard-footer-btn"
          >
            Share Feedback
          </button>
          <a href="mailto:hellosendcart@gmail.com">Contact Support</a>
          <a href="/terms">Terms of Service</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/">Storefront <ArrowUpRight /></a>
        </div>
      </footer>

      <Sheet open={Boolean(selectedOrder)} onOpenChange={(open) => !open && setSelectedOrder(null)}>
        <SheetContent side="right" className="order-details-sheet">
          {selectedOrder && (
            <>
              <SheetHeader>
                <p className="eyebrow">Order details</p>
                <SheetTitle>{selectedOrder.order_number}</SheetTitle>
                <SheetDescription>
                  Placed on {new Date(selectedOrder.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}
                </SheetDescription>
              </SheetHeader>
              <div className="order-details-body" style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
                {/* 1. Customer Card */}
                <div style={{ background: "var(--card, #fff)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border, #e5e5e5)" }}>
                  <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--muted-foreground)" }}>Customer</span>
                  <div style={{ fontWeight: 600, fontSize: "1.1rem" }}>{selectedOrder.customer_name}</div>
                  <div style={{ color: "var(--muted-foreground)" }}>{selectedOrder.customer_phone}</div>
                    {(() => {
                    const phoneKey = (selectedOrder.customer_phone || "").replace(/\D/g, "");
                    const risk = customerRiskProfiles[phoneKey];
                    return (
                      <div style={{ marginTop: "0.4rem" }}>
                        {risk?.isRisk ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.75rem", fontWeight: 700, padding: "0.2rem 0.55rem", borderRadius: "9999px", background: "rgba(220, 38, 38, 0.12)", color: "#dc2626", border: "1px solid rgba(220, 38, 38, 0.25)" }}>
                            ⚠️ High Risk · {risk.pendingOrCancelled} unconfirmed orders recorded
                          </span>
                        ) : risk && risk.confirmed > 1 ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.75rem", fontWeight: 600, padding: "0.2rem 0.55rem", borderRadius: "9999px", background: "rgba(16, 185, 129, 0.12)", color: "#059669", border: "1px solid rgba(16, 185, 129, 0.25)" }}>
                            ★ Repeat Buyer · {risk.confirmed} confirmed orders
                          </span>
                        ) : (
                          <span style={{ display: "inline-flex", alignItems: "center", fontSize: "0.75rem", fontWeight: 500, padding: "0.2rem 0.55rem", borderRadius: "9999px", background: "rgba(100, 116, 139, 0.1)", color: "var(--muted-foreground)", border: "1px solid rgba(100, 116, 139, 0.2)" }}>
                            First-time customer
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div style={{ marginTop: "0.5rem" }}>
                    <a
                      href={`https://wa.me/${formatWhatsAppPhone(selectedOrder.customer_phone)}?text=${encodeURIComponent(
                        `Hello ${selectedOrder.customer_name}, this is ${profile?.store_name || "SendCart"}. Regarding your order ${selectedOrder.order_number} (${formatNaira(selectedOrder.total)}): please let us know if you're ready to confirm delivery and complete payment!`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: "0.9rem", color: "var(--primary)", textDecoration: "underline" }}
                    >
                      Follow up on WhatsApp →
                    </a>
                  </div>
                </div>

                {/* 2. Delivery Destination & Address Card */}
                <div style={{ background: "var(--card, #fff)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border, #e5e5e5)" }}>
                  <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--muted-foreground)" }}>Delivery destination</span>
                  <div style={{ fontWeight: 600 }}>{selectedOrder.delivery_zone}</div>
                  {selectedOrder.delivery_address && (
                    <div style={{ marginTop: "0.5rem", paddingTop: "0.5rem", borderTop: "1px dashed var(--border, #e5e5e5)" }}>
                      <span style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--muted-foreground)", display: "block" }}>Street address & landmark</span>
                      <div style={{ fontSize: "0.95rem", color: "var(--foreground)", marginTop: "2px" }}>
                        {selectedOrder.delivery_address}
                      </div>
                    </div>
                  )}
                </div>

                {/* Explanatory card for unconfirmed / pending WhatsApp orders */}
                {selectedOrder.status === "pending_confirmation" && (
                  <div
                    style={{
                      background: "rgba(245, 158, 11, 0.08)",
                      border: "1px solid rgba(245, 158, 11, 0.25)",
                      padding: "0.85rem 1rem",
                      borderRadius: "8px",
                      fontSize: "0.85rem",
                      lineHeight: "1.45",
                      color: "var(--foreground)",
                    }}
                  >
                    <strong style={{ color: "#b45309", display: "block", marginBottom: "0.25rem" }}>
                      Awaiting buyer confirmation
                    </strong>
                    This order was recorded when the buyer submitted checkout. If you haven't received their WhatsApp message yet, tap <strong>Follow up on WhatsApp →</strong> in the customer card above to confirm their order and complete payment.
                  </div>
                )}

                <div style={{ background: "var(--card, #fff)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border, #e5e5e5)" }}>
                  <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--muted-foreground)" }}>Purchased items</span>
                  {loadingItems ? (
                    <p style={{ fontSize: "0.9rem", color: "var(--muted-foreground)", marginTop: "0.5rem" }}>Loading items…</p>
                  ) : orderItems.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.75rem" }}>
                      {orderItems.map((item) => (
                        <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border, #f0f0f0)", paddingBottom: "0.5rem" }}>
                          <div>
                            <div style={{ fontWeight: 500 }}>{item.product_name}</div>
                            <small style={{ color: "var(--muted-foreground)" }}>{item.variant} × {item.quantity}</small>
                          </div>
                          <strong>{formatNaira(item.unit_price * item.quantity)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: "0.9rem", color: "var(--muted-foreground)", marginTop: "0.5rem" }}>Item details recorded on order confirmation.</p>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: "1rem", paddingTop: "0.75rem", borderTop: "2px solid var(--border, #e5e5e5)" }}>
                    <span>Total order value</span>
                    <strong style={{ fontSize: "1.1rem" }}>{formatNaira(selectedOrder.total)}</strong>
                  </div>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      {/* Dispatch Details Sheet */}
      <Sheet open={Boolean(dispatchOrderModal)} onOpenChange={(open) => !open && setDispatchOrderModal(null)}>
        <SheetContent side="right" className="order-details-sheet">
          <SheetHeader className="order-details-header">
            <p className="eyebrow">Dispatch Notification</p>
            <SheetTitle>Send Dispatch Details</SheetTitle>
            <SheetDescription>
              Add the rider or waybill info for order {dispatchOrderModal?.order_number}.
            </SheetDescription>
          </SheetHeader>

          {dispatchOrderModal && (
            <div className="order-details-body" style={{ marginTop: "1rem" }}>
              <div className="order-details-card">
                <h4>Customer & Destination</h4>
                <p style={{ margin: "0.25rem 0", fontSize: "14px" }}>
                  Customer: <strong>{dispatchOrderModal.customer_name}</strong> ({dispatchOrderModal.customer_phone})
                </p>
                <p style={{ margin: "0.25rem 0", fontSize: "13px", color: "var(--muted-foreground)" }}>
                  Delivery: <strong>{dispatchOrderModal.delivery_address || dispatchOrderModal.delivery_zone}</strong>
                </p>
              </div>

              <div className="order-details-card" style={{ display: "grid", gap: "10px", marginTop: "10px" }}>
                <h4>Dispatch & Courier Details</h4>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Rider / Driver Phone Number
                  </label>
                  <Input
                    placeholder="e.g. 0803 123 4567"
                    value={dispatchRiderPhone}
                    onChange={(e) => setDispatchRiderPhone(e.target.value)}
                  />
                </div>

                <div>
                  <label style={{ fontSize: "12px", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                    Waybill / Park / Courier Note
                  </label>
                  <Input
                    placeholder="e.g. Peace Mass Transit / Driver Musa or Speedaf Waybill #8492"
                    value={dispatchWaybillNote}
                    onChange={(e) => setDispatchWaybillNote(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gap: "8px", marginTop: "1.5rem" }}>
                <Button
                  onClick={() => {
                    const ord = dispatchOrderModal;
                    setDispatchOrderModal(null);
                    void saveOrderStatus(ord, "dispatched", {
                      riderPhone: dispatchRiderPhone.trim(),
                      waybillNote: dispatchWaybillNote.trim(),
                    });
                  }}
                >
                  Send Dispatch WhatsApp & Update <ArrowUpRight style={{ width: 16, height: 16, marginLeft: 6 }} />
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    const ord = dispatchOrderModal;
                    setDispatchOrderModal(null);
                    void saveOrderStatus(ord, "dispatched");
                  }}
                >
                  Update Status Without Message
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={Boolean(upgradeTier)} onOpenChange={(open) => !open && setUpgradeTier(null)}>
        <SheetContent side="right" className="order-details-sheet">
          <SheetHeader className="order-details-header">
            <p className="eyebrow">Shop upgrade · Automated bank transfer</p>
            <SheetTitle>
              {upgradeTier === "credits"
                ? "Booster Pack (+50 Credits)"
                : upgradeTier === "pro"
                  ? "Pro Merchant Plan"
                  : "Power Store Plan"}
            </SheetTitle>
            <SheetDescription>
              Pay via automated bank transfer. Your plan activates immediately upon confirmation.
            </SheetDescription>
          </SheetHeader>

          {upgradeTier && (
            <div className="order-details-body" style={{ marginTop: "1rem" }}>
              <div className="order-details-card">
                <h4>Plan summary</h4>
                <p style={{ margin: "0.25rem 0", fontSize: "14px" }}>
                  Plan:{" "}
                  <strong>
                    {upgradeTier === "credits"
                      ? "Booster Pack (+50 Order Credits · Never Expires)"
                      : upgradeTier === "pro"
                        ? "Pro Merchant (Up to 50 Products · Unlimited Orders)"
                        : "Power Store (Unlimited Products · Unlimited Orders)"}
                  </strong>
                </p>
                <p style={{ margin: "0.25rem 0", fontSize: "14px" }}>
                  Amount to transfer:{" "}
                  <strong style={{ fontSize: "18px", color: "var(--foreground)" }}>
                    {formatNaira(
                      upgradeTier === "credits"
                        ? creditPackPrice
                        : upgradeTier === "pro"
                          ? proMonthlyPrice
                          : powerMonthlyPrice
                    )}
                  </strong>
                </p>
              </div>

              {/* Paystack Automated Transfer Information Card */}
              <div className="order-details-card" style={{ marginTop: "12px", border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                  <Banknote style={{ width: 18, height: 18, color: "var(--primary)" }} />
                  <h4 style={{ margin: 0, fontSize: "14px" }}>Instant Bank Transfer</h4>
                </div>
                <p style={{ margin: 0, fontSize: "13px", color: "var(--muted-foreground)", lineHeight: "1.5" }}>
                  When you tap below, a secure <strong>Paystack</strong> payment window opens with a dedicated SendCart bank account.
                </p>
                <ul style={{ margin: "10px 0 0", paddingLeft: "18px", fontSize: "12px", color: "var(--muted-foreground)", display: "grid", gap: "4px" }}>
                  <li>Transfer from OPay, Kuda, PalmPay, GTBank, or any banking app.</li>
                  <li>Account beneficiary displays <strong>SendCart</strong>.</li>
                  <li>Your plan or credits activate automatically in seconds.</li>
                </ul>
              </div>

              <div style={{ display: "grid", gap: "8px", marginTop: "1.5rem" }}>
                <Button
                  disabled={upgradeBusy}
                  onClick={() => void handleUpgradeConfirm()}
                >
                  {upgradeBusy
                    ? "Connecting Paystack…"
                    : `Transfer ${formatNaira(upgradeTier === "credits" ? creditPackPrice : upgradeTier === "pro" ? proMonthlyPrice : powerMonthlyPrice)} with Bank App`}
                  <ArrowUpRight style={{ width: 16, height: 16, marginLeft: 6 }} />
                </Button>
                <Button
                  variant="outline"
                  disabled={upgradeBusy}
                  onClick={() => setUpgradeTier(null)}
                >
                  Cancel
                </Button>
              </div>

              <small style={{ display: "block", textAlign: "center", color: "var(--muted-foreground)", fontSize: "11px", marginTop: "10px" }}>
                🔒 Secured by Paystack · 100% automated confirmation
              </small>
            </div>
          )}
        </SheetContent>
      </Sheet>
      
      {/* 9:16 Daily WhatsApp Status Dispatch Modal */}
      {dispatchModalOpen && dispatchImageUrl && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0, 0, 0, 0.82)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#111827",
              color: "#fff",
              borderRadius: "16px",
              maxWidth: "420px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: "1.05rem", display: "block" }}>Daily WhatsApp Status Card</strong>
                <small style={{ color: "#9ca3af" }}>9:16 High-resolution proof of delivery</small>
              </div>
              <button
                onClick={() => setDispatchModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", fontSize: "1.25rem", cursor: "pointer", padding: "0.25rem" }}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div style={{ maxHeight: "440px", overflowY: "auto", borderRadius: "8px", border: "1px solid #374151" }}>
              <img src={dispatchImageUrl} alt="Dispatch Summary Card" style={{ width: "100%", height: "auto", display: "block" }} />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              <Button
                style={{ flex: "1 1 200px", background: "#10b981", color: "#fff", fontWeight: 600, whiteSpace: "normal", textAlign: "center" }}
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = dispatchImageUrl;
                  a.download = `SendCart_Dispatch_${new Date().toISOString().slice(0, 10)}.png`;
                  a.click();
                  toast.success("Image saved! Post to your WhatsApp Status now.");
                  setDispatchModalOpen(false);
                }}
              >
                Download for WhatsApp Status
              </Button>
              <Button
                variant="outline"
                style={{ flex: "1 1 auto" }}
                onClick={() => setDispatchModalOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
      <FeedbackModal
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        defaultSenderName={profile?.store_name || ""}
        defaultSenderContact={profile?.whatsapp_phone || ""}
      />
    </main>
  );
}

function GoogleMark() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>;
}

function OrderRow({
  order,
  orderCount = 1,
  isRisk = false,
  unconfirmedCount = 0,
  onOpen,
  onStatusChange,
}: {
  order: OrderRecord;
  orderCount?: number;
  isRisk?: boolean;
  unconfirmedCount?: number;
  onOpen?: () => void;
  onStatusChange?: (status: OrderStatus) => void;
}) {
  return (
    <article className="order-row">
      <span className="order-reference" onClick={onOpen} style={{ cursor: onOpen ? "pointer" : "default" }}>
        {order.order_number}
        <small>{new Date(order.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</small>
      </span>
      <span className="order-customer">
        <span style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
          {order.customer_name}
          {isRisk ? (
            <span
              style={{
                fontSize: "0.68rem",
                fontWeight: 700,
                color: "#dc2626",
                background: "rgba(220, 38, 38, 0.12)",
                border: "1px solid rgba(220, 38, 38, 0.25)",
                padding: "0.1rem 0.4rem",
                borderRadius: "4px",
                lineHeight: 1.2,
              }}
              title="This number has multiple unconfirmed or abandoned orders"
            >
              ⚠️ Unconfirmed ({unconfirmedCount})
            </span>
          ) : orderCount > 1 ? (
            <span
              style={{
                fontSize: "0.68rem",
                fontWeight: 600,
                color: "#059669",
                background: "rgba(16, 185, 129, 0.12)",
                padding: "0.1rem 0.4rem",
                borderRadius: "4px",
                lineHeight: 1.2,
              }}
            >
              ★ Repeat ({orderCount})
            </span>
          ) : null}
        </span>
        <small>{order.customer_phone}</small>
      </span>
      <span className="order-zone">{order.delivery_zone}</span>
      <strong className="order-total">{formatNaira(order.total)}</strong>
      <span className={`order-status status-${order.status}`}>{statusLabels[order.status]}</span>
      {onStatusChange ? (
        <select
          className="order-status-select"
          aria-label={`Update ${order.order_number} status`}
          value={order.status}
          disabled={order.status === "cancelled"}
          onChange={(event) => onStatusChange(event.target.value as OrderStatus)}
        >
          {order.status === "cancelled" ? (
            <option value="cancelled">{statusLabels.cancelled}</option>
          ) : (
            Object.entries(statusLabels).map(([key, label]) => (
              <option value={key} key={key}>{label}</option>
            ))
          )}
        </select>
      ) : null}
    </article>
  );
                }
