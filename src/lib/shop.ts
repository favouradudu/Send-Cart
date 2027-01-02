export type ShopCategory = "Best Sellers" | "New Arrivals" | "Sale";

export type ShopProduct = {
  id: string;
  vendor_id?: string;
  name: string;
  category: ShopCategory | string;
  description: string;
  price: number;
  compare_at_price: number | null;
  price_negotiable?: boolean;
  stock: number;
  variants: string[];
  image_url: string;
  images?: string[];
  visible: boolean;
};

export function getProductImages(product: Pick<ShopProduct, "image_url" | "images">): string[] {
  const list = (product.images ?? []).map((url) => url.trim()).filter(Boolean);
  if (list.length > 0) return list;
  return product.image_url?.trim() ? [product.image_url.trim()] : [];
}

export type StoreTheme = "editorial" | "modern" | "bold";

export type ShopPlan = "free" | "pro" | "power" | "unlimited";

/**
 * Parses variant objects ({ name, price }) or strings with an explicit currency marker
 * such as "256GB: ₦490,000", "512GB: N550000", or plain "Size - 42" (uses basePrice).
 */
export function parseVariant(raw: unknown, basePrice: number): { name: string; price: number } {
  if (typeof raw === "object" && raw !== null && "name" in raw) {
    return { name: String((raw as { name: unknown }).name).trim(), price: Number((raw as { price?: unknown }).price) || basePrice };
  }
  const str = String(raw).trim();
  const match = str.match(/^(.+?)(?:\s*[:=-]\s*|\s*\(\s*)[₦N]\s*([\d,]+)\s*\)?$/i);
  if (match && match[1] && match[2]) {
    const name = match[1].trim();
    const priceNum = parseInt(match[2].replace(/,/g, ""), 10);
    if (!isNaN(priceNum) && priceNum > 0) {
      return { name, price: priceNum };
    }
  }
  return { name: str, price: basePrice };
}

export function getVariantLabel(raw: unknown): string {
  if (typeof raw === "object" && raw !== null && "name" in raw) {
    return String((raw as { name: unknown }).name).trim();
  }
  const str = String(raw).trim();
  const match = str.match(/^(.+?)(?:\s*[:=-]\s*|\s*\(\s*)[₦N]\s*[\d,]+\s*\)?$/i);
  return match && match[1] ? match[1].trim() : str;
}


export function getVariantPrice(product: ShopProduct, variantName: string): number {
  if (!variantName || !product.variants?.length) return product.price;
  const cleanTarget = getVariantLabel(variantName).toLowerCase();
  for (const v of product.variants) {
    const parsed = parseVariant(v, product.price);
    if (parsed.name.toLowerCase() === cleanTarget || getVariantLabel(v).toLowerCase() === cleanTarget) {
      return parsed.price;
    }
  }
  return product.price;
}

