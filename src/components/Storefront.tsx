import { useEffect, useMemo, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SendCartLogo } from "@/components/SendCartLogo";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  Instagram,
  Loader2,
  Menu,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Store,
  X,
  RotateCcw,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DEMO_PROFILE,
  DEMO_PRODUCTS,
  DEMO_SLUG,
  buildWhatsAppOrderMessage,
  formatNaira,
  formatWhatsAppPhone,
  getDeliveryFeeLabel,
  getVariantLabel,
  getProductImages,
  getVariantPrice,
  getProductPriceRange,
  parseVariant,
  type ShopProduct,
  type ShopProfile,
} from "@/lib/shop";

type CartLine = { product: ShopProduct; quantity: number; variant: string };
type PlacedOrder = {
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_zone: string;
  delivery_address?: string;
  delivery_fee: number;
  subtotal: number;
  total: number;
  items: CartLine[];
};

type LastPlacedOrder = PlacedOrder & {
  created_at: string;
  whatsapp_url: string;
};

function formatOrderTimeAgo(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "just now";
    if (mins === 1) return "1 min ago";
    if (mins < 60) return `${mins} mins ago`;
    const hours = Math.floor(mins / 60);
    if (hours === 1) return "1 hour ago";
    if (hours < 24) return `${hours} hours ago`;
    return "earlier today";
  } catch {
    return "recently";
  }
}

