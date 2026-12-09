import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/Storefront";

export const Route = createFileRoute("/s/$storeSlug")({
  head: () => ({
    meta: [
      { title: "Shop thoughtful Lagos style — SendCart" },
      { name: "description", content: "Discover the latest pieces and place your order directly on WhatsApp with SendCart." },
      { title: "Order direct on WhatsApp — SendCart" },
      { property: "og:title", content: "Order direct on WhatsApp — SendCart" },
      
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StoreRoute,
});

function StoreRoute() {
  const { storeSlug } = Route.useParams();
  return <Storefront storeSlug={storeSlug} />;
}