export function getProductPriceRange(product: ShopProduct): { min: number; max: number; hasRange: boolean } {
  if (!product.variants?.length) {
    return { min: product.price, max: product.price, hasRange: false };
  }
  const prices = product.variants.map((v) => parseVariant(v, product.price).price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return { min, max, hasRange: min !== max };
}

export type ShopProfile = {
  id: string;
  vendor_code?: string;
  store_slug: string;
  store_name: string;
  store_location?: string;
  bio: string;
  avatar_url: string;
  whatsapp_phone: string;
  instagram_handle: string;
  bank_name: string;
  bank_account: string;
  bank_account_name: string;
  delivery_zones: Record<string, { fee: number }>;
  plan: ShopPlan;
  plan_expires_at?: string | null;
  order_credits: number;
  store_theme?: StoreTheme;
  store_active?: boolean;
};
 
export const DEFAULT_DELIVERY_ZONES: Record<string, { fee: number }> = {
  "Local Dispatch Rider (Within town)": { fee: 1000 },
  "Motor Park Waybill (Interstate)": { fee: 2500 },
  "Nationwide Doorstep Courier (Confirm on WhatsApp)": { fee: 0 },
};

export const DEMO_SLUG = "sendcart";
export const DEMO_VENDOR_PHONE = "2348000000000";

export function formatWhatsAppPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  
  // Converts standard 11-digit Nigerian numbers (e.g. 08012345678 -> 2348012345678)
  if (digits.startsWith("0") && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  // Converts 10-digit numbers without leading 0 (e.g. 8012345678 -> 2348012345678)
  if (digits.length === 10 && !digits.startsWith("234")) {
    return `234${digits}`;
  }
  // Already has country code (e.g. 2348012345678)
  return digits;
}

export function getDeliveryFeeLabel(zoneName: string, fee: number): string {
  if (fee > 0) return formatNaira(fee);
  const lower = zoneName.toLowerCase();

  // 1. WhatsApp / dynamic quote takes highest priority over generic terms like "doorstep" or "courier"
  if (lower.includes("whatsapp") || lower.includes("confirm") || lower.includes("dynamic")) {
    return "Fee confirmed on WhatsApp";
  }

    // 2. Interstate bus park / driver pickup
  if (lower.includes("park") || lower.includes("waybill")) {
    return "Pay driver at park upon collection";
  }

  // 3. Local doorstep rider / dispatch
  if (lower.includes("rider") || lower.includes("arrival") || lower.includes("doorstep") || lower.includes("dispatch")) {
    return "Pay rider on arrival";
  }

  return "Pay on arrival";
}

export const DEMO_PROFILE: ShopProfile = {
  id: "demo-send-cart",
  vendor_code: "SC-VND-00101",
  store_slug: DEMO_SLUG,
  store_name: "SendCart Showcase",
  store_location: "Nigeria", 
  bio: "Gadgets, luxury fragrances, apparel & sneakers — ordered direct on WhatsApp with zero middlemen.",
  avatar_url: "",
  whatsapp_phone: DEMO_VENDOR_PHONE,
  instagram_handle: "sendcart.ng",
  bank_name: "Access Bank · demo",
  bank_account: "0000000000",
  bank_account_name: "SendCart Showcase",
  delivery_zones: {
    "Within City / Local Dispatch (Same-day or next-day)": { fee: 2000 },
    "Interstate Delivery / Waybill (2–4 days)": { fee: 4000 },
    "Motor Park Waybill (Pay driver at park upon collection)": { fee: 0 },
    "Dispatch Rider (Pay rider directly on delivery)": { fee: 0 },
  },
  plan: "free",
  order_credits: 0,
  store_theme: "modern",
};

export const DEMO_PRODUCTS: ShopProduct[] = [
  {
    id: "sc-gadget-iphone15",
    name: "iPhone 15 Pro",
    category: "Best Sellers",
    description: "Titanium chassis, A17 Pro chip, Action button, and 48MP Pro camera. Factory unlocked with full warranty.",
    price: 450000,
    compare_at_price: 480000,
    stock: 3,
    variants: ["128GB", "256GB: ₦490,000", "512GB: ₦550,000"],
    image_url: "https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=1000&q=80",
    visible: true,
  },
  {
    id: "sc-fragrance-vanilla",
    name: "Vanilla Amber Extrait",
    category: "New Arrivals",
    description: "Pure concentrated fragrance oil. Madagascar bourbon vanilla, warm golden amber, and soft white musk that lasts 48+ hours.",
    price: 18500,
    compare_at_price: null,
    stock: 12,
    variants: ["6ml", "12ml: ₦32,000", "50ml: ₦85,000"],
    image_url: "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=1000&q=80",
    visible: true,
  },
  {
    id: "sc-fashion-linen",
    name: "Relaxed Linen Set",
    category: "Best Sellers",
    description: "Tailored two-piece in 100% breathable linen. Relaxed camp collar shirt with matching drawstring trousers.",
    price: 48500,
    compare_at_price: null,
    stock: 5,
    variants: ["S", "M", "L", "XL"],
    image_url: "/images/aura-emerald-set.jpg",
    visible: true,
  },
  {
    id: "sc-footwear-sneakers",
    name: "Retro Leather Lows",
    category: "Sale",
    description: "Vintage court sneaker crafted with premium full-grain leather, padded collar, and cushioned rubber cupsole.",
    price: 38000,
    compare_at_price: 45000,
    stock: 4,
    variants: ["41", "42", "43", "44"],
    image_url: "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=1000&q=80",
    visible: true,
  },
];

export const DEMO_ORDERS: Array<{
  id?: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_zone: string;
  delivery_address?: string;
  delivery_fee?: number;
  total: number;
  status: "pending_confirmation" | "paid" | "dispatched" | "delivered";
  created_at: string;
}> = [
  {
    id: "demo-ord-1",
    order_number: "SC-ORD-7C31A9D2",
    customer_name: "Amaka Eze",
    customer_phone: "+234 802 334 1120",
    delivery_zone: "Within City / Local Dispatch (Same-day or next-day)",
    delivery_address: "14 Market Road, beside First Bank",
    delivery_fee: 2000,
    total: 80500,
    status: "pending_confirmation",
    created_at: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
  },
  {
    id: "demo-ord-2",
    order_number: "SC-ORD-4B86D108",
    customer_name: "Tunde Bakare",
    customer_phone: "+234 816 889 0041",
    delivery_zone: "Interstate Delivery / Waybill (2–4 days)",
    delivery_address: "5 Hospital Road, near Stadium Junction",
    delivery_fee: 4000,
    total: 34500,
    status: "paid",
    created_at: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
];

export const formatNaira = (amount: number) =>
  `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(amount)}`;

export const monthlyOrderLimit = 30;
export const freeProductLimit = 8;
export const proProductLimit = 50;

export const creditPackPrice = 1000;      // ₦1,000 for +50 order credits
export const creditPackCount = 50;
export const proMonthlyPrice = 4500;       // ₦4,500/month for up to 50 products & unlimited orders
export const powerMonthlyPrice = 10000;    // ₦10,000/month for unlimited products & custom domain
export const unlimitedMonthlyPrice = 4500; // alias for backwards compatibility

export function isFreeOrderBlocked(monthOrderCount: number, credits: number): boolean {
  return monthOrderCount >= monthlyOrderLimit && credits <= 0;
}

export function getEffectivePlan(
  profile: { plan?: ShopPlan | null; plan_expires_at?: string | null } | null | undefined,
): ShopPlan {
  if (!profile?.plan || profile.plan === "free") return "free";
  if (!profile.plan_expires_at) return "free";
  const expiresAt = new Date(profile.plan_expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return "free";
  return profile.plan;
}

export function buildWhatsAppOrderMessage(input: {
  storeName?: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryZone: string;
  deliveryAddress?: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    variant: string;
    negotiable?: boolean;
  }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
  bankName: string;
  bankAccount: string;
  bankAccountName: string;
}): string {
  const storeGreeting = input.storeName
    ? `Hello ${input.storeName}!`
    : `Hello ${DEMO_PROFILE.store_name}!`;

  const lines = input.items.map(
    (item) =>
      `• ${item.name || "Item"}${item.variant ? ` (${item.variant})` : ""} × ${item.quantity} — ${formatNaira((item.quantity || 1) * (item.unitPrice || 0))}${item.negotiable ? " (Negotiable)" : ""}`,
  );

  const isZeroFee = input.deliveryFee === 0;
  const deliveryFeeDisplay = getDeliveryFeeLabel(input.deliveryZone, input.deliveryFee);

  const totalDisplay = isZeroFee
    ? `${formatNaira(input.subtotal)} (+ delivery settled separately)`
    : formatNaira(input.total);

  const hasValidBank =
    Boolean(input.bankAccount) &&
    input.bankAccount !== "0000000000" &&
    input.bankAccount.trim().length > 0;

  const bankDetails =
    hasValidBank && input.bankName
      ? `${input.bankName} · ${input.bankAccount}`
      : "Account details will be provided directly on WhatsApp";

  return [
    `${storeGreeting} I'd like to place an order.`,
    `Order: ${input.orderNumber}`,
    "",
    `Name: ${input.customerName}`,
    `Phone: ${input.customerPhone}`,
    `Delivery Option: ${input.deliveryZone}`,
    input.deliveryAddress ? `Address & Landmark: ${input.deliveryAddress}` : null,
    "",
    "Items:",
    ...lines,
    "",
    `Subtotal: ${formatNaira(input.subtotal)}`,
    `Delivery: ${deliveryFeeDisplay}`,
    isZeroFee ? `Total to transfer for items: ${formatNaira(input.subtotal)}` : `Total: ${totalDisplay}`,
        "",
    "I'll transfer to your bank account and send my payment receipt here once done.",
  ]
    .filter((line) => line !== null)
    .join("\n");
}