export function Storefront({ storeSlug }: { storeSlug: string }) {
  const [profile, setProfile] = useState<ShopProfile>(DEMO_PROFILE);
  const [products, setProducts] = useState<ShopProduct[]>(DEMO_PRODUCTS);
  const [cart, setCart] = useState<CartLine[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(`sendcart_cart_${storeSlug}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Sync cart changes to localStorage (scoped per store)
  useEffect(() => {
    try {
      if (cart.length > 0) {
        localStorage.setItem(`sendcart_cart_${storeSlug}`, JSON.stringify(cart));
      } else {
        localStorage.removeItem(`sendcart_cart_${storeSlug}`);
      }
    } catch {
      // Storage unavailable or private mode quota
    }
  }, [cart, storeSlug]);
  const [category, setCategory] = useState("All items");
  const [searchQuery, setSearchQuery] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<"bag" | "delivery">("bag");
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [pickerProduct, setPickerProduct] = useState<ShopProduct | null>(null);
  const [pickerVariant, setPickerVariant] = useState<string>("");
  const [pickerImageIndex, setPickerImageIndex] = useState(0);
  const [detailProduct, setDetailProduct] = useState<ShopProduct | null>(null);
  const [detailVariant, setDetailVariant] = useState<string>("");
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryZone, setDeliveryZone] = useState(() => Object.keys(DEMO_PROFILE.delivery_zones)[0] ?? "Local Dispatch Rider (Within town)");
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [lastOrder, setLastOrder] = useState<LastPlacedOrder | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = localStorage.getItem(`sendcart_last_order_${storeSlug}`);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as LastPlacedOrder;
      // Keep visible for 24 hours
      const age = Date.now() - new Date(parsed.created_at).getTime();
      if (age < 24 * 60 * 60 * 1000) {
        return parsed;
      }
      localStorage.removeItem(`sendcart_last_order_${storeSlug}`);
      return null;
    } catch {
      return null;
    }
  });
  const [whatsAppUrl, setWhatsAppUrl] = useState<string>("");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [isLoading, setIsLoading] = useState(() => storeSlug !== DEMO_SLUG);
  const [notFound, setNotFound] = useState(false);
  const [storeClosed, setStoreClosed] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [accountCopied, setAccountCopied] = useState(false);

  const isDemo = storeSlug === DEMO_SLUG;
  const availableZones = Object.keys(profile.delivery_zones || {});
  const activeDeliveryZone = profile.delivery_zones[deliveryZone]
    ? deliveryZone
    : (availableZones[0] ?? "");
  const deliveryFee = profile.delivery_zones[activeDeliveryZone]?.fee ?? 0;
  

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (isDemo) {
        setProfile(DEMO_PROFILE);
        setProducts(DEMO_PRODUCTS);
        setNotFound(false);
        setStoreClosed(false);
        setLoadError(false);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLoadError(false);

      try {
        const { data: shop, error: shopError } = await supabase
          .from("profiles")
          .select("*")
          .eq("store_slug", storeSlug)
          .maybeSingle();

        if (!active) return;

        // Network or query error occurred -> Show retry screen, NOT 404
        if (shopError) {
          setLoadError(true);
          setNotFound(false);
          setIsLoading(false);
          return;
        }

        // Clean query with no matching record -> Legitimate 404
        if (!shop) {
          const { data: closedData } = await supabase.rpc("is_store_slug_closed" as any, {
            p_slug: storeSlug,
          });
          if (!active) return;
          setStoreClosed(Boolean(closedData));
          setNotFound(true);
          setLoadError(false);
          setProducts([]);
          setIsLoading(false);
          return;
        }

        setStoreClosed(false);
        setNotFound(false);
        setLoadError(false);

        const { data: catalog, error: catalogError } = await supabase
          .from("products")
          .select("*")
          .eq("vendor_id", shop.id)
          .eq("visible", true)
          .order("created_at", { ascending: false });

        if (!active) return;

        if (catalogError) {
          setLoadError(true);
          setIsLoading(false);
          return;
        }

        setProfile(shop as unknown as ShopProfile);
        setProducts((catalog ?? []) as unknown as ShopProduct[]);
        
        // Auto-select the vendor's primary delivery zone
        const shopZones = shop.delivery_zones ? Object.keys(shop.delivery_zones) : [];
        if (shopZones[0]) {
          setDeliveryZone(shopZones[0]);
        }
      } catch {
        if (active) {
          setLoadError(true);
          setNotFound(false);
          toast.error("Network issue. Please tap retry to open this shop.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [isDemo, storeSlug, reloadKey]);
  const categories = useMemo(
    () => ["All items", ...new Set(products.filter((item) => item.visible).map((item) => item.category))],
    [products],
  );
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (!product.visible) return false;
      const matchesCat = category === "All items" || product.category === category;
      if (!matchesCat) return false;
      if (!q) return true;

      const matchesName = product.name.toLowerCase().includes(q);
      const matchesCategoryName = product.category.toLowerCase().includes(q);
      const matchesVariants = (product.variants || []).some((v) =>
        v.toLowerCase().includes(q)
      );
      return matchesName || matchesCategoryName || matchesVariants;
    });
  }, [products, category, searchQuery]
  );
  
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce(
    (sum, item) => sum + getVariantPrice(item.product, item.variant) * item.quantity,
    0,
  );
  
  const addToCart = (product: ShopProduct, chosenVariant?: string): boolean => {
    if (product.stock < 1) {
      toast.error("That’s all we have in stock.");
      return false;
    }

    const variant = chosenVariant ?? selectedVariants[product.id] ?? product.variants[0] ?? "One size";

    // 1. Calculate current quantity of this product already in cart
    const totalInCart = cart
      .filter((line) => line.product.id === product.id)
      .reduce((sum, line) => sum + line.quantity, 0);

    // 2. Reject if at or above total product stock
    if (totalInCart >= product.stock) {
      toast.error("That’s all we have in stock.");
      return false;
    }

    // 3. Update cart state only after confirming stock is available
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id && line.variant === variant);
      return existing
        ? current.map((line) =>
            line.product.id === product.id && line.variant === variant
              ? { ...line, quantity: line.quantity + 1 }
              : line,
          )
        : [...current, { product, quantity: 1, variant }];
    });

    // 4. Show success toast ONLY when item was actually added
    toast.success(`Added ${product.name} (${getVariantLabel(variant)}) to your cart`);
    return true;
  };

  const handleCardAdd = (product: ShopProduct) => {
    if (product.stock < 1) return;
    const selected = selectedVariants[product.id];
    
    // If buyer already tapped a variant pill (e.g. M) on the card, add directly to cart!
    if (selected) {
      addToCart(product, selected);
    } else if (product.variants.length > 1) {
      // Only open the sheet if there are multiple options and none has been selected yet
      setPickerProduct(product);
      setPickerVariant(product.variants[0] ?? "");
    } else {
      addToCart(product, product.variants[0] ?? "One size");
    }
  };

  const openProductDetail = (product: ShopProduct) => {
    const selected = selectedVariants[product.id];
    setDetailProduct(product);
    setDetailVariant(selected ?? product.variants[0] ?? "");
    setDetailImageIndex(0);
  };

  const changeQuantity = (line: CartLine, delta: number) => {
    setCart((current) => {
      const otherVariantsQty = current
        .filter((row) => row.product.id === line.product.id && row.variant !== line.variant)
        .reduce((sum, row) => sum + row.quantity, 0);
      const maxAllowedForThisLine = Math.max(0, line.product.stock - otherVariantsQty);

      return current
        .map((row) =>
          row.product.id === line.product.id && row.variant === line.variant
            ? { ...row, quantity: Math.min(maxAllowedForThisLine, row.quantity + delta) }
            : row,
        )
        .filter((row) => row.quantity > 0);
    });
  };
  
  const placeOrder = async () => {
    if (submittingOrder) return;

    if (cart.length === 0) {
      toast.error("Your cart is empty. Please add an item first.");
      setCheckoutStep("bag");
      return;
    }

    if (!isDemo && !formatWhatsAppPhone(profile.whatsapp_phone || "")) {
      toast.error("This shop hasn't finished setting up its WhatsApp number yet.");
      return;
    }
          
    const cleanName = customerName.trim();
    if (cleanName.length < 2) {
      toast.error("Please enter your name (at least 2 letters).");
      document.getElementById("customer-name")?.focus();
      return;
    }

    const phoneDigits = customerPhone.replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      toast.error("Please enter a valid WhatsApp phone number (e.g. 080... or +234...).");
      document.getElementById("customer-phone")?.focus();
      return;
    }

    const cleanAddress = deliveryAddress.trim();
    if (cleanAddress.length < 5) {
      toast.error("Please enter your street address and nearest landmark for delivery.");
      document.getElementById("delivery-address")?.focus();
      return;
    }
    if (cleanAddress.length > 300) {
      toast.error("Please keep your delivery address under 300 characters.");
      document.getElementById("delivery-address")?.focus();
      return;
        }

    setSubmittingOrder(true);

    try {
      let createdOrder: PlacedOrder;
      if (isDemo) {
        createdOrder = {
          order_number: `SC-ORD-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          delivery_zone: activeDeliveryZone,
          delivery_address: deliveryAddress.trim(),
          delivery_fee: deliveryFee,
          subtotal,
          total: subtotal + deliveryFee,
          items: [...cart],
        };
        setProducts((current) =>
          current.map((product) => {
            const totalPurchased = cart
              .filter((line) => line.product.id === product.id)
              .reduce((sum, line) => sum + line.quantity, 0);
            return totalPurchased > 0
              ? { ...product, stock: Math.max(0, product.stock - totalPurchased) }
              : product;
          }),
        );
      } else {
        const { data, error } = await supabase.rpc("place_store_order" as any, {
          p_vendor_id: profile.id,
          p_customer_name: customerName.trim(),
          p_customer_phone: customerPhone.trim(),
          p_delivery_zone: activeDeliveryZone,
          p_delivery_address: deliveryAddress.trim(),
          p_items: cart.map((item) => ({
            product_id: item.product.id,
            quantity: item.quantity,
            variant: item.variant,
          })),
        });
        if (error) {
          toast.error(error.message.includes("monthly order limit") ? "This store has reached its monthly order limit." : error.message);
          return;
        }
        const saved = data as unknown as Omit<PlacedOrder, "items">;
        createdOrder = { ...saved, delivery_address: deliveryAddress.trim(), items: [...cart] };
      }

      setOrder(createdOrder);
      const text = buildWhatsAppOrderMessage({
        storeName: profile.store_name,
        orderNumber: createdOrder.order_number,
        customerName: createdOrder.customer_name,
        customerPhone: createdOrder.customer_phone,
        deliveryZone: createdOrder.delivery_zone,
        deliveryAddress: deliveryAddress.trim(),
        deliveryFee: createdOrder.delivery_fee,
        subtotal: createdOrder.subtotal,
        total: createdOrder.total,
        items: createdOrder.items.map(({ product, quantity, variant }) => ({
          name: product.name,
          quantity,
          unitPrice: getVariantPrice(product, variant),
          variant: getVariantLabel(variant),
          negotiable: Boolean(product.price_negotiable),
        })),
        bankName: profile.bank_name || "",
        bankAccount: profile.bank_account || "",
        bankAccountName: profile.bank_account_name || profile.store_name || "",
      });
      const vendorPhone = formatWhatsAppPhone(profile.whatsapp_phone || "");
      const targetUrl =
        isDemo || !vendorPhone
          ? ""
          : `https://wa.me/${vendorPhone}?text=${encodeURIComponent(text)}`;
      setWhatsAppUrl(targetUrl);

      // Save order record to disk and clear active cart to eliminate duplicate orders on return
      const lastOrderData: LastPlacedOrder = {
        ...createdOrder,
        created_at: new Date().toISOString(),
        whatsapp_url: targetUrl,
      };
      setLastOrder(lastOrderData);
      setCart([]);
      try {
        localStorage.setItem(`sendcart_last_order_${storeSlug}`, JSON.stringify(lastOrderData));
        localStorage.removeItem(`sendcart_cart_${storeSlug}`);
      } catch {}

      if (isDemo) {
        toast.success("Demo order simulated — nothing was sent to WhatsApp.");
      } else {
        // Deep-link navigation prevents mobile Safari/Chrome popup blockers
        try {
          window.location.href = targetUrl;
        } catch {
          // Fallback is rendered persistently on the confirmed invoice
        }

        toast.success("Order recorded! Send the message on WhatsApp to complete.");
      }

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to place order";
      toast.error(message);
    } finally {
      setSubmittingOrder(false);
    }
  };

  const copyAccount = async () => {
    try {
      await navigator.clipboard.writeText(profile.bank_account);
      setAccountCopied(true);
      window.setTimeout(() => setAccountCopied(false), 2000);
      toast.success("Account number copied");
    } catch {
      toast.error("Couldn’t copy — please copy the number manually.");
    }
  };

  const startNewOrder = () => {
    setOrder(null);
    setLastOrder(null);
    setCart([]);
    try {
      localStorage.removeItem(`sendcart_last_order_${storeSlug}`);
      localStorage.removeItem(`sendcart_cart_${storeSlug}`);
    } catch {}
    setCheckoutStep("bag");
    setCartOpen(false);
  };

  if (loadError && !isDemo) {
    return (
      <div
        className="storefront min-h-screen bg-background text-foreground flex flex-col"
        data-theme="modern"
      >
        <header className="store-header">
          <a href="/" aria-label="SendCart home" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </a>
          <div className="store-header-actions">
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-16">
          <div className="max-w-md w-full text-center space-y-6">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-muted/60 text-muted-foreground border border-border mx-auto">
              <WifiOff className="w-8 h-8 opacity-80" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <p className="eyebrow" style={{ justifyContent: "center" }}>
                <span aria-hidden="true" />
                <span>CONNECTION ISSUE · COULDN’T LOAD STORE</span>
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Check your network connection
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                We couldn’t reach the catalog for{" "}
                <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">
                  /s/{storeSlug}
                </code>
                . This is usually caused by a momentary internet interruption.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Button
                onClick={() => setReloadKey((prev) => prev + 1)}
                className="w-full sm:w-auto gap-2"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Try again</span>
              </Button>
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <a href="/">SendCart Home</a>
              </Button>
            </div>
          </div>
        </main>

        <footer className="store-footer">
          <a href="/" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </a>
          <span>Non-custodial sovereign retail infrastructure. Direct orders. Direct payments.</span>
        </footer>
      </div>
    );
  }

  if (notFound) {
    return (
      <div
        className="storefront min-h-screen bg-background text-foreground flex flex-col"
        data-theme="modern"
      >
        <header className="store-header">
          <a href="/" aria-label="SendCart home" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </a>
          <div className="store-header-actions">
            <ThemeToggle />
            <a
              href="/dashboard"
              className="dashboard-link"
              aria-label="Vendor sign in"
            >
              <Store aria-hidden="true" />
              <span>I’m a seller</span>
            </a>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-16">
          <div className="max-w-md w-full text-center space-y-6">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-muted/60 text-muted-foreground border border-border mx-auto">
              <Store className="w-8 h-8 opacity-80" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <p className="eyebrow" style={{ justifyContent: "center" }}>
                <span aria-hidden="true" />
                <span>{storeClosed ? "SHOP NOT OPEN YET" : "404 · STORE NOT FOUND"}</span>
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {storeClosed ? "This shop isn’t open yet" : "This shop is unavailable"}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {storeClosed ? (
                  <>
                    The store at{" "}
                    <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">
                      /s/{storeSlug}
                    </code>{" "}
                    is still getting ready. Please check back soon.
                  </>
                ) : (
                  <>
                    We couldn’t find an active store at{" "}
                    <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">
                      /s/{storeSlug}
                    </code>
                    . The link may have been mistyped or the merchant may have updated their handle.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Button asChild className="w-full sm:w-auto">
                <a href="/">Go to SendCart Home</a>
              </Button>
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <a href="/dashboard?mode=signup">Open your own shop</a>
              </Button>
            </div>
          </div>
        </main>

        <footer className="store-footer">
          <a href="/" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </a>
          <span>Non-custodial sovereign retail infrastructure. Direct orders. Direct payments.</span>
          <div className="store-footer-links">
            <a href="/terms#pricing">Platform Pricing</a>
            <a href="mailto:hellosendcart@gmail.com">Contact Support</a>
          </div>
        </footer>
      </div>
    );
  }

  if (isLoading && !isDemo) {
    return (
      <div
        className="storefront min-h-screen bg-background text-foreground flex flex-col"
        data-theme="modern"
      >
        <header className="store-header">
          <a href="/" aria-label="SendCart home" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </a>
          <div className="store-header-actions">
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-12 text-muted-foreground text-sm">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Opening storefront…</span>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      className="storefront min-h-screen bg-background text-foreground"
      data-theme={profile.store_theme || "modern"}
    >
      <header className="store-header">
        <a href={isDemo ? "/" : `/s/${storeSlug}`} aria-label={`${profile.store_name} home`} style={{ textDecoration: "none" }}>
          <SendCartLogo size="md" variant="light" />
        </a>
        <nav className="store-header-nav" aria-label="Store">
          <a href="#collection">Shop the collection</a>
          <a href="#our-note">Our note</a>
        </nav>
        <div className="store-header-actions">
          <ThemeToggle />
          <a
            href="/dashboard"
            className="dashboard-link"
            aria-label="Vendor sign in"
          >
            <Store aria-hidden="true" />
            <span>I’m a seller</span>
          </a>
          <button
            className="bag-button"
            onClick={() => {
              if (cart.length === 0 && lastOrder) {
                setOrder(lastOrder);
              } else {
                setOrder(null);
                setCheckoutStep("bag");
              }
              setCartOpen(true);
            }}
            aria-label={
              cart.length > 0
                ? `Shopping bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}`
                : lastOrder
                  ? `View recent order ${lastOrder.order_number}`
                  : "Shopping bag, 0 items"
            }
          >
            <ShoppingBag aria-hidden="true" />
            <span>{cart.length === 0 && lastOrder ? "Order" : "Bag"}</span>
            {itemCount > 0 ? (
              <span className="bag-count" aria-hidden="true">
                {itemCount}
              </span>
            ) : lastOrder ? (
              <span className="bag-count order-indicator" aria-hidden="true">
                ✓
              </span>
            ) : null}
          </button>
        </div>
      </header>

      <main>
        {lastOrder && !order && (
          <div className="recent-order-banner" role="region" aria-label="Recent order status">
            <div className="recent-order-banner-info">
              <span className="recent-order-pill">Order Recorded</span>
              <p>
                <strong>#{lastOrder.order_number}</strong>
                <span className="recent-order-time"> · Placed {formatOrderTimeAgo(lastOrder.created_at)}</span>
              </p>
            </div>
            <div className="recent-order-banner-actions">
              {isDemo ? (
                <Button
                  size="sm"
                  className="recent-order-whatsapp-btn"
                  onClick={() => {
                    setOrder(lastOrder);
                    setCartOpen(true);
                  }}
                >
                  View demo receipt
                </Button>
              ) : (
                <>
                  <Button asChild size="sm" className="recent-order-whatsapp-btn">
                    <a href={lastOrder.whatsapp_url} target="_blank" rel="noreferrer">
                      Send on WhatsApp again <ArrowUpRight aria-hidden="true" />
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setOrder(lastOrder);
                      setCartOpen(true);
                    }}
                  >
                    View receipt & bank details
                  </Button>
                </>
              )}
              <button
                type="button"
                className="recent-order-dismiss"
                onClick={startNewOrder}
                aria-label="Dismiss and start new order"
                title="Start a new order"
              >
                <X aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
        <section className="editorial-hero" id="our-note">
          <div className="editorial-copy">
            <div className="store-signature">
              <span className="signature-avatar">
                {profile.store_name?.charAt(0)?.toUpperCase() || "S"}
              </span>
              <div className="signature-meta">
                <span className="store-name-text">
                  {profile.store_name}
                  {profile.instagram_handle && (
                    <a 
                      href={`https://instagram.com/${profile.instagram_handle}`} 
                      target="_blank" 
                      rel="noreferrer"
                      className="inline-instagram-link"
                      aria-label="Instagram profile"
                    >
                      <Instagram className="w-3.5 h-3.5 inline text-muted-foreground" />
                    </a>
                  )}
                </span>
                <span className="signature-location">
                  {profile.store_location?.trim() ? (
                    <>📍 {profile.store_location.trim()}</>
                  ) : (
                    <>📍 Nigeria</>
                  )}
                </span>           
              </div>
            </div>
            <p className="eyebrow"><span /> Direct social commerce · Direct WhatsApp orders</p>
            <h1>Good things,<br /><em>meant to be ordered.</em></h1>
            <p className="hero-description">{profile.bio}</p>
            
            <div className="hero-trust-badges">
              <span className="trust-pill">⚡ Fast Order Dispatch</span>
              <span className="trust-pill">🛡️ Direct Bank Transfer</span>
              <span className="trust-pill">💬 Instant WhatsApp Order</span>
            </div>
          </div>
        </section>

        <section className="collection-section" id="collection">

          {/* Quick Search Bar */}
          <div className="storefront-search-wrap">
            <Search aria-hidden="true" className="storefront-search-icon" />
            <input
              type="search"
              className="storefront-search-input"
              placeholder="Search items, sizes, scents, or storage…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search catalog"
            />
            {searchQuery && (
              <button
                type="button"
                className="storefront-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                <X aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="collection-toolbar" aria-label="Filter collection">
            <div className="category-tabs" role="group" aria-label="Product categories">
              {categories.map((item) => (
                <button
                  key={item}
                  className={`category-tab ${category === item ? "is-current" : ""}`}
                  onClick={() => setCategory(item)}
                >
                  {item}
                  <span>
                    {item === "All items"
                      ? products.filter((p) => p.visible).length
                      : products.filter((p) => p.visible && p.category === item).length}
                  </span>
                </button>
              ))}
            </div>
            {filteredProducts.some((p) => p.stock > 0) && (
              <span className="stock-note">In stock & ready to dispatch <Check aria-hidden="true" /></span>
            )}
          </div>  
          {isLoading ? (
            <div className="empty-store">Just opening our doors…</div>
          ) : filteredProducts.length === 0 ? (
            <div className="empty-store">
              <Store aria-hidden="true" />
              {searchQuery ? (
                <div>
                  <p>No products matching “{searchQuery}” in {category}.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      setSearchQuery("");
                      setCategory("All items");
                    }}
                  >
                    Clear search & filters
                  </Button>
                </div>
              ) : (
                <p>This little shop is getting ready. Visit again soon.</p>
              )}
            </div>
          ) : (
            <div className="product-grid">
              {filteredProducts.map((product, index) => {
                const selected = selectedVariants[product.id];
                const currentVariant = selected ?? (product.variants.length === 1 ? (product.variants[0] ?? "") : "");
                const currentPrice = currentVariant
                  ? getVariantPrice(product, currentVariant)
                  : getProductPriceRange(product).hasRange
                    ? getProductPriceRange(product).min
                    : product.price;
                const hasDiscount = Boolean(product.compare_at_price && product.compare_at_price > currentPrice);
                const inCartQty = cart
                  .filter((line) => line.product.id === product.id)
                  .reduce((sum, line) => sum + line.quantity, 0);
                const remainingStock = Math.max(0, product.stock - inCartQty);

                return (
                  <article className="product-card" key={product.id}>
                    <div className="product-card-media">
                      <button
                        type="button"
                        className="product-photo-button"
                        onClick={() => openProductDetail(product)}
                        aria-label={`View details for ${product.name}`}
                      >
                        <img
                          src={product.image_url}
                          alt={product.name}
                          width={1024}
                          height={1280}
                          loading={index > 1 ? "lazy" : "eager"}
                          decoding="async"
                          fetchPriority={index === 0 ? "high" : "auto"}
                        />
                        {hasDiscount && <span className="photo-tag">On sale</span>}
                        <span className="stock-counter">
                          {product.stock < 1
                            ? "Just sold out"
                            : remainingStock < 1
                              ? "All in your bag"
                              : `${remainingStock} left`}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="product-card-add-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardAdd(product);
                        }}
                        disabled={remainingStock < 1}
                        aria-label={`Add ${product.name} to cart`}
                      >
                        <Plus aria-hidden="true" /> Add
                      </button>
                    </div>
                    <button
                      type="button"
                      className="product-card-info-btn"
                      onClick={() => openProductDetail(product)}
                    >
                      <div className="product-details">
                        <div className="product-details-main">
                          <span className="product-category">{product.category}</span>
                          <h3>{product.name}</h3>
                        </div>
                        <div className="product-price">
                          <span>
                            {currentVariant
                              ? formatNaira(currentPrice)
                              : getProductPriceRange(product).hasRange
                                ? `From ${formatNaira(currentPrice)}`
                                : formatNaira(currentPrice)}
                          </span>
                          {hasDiscount && <del>{formatNaira(product.compare_at_price!)}</del>}
                          {product.price_negotiable && (
                            <span className="product-negotiable-badge">Negotiable</span>
                          )}
                        </div>
                      </div>
                      {product.description?.trim() && (
                        <p className="product-description-preview">{product.description}</p>
                      )}
                    </button>
                    <button
                      type="button"
                      className="product-card-view-btn"
                      onClick={() => openProductDetail(product)}
                      aria-label={`View details for ${product.name}`}
                    >
                      View details
                    </button>
                    <div className="product-variants" role="group" aria-label={`Options for ${product.name}`}>
                      {product.variants.map((variant) => {
                        const isSelected = currentVariant === variant;
                        const label = getVariantLabel(variant);
                        return (
                          <button
                            key={variant}
                            type="button"
                            className={`variant-pill ${isSelected ? "is-selected" : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedVariants((curr) => ({ ...curr, [product.id]: variant }));
                              toast.success(`Selected ${label}`);
                            }}
                            aria-pressed={isSelected}
                            aria-label={`Select ${label} for ${product.name}`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="small-business-note">
          <div className="note-number">A little<br />note, first.</div>
          <div><p className="eyebrow">Direct from our hands</p><h2>Good style.<br /><em>Good people.</em></h2></div>
          <p className="note-copy">Your order goes straight to us — no middlemen, no fuss. Choose your items, leave the delivery to us, and we’ll confirm your order with you on WhatsApp.</p>
          {isDemo ? (
            <button
              type="button"
              className="text-arrow-link"
              onClick={() => toast.info("This is a demo shop — real stores link straight to their seller’s WhatsApp.")}
            >
              Say hello <ArrowRight aria-hidden="true" />
            </button>
          ) : formatWhatsAppPhone(profile.whatsapp_phone || "") ? (
            <a
              className="text-arrow-link"
              href={`https://wa.me/${formatWhatsAppPhone(profile.whatsapp_phone || "")}`}
              target="_blank"
              rel="noreferrer"
            >
              Say hello <ArrowRight aria-hidden="true" />
            </a>
          ) : null}
        </section>

        <footer className="store-footer">
          <a href="#top" style={{ textDecoration: "none" }}>
           <SendCartLogo size="md" variant="light" />
          </a>
          <span>Thoughtfully curated. Delivered directly to your door.</span>
          <div className="store-footer-links">
            <a href="/terms#pricing">Platform Pricing</a>
            <a href="mailto:hellosendcart@gmail.com">Contact Support</a>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/dashboard">
              Start your free shop <ArrowUpRight />
            </a>
          </div>
        </footer>
      </main>

      {/* Product Detail Bottom Sheet */}
      <Sheet
        open={Boolean(detailProduct)}
        onOpenChange={(open) => {
          if (!open) setDetailProduct(null);
        }}
      >
        <SheetContent side="bottom" className="product-detail-sheet">
          {detailProduct && (() => {
            const imgs = getProductImages(detailProduct);
            const activeImg = imgs[detailImageIndex] ?? detailProduct.image_url;
            const activeVariant =
              detailVariant || (detailProduct.variants.length === 1 ? (detailProduct.variants[0] ?? "") : "");
            const activePrice = activeVariant
              ? getVariantPrice(detailProduct, activeVariant)
              : getProductPriceRange(detailProduct).hasRange
                ? getProductPriceRange(detailProduct).min
                : detailProduct.price;
            const hasDiscount = Boolean(detailProduct.compare_at_price && detailProduct.compare_at_price > activePrice);
            const inCartQty = cart
              .filter((line) => line.product.id === detailProduct.id)
              .reduce((sum, line) => sum + line.quantity, 0);
            const remainingStock = Math.max(0, detailProduct.stock - inCartQty);
            const needsVariantChoice = detailProduct.variants.length > 1 && !activeVariant;

            return (
              <>
                <SheetHeader className="cart-sheet-heading">
                  <p className="eyebrow">{detailProduct.category}</p>
                  <SheetTitle>{detailProduct.name}</SheetTitle>
                  <SheetDescription className="product-detail-meta">
                    <span className="product-detail-price">
                      {!activeVariant && getProductPriceRange(detailProduct).hasRange
                        ? `From ${formatNaira(activePrice)}`
                        : formatNaira(activePrice)}
                    </span>
                    {hasDiscount && (
                      <del className="product-detail-compare">{formatNaira(detailProduct.compare_at_price!)}</del>
                    )}
                    {detailProduct.price_negotiable && (
                      <span className="product-negotiable-badge">Negotiable</span>
                    )}
                    <span className="product-detail-stock">
                      {detailProduct.stock < 1
                        ? "Out of stock"
                        : remainingStock < 1
                          ? "All in your bag"
                          : `${remainingStock} left`}
                    </span>
                  </SheetDescription>
                </SheetHeader>

                <div className="product-detail-body">
                  {activeImg && (
                    <div className="product-detail-gallery">
                      <img
                        src={activeImg}
                        alt={detailProduct.name}
                        className="product-detail-main-img"
                      />
                      {imgs.length > 1 && (
                        <div className="product-detail-thumbs">
                          {imgs.map((url, idx) => (
                            <button
                              type="button"
                              key={`${url}-${idx}`}
                              className={idx === detailImageIndex ? "is-active" : ""}
                              onClick={() => setDetailImageIndex(idx)}
                              aria-label={`View photo ${idx + 1} of ${detailProduct.name}`}
                            >
                              <img src={url} alt="" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {detailProduct.description?.trim() && (
                    <p className="product-detail-description">{detailProduct.description}</p>
                  )}

                  {detailProduct.variants.length > 0 && (
                    <div className="variant-options-group">
                      <span className="variant-options-label">Options</span>
                      <div className="variant-options-grid" role="radiogroup" aria-label={`Options for ${detailProduct.name}`}>
                        {detailProduct.variants.map((v) => {
                          const active = activeVariant === v;
                          const parsed = parseVariant(v, detailProduct.price);
                          return (
                            <button
                              key={v}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`variant-option-btn ${active ? "is-active" : ""}`}
                              onClick={() => setDetailVariant(v)}
                            >
                              <span>{parsed.name}</span>
                              {parsed.price !== detailProduct.price && (
                                <small style={{ display: "block", fontSize: "10px", opacity: 0.85 }}>
                                  {formatNaira(parsed.price)}
                                </small>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <SheetFooter className="cart-sheet-footer">
                  <Button
                    className="variant-picker-submit"
                    disabled={remainingStock < 1 || needsVariantChoice}
                    onClick={() => {
                      const chosen = activeVariant || detailProduct.variants[0] || "One size";
                      const added = addToCart(detailProduct, chosen);
                      if (added) {
                        if (detailProduct.variants.length > 0 && chosen) {
                          setSelectedVariants((curr) => ({ ...curr, [detailProduct.id]: chosen }));
                        }
                        setDetailProduct(null);
                      }
                    }}
                  >
                    {detailProduct.stock < 1
                      ? "Out of stock"
                      : remainingStock < 1
                        ? "All in your bag"
                        : `Add to cart · ${formatNaira(activePrice)}`}
                  </Button>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
      
      {/* Variant Selection Bottom Sheet */}
      <Sheet open={Boolean(pickerProduct)} onOpenChange={(open) => { if (!open) setPickerProduct(null); }}>
        <SheetContent side="bottom" className="variant-picker-sheet">
          {pickerProduct && (
            <>
              <SheetHeader className="cart-sheet-heading">
                <p className="eyebrow">Select an option</p>
                <SheetTitle>Choose option</SheetTitle>
                <SheetDescription>Pick your preferred option before adding to cart.</SheetDescription>
              </SheetHeader>
              <div className="variant-picker-product">
                {(() => {
                  const imgs = getProductImages(pickerProduct);
                  const activeImg = imgs[pickerImageIndex] ?? pickerProduct.image_url;
                  return (
                    <div className="variant-picker-gallery">
                      <img src={activeImg} alt={pickerProduct.name} width={64} height={80} />
                      {imgs.length > 1 && (
                        <div className="variant-picker-thumbs">
                          {imgs.map((url, idx) => (
                            <button
                              type="button"
                              key={`${url}-${idx}`}
                              className={idx === pickerImageIndex ? "is-active" : ""}
                              onClick={() => setPickerImageIndex(idx)}
                              aria-label={`View photo ${idx + 1}`}
                            >
                              <img src={url} alt="" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="variant-picker-details">
                <span className="product-category">{pickerProduct.category}</span>
                  <h3>{pickerProduct.name}</h3>
                  <span className="price">
                    {formatNaira(
                      pickerVariant
                        ? getVariantPrice(pickerProduct, pickerVariant)
                        : pickerProduct.price
                    )}
                  </span>
                </div>
              </div>
              <div className="variant-options-group">
                <span className="variant-options-label">Available options</span>
                <div className="variant-options-grid" role="radiogroup">
                  {pickerProduct.variants.map((v) => {
                    const active = pickerVariant === v;
                    const parsed = parseVariant(v, pickerProduct.price);
                    return (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`variant-option-btn ${active ? "is-active" : ""}`}
                        onClick={() => setPickerVariant(v)}
                      >
                        <span>{parsed.name}</span>
                        {parsed.price !== pickerProduct.price && (
                          <small style={{ display: "block", fontSize: "10px", opacity: 0.85 }}>
                            {formatNaira(parsed.price)}
                          </small>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <SheetFooter className="cart-sheet-footer">
               <Button
                  className="variant-picker-submit"
                  disabled={!pickerVariant}
                  onClick={() => {
                    if (pickerProduct && pickerVariant) {
                      const added = addToCart(pickerProduct, pickerVariant);
                      if (added) {
                        setSelectedVariants((curr) => ({ ...curr, [pickerProduct.id]: pickerVariant }));
                        setPickerProduct(null);
                      }
                    }
                  }}
                >
                  Add {pickerVariant ? `(${getVariantLabel(pickerVariant)}) ` : ""}to cart ·{" "}
                  {formatNaira(
                    pickerVariant
                      ? getVariantPrice(pickerProduct, pickerVariant)
                      : pickerProduct.price
                  )}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>                                
      <Sheet
        open={cartOpen}
        onOpenChange={(open) => {
          setCartOpen(open);
          if (!open) {
            setCheckoutStep("bag");
          }
        }}
      >
        <SheetContent side="bottom" className="store-cart-sheet store-checkout-sheet">
          {order || (cart.length === 0 && lastOrder) ? (
            /* ================= STEP 3: ORDER CONFIRMED / INVOICE ================= */
            (() => {
              const displayOrder = order || lastOrder!;
              const savedWhatsAppUrl =
                "whatsapp_url" in displayOrder && typeof displayOrder.whatsapp_url === "string"
                  ? displayOrder.whatsapp_url
                  : undefined;
              const fallbackPhone = formatWhatsAppPhone(profile.whatsapp_phone || "");
              const activeWhatsAppUrl =
                whatsAppUrl ||
                savedWhatsAppUrl ||
                (fallbackPhone ? `https://wa.me/${fallbackPhone}` : "");
              return (
                <>
                  <SheetHeader className="cart-sheet-heading">
                    <div className="order-success-icon"><CircleCheck aria-hidden="true" /></div>
                    <p className="eyebrow">{isDemo ? "Demo receipt" : "Order placed"}</p>
                    <SheetTitle>{isDemo ? "Sample order preview." : "Your order is with us."}</SheetTitle>
                    <SheetDescription>
                      {isDemo
                        ? "This is a preview only — no order was saved and no WhatsApp message was sent."
                        : displayOrder === lastOrder && !order
                          ? `Recorded ${formatOrderTimeAgo(lastOrder.created_at)}. Send your details on WhatsApp to complete.`
                          : "Send your order details on WhatsApp to complete placement."}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="order-invoice">
                    <div className="invoice-order-ref">
                      <span>Order reference</span>
                      <strong>{displayOrder.order_number}</strong>
                    </div>
                    <div className="invoice-lines">
                      {displayOrder.items.map((line) => (
                        <div key={`${line.product.id}-${line.variant}`}>
                          <span>
                            {line.product.name}{" "}
                            <small>· {getVariantLabel(line.variant)} × {line.quantity}</small>
                          </span>
                          <strong>
                            {formatNaira(getVariantPrice(line.product, line.variant) * line.quantity)}
                          </strong>
                        </div>
                      ))}
                      <div>
                        <span>Delivery · {displayOrder.delivery_zone}</span>
                        <strong>{getDeliveryFeeLabel(displayOrder.delivery_zone, displayOrder.delivery_fee)}</strong>
                      </div>
                    </div>
                    <div className="invoice-total">
                      <span>{displayOrder.delivery_fee === 0 ? "Total to transfer for items" : "Total to transfer"}</span>
                      <strong>{formatNaira(displayOrder.delivery_fee === 0 ? displayOrder.subtotal : displayOrder.total)}</strong>
                    </div>
                    {profile.bank_account && profile.bank_account !== "0000000000" ? (
                      <div className="bank-details">
                        <div><span>Direct bank transfer</span><strong>{displayOrder.customer_name ? profile.bank_name : ""}</strong></div>
                        <div>
                        <div><strong className="bank-number">{profile.bank_account}</strong><span>{profile.bank_account_name}</span></div>
                          <div className="payment-screenshot-notice">
                            <Camera aria-hidden="true" />
                            <div>
                              <strong>How to complete payment:</strong>
                              <span>1. Copy the account number and transfer. 2. Tap below to send your receipt on WhatsApp.</span>
                            </div>
                          </div>
                          <Button variant="outline" size="icon" aria-label="Copy account number" onClick={() => void copyAccount()}>
                            {accountCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                          </Button>
                        </div>
                        <small>Double-check the account name matches this shop before sending.</small>
                      </div>
                    ) : (
                      <div className="bank-details" style={{ textAlign: "left" }}>
                        <div><span>Direct bank transfer</span><strong>To be confirmed</strong></div>
                        <p style={{ fontSize: "11px", color: "var(--muted-foreground)", margin: "4px 0 8px", lineHeight: "1.5" }}>
                          Bank account details will be shared directly by the seller on WhatsApp.
                        </p>
                      </div>
                    )}
                  </div>
                  
                  {/* Primary WhatsApp Button */}
                  <div style={{ marginTop: "16px", marginBottom: "8px" }}>
                    {isDemo ? (
                      <div
                        className="demo-transfer-note"
                        style={{ marginTop: 0, textAlign: "center", padding: "12px" }}
                      >
                        <strong>This is a demo.</strong> No WhatsApp message was sent. On a real shop, this button opens WhatsApp with the full order ready to send to the seller.
                      </div>
                      ) : activeWhatsAppUrl ? (
                      <>
                        <Button asChild className="w-full" size="lg" style={{ width: "100%", gap: "8px", fontWeight: 600 }}>
                          <a href={activeWhatsAppUrl} target="_blank" rel="noreferrer">
                            Send Order on WhatsApp Again <ArrowUpRight aria-hidden="true" />
                          </a>
                        </Button>
                        <p style={{ textAlign: "center", fontSize: "11px", color: "var(--muted-foreground)", marginTop: "6px" }}>
                          Already sent your message? The seller will confirm your order and delivery shortly.
                        </p>
                      </>
                    ) : (
                      <p style={{ textAlign: "center", fontSize: "12px", color: "var(--muted-foreground)", marginTop: "6px" }}>
                        This seller has not added a WhatsApp number yet.
                      </p>
                    )}
                  </div>

                  <SheetFooter className="cart-sheet-footer" style={{ marginTop: "8px" }}>
                    {!isDemo && (
                      <Button variant="outline" asChild>
                        <a href={`/order/${displayOrder.order_number}`} target="_blank" rel="noreferrer">
                          Track receipt
                        </a>
                      </Button>
                    )}
                    <Button variant="outline" onClick={startNewOrder}>Start a new order</Button>
                  </SheetFooter>
                </>
              );
            })()
          ) : checkoutStep === "delivery" ? (
            /* ================= STEP 2: DELIVERY & CHECKOUT FORM ================= */
            <>
              <SheetHeader className="cart-sheet-heading">
                <Button
                  variant="ghost"
                  size="icon"
                  className="back-to-bag"
                  aria-label="Back to cart"
                  onClick={() => setCheckoutStep("bag")}
                >
                  <ArrowLeft />
                </Button>
                <p className="eyebrow">Nearly there</p>
                <SheetTitle>Let’s get it to you.</SheetTitle>
                <SheetDescription>We’ll confirm everything together on WhatsApp.</SheetDescription>
              </SheetHeader>
              <div className="checkout-form">
                <label htmlFor="customer-name">Your name</label>
                <Input
                  id="customer-name"
                  placeholder="How should we address you?"
                  autoComplete="name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                />

                <label htmlFor="customer-phone">WhatsApp number</label>
                <Input
                  id="customer-phone"
                  placeholder="081 6132 3856"
                  type="tel"
                  autoComplete="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                />

                <label htmlFor="delivery-zone">Delivery option / destination</label>
                <select
                  id="delivery-zone"
                  className="delivery-select"
                  value={activeDeliveryZone}
                  onChange={(event) => setDeliveryZone(event.target.value)}
                >
                  {Object.keys(profile.delivery_zones).map((zone) => {
                    const fee = profile.delivery_zones[zone]?.fee ?? 0;
                    return (
                      <option key={zone} value={zone}>
                        {zone} · {getDeliveryFeeLabel(zone, fee)}
                      </option>
                    );
                  })}
                </select>
                
                <label htmlFor="delivery-address">Street address & nearest landmark</label>
                <Textarea
                  id="delivery-address"
                  placeholder="e.g. 14 Market Road, beside First Bank, or street address with nearest landmark"
                  autoComplete="street-address"
                  rows={2}
                  maxLength={300}
                  value={deliveryAddress}
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                />
                <span style={{ fontSize: "11px", color: "var(--muted-foreground)", textAlign: "right" }}>
                  {deliveryAddress.length}/300
                </span>
              </div>

              <div className="delivery-summary">
                <div>
                  <span>Items subtotal</span>
                  <strong>{formatNaira(subtotal)}</strong>
                </div>
                <div>
                  <span>Delivery · {activeDeliveryZone}</span>
                  <strong>{getDeliveryFeeLabel(activeDeliveryZone, deliveryFee)}</strong>
                </div>
                <div>
                  <span>Total to transfer</span>
                  <strong>{deliveryFee === 0 ? formatNaira(subtotal) : formatNaira(subtotal + deliveryFee)}</strong>
                </div>
                {deliveryFee === 0 && (
                  <p className="delivery-policy-hint">
                    {activeDeliveryZone.toLowerCase().includes("park")
                      ? "📦 Pay the driver or loader directly when picking up your package at the motor park."
                      : activeDeliveryZone.toLowerCase().includes("whatsapp") || activeDeliveryZone.toLowerCase().includes("courier")
                      ? "💬 Dispatch fee will be calculated on WhatsApp based on your exact landmark."
                      : "🛵 Transfer the product cost now, and pay the dispatch rider directly at your doorstep."}
                  </p>
                )}
              </div>
              <p className="transfer-disclaimer">You’ll transfer directly to the seller. We never hold your money.</p>
              <SheetFooter className="cart-sheet-footer">
                <Button
                  className="continue-checkout"
                  disabled={submittingOrder}
                  onClick={() => void placeOrder()}
                >
                  {submittingOrder ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden="true" style={{ width: 15, height: 15, marginRight: 6 }} />
                      Preparing order…
                    </>
                  ) : (
                    <>
                      Save order &amp; see payment details <ArrowUpRight aria-hidden="true" />
                    </>
                  )}
                </Button>
              </SheetFooter>
            </>
          ) : (
            /* ================= STEP 1: SHOPPING BAG ================= */
            <>
              <SheetHeader className="cart-sheet-heading">
                <p className="eyebrow">Your order</p>
                <SheetTitle>
                  Your cart
                  <span className="bag-heading-count"> · {itemCount} {itemCount === 1 ? "item" : "items"}</span>
                </SheetTitle>
                <SheetDescription>Review your items before checkout.</SheetDescription>
              </SheetHeader>
              {cart.length ? (
                <div className="cart-lines">
                  {cart.map((line) => (
                    <div className="cart-line" key={`${line.product.id}-${line.variant}`}>
                      <img src={line.product.image_url} alt="" width={80} height={100} />
                      <div className="cart-line-info">
                        <h3>{line.product.name}</h3>
                        <span>{getVariantLabel(line.variant)}</span>
                        <strong>{formatNaira(getVariantPrice(line.product, line.variant))}</strong>
                        <div className="quantity-control">
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`Remove one ${line.product.name}`}
                            onClick={() => changeQuantity(line, -1)}
                          >
                            <Minus />
                          </Button>
                          <span>{line.quantity}</span>
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`Add one ${line.product.name}`}
                            disabled={
                              cart
                                .filter((item) => item.product.id === line.product.id)
                                .reduce((sum, item) => sum + item.quantity, 0) >= line.product.stock
                            }
                            onClick={() => changeQuantity(line, 1)}
                          >
                            <Plus />
                          </Button>
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="remove-line"
                        aria-label={`Remove ${line.product.name} (${line.variant})`}
                        onClick={() =>
                          setCart((current) =>
                            current.filter(
                              (row) =>
                                !(
                                  row.product.id === line.product.id &&
                                  row.variant === line.variant
                                ),
                            ),
                          )
                        }
                      >
                        <X />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="cart-empty">
                  <ShoppingBag />
                  <p>Your cart is empty.</p>
                  <Button variant="outline" onClick={() => setCartOpen(false)}>
                    Browse items
                  </Button>
                </div>
              )}
              {cart.length > 0 && (
                <>
                  <div className="cart-subtotal">
                    <span>Subtotal</span>
                    <strong>{formatNaira(subtotal)}</strong>
                  </div>
                  <p className="cart-delivery-note">Delivery is added when you choose your location.</p>
                  <SheetFooter className="cart-sheet-footer">
                    <Button className="continue-checkout" onClick={() => setCheckoutStep("delivery")}>
                      Continue to delivery <ArrowRight aria-hidden="true" />
                    </Button>
                  </SheetFooter>
                </>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
      {/* Floating high-converting checkout pill (or recent order pill) */}
      {itemCount > 0 && !cartOpen ? (
        <button
          type="button"
          className="mobile-view-bag-pill"
          onClick={() => {
            setOrder(null);
            setCheckoutStep("bag");
            setCartOpen(true);
          }}
          aria-label={`View bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}, total ${formatNaira(subtotal)}`}
        >
          <span className="pill-bag-info">
            <ShoppingBag aria-hidden="true" />
            <span className="pill-count-badge">{itemCount}</span>
            <span>View Bag</span>
          </span>
          <span className="pill-price-wrap">
            <strong>{formatNaira(subtotal)}</strong>
            <ArrowRight aria-hidden="true" />
          </span>
        </button>
      ) : lastOrder && !cartOpen ? (
        <button
          type="button"
          className="mobile-view-bag-pill recent-order-pill-mobile"
          onClick={() => {
            setOrder(lastOrder);
            setCartOpen(true);
          }}
          aria-label={`View recent order ${lastOrder.order_number}`}
        >
          <span className="pill-bag-info">
            <CircleCheck aria-hidden="true" style={{ width: 14, height: 14, color: "#10B981" }} />
            <span>Order #{lastOrder.order_number.slice(-8)}</span>
          </span>
          <span className="pill-price-wrap">
            <strong>View receipt</strong>
            <ArrowRight aria-hidden="true" />
          </span>
        </button>
      ) : null}

      {/* Mobile bottom navigation bar: Cart centered so corners stay clear */}
      <div className="mobile-bottom-bar">
        <Button
          variant="ghost"
          onClick={() => document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" })}
        >
          <Menu aria-hidden="true" />
          <span>Collection</span>
        </Button>

        <Button
          variant="ghost"
          className="cart-center-btn"
          onClick={() => {
            setOrder(null);
            setCheckoutStep("bag");
            setCartOpen(true);
          }}
        >
          <ShoppingBag aria-hidden="true" />
          <span>Cart</span>
          {itemCount > 0 && <span className="cart-count-dot">{itemCount}</span>}
        </Button>

        <Button
          variant="ghost"
          onClick={() => document.getElementById("our-note")?.scrollIntoView({ behavior: "smooth" })}
        >
          <Store aria-hidden="true" />
          <span>Our note</span>
        </Button>
      </div>
    </div>
  );
}
