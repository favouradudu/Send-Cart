import { createFileRoute, Link } from "@tanstack/react-router";
import { SendCartLogo } from "@/components/SendCartLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ArrowLeft, Mail } from "lucide-react";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "FAQ & About — SendCart" },
      {
        name: "description",
        content:
          "Common questions about SendCart, how direct bank transfers work, plan limits, and how to reach our team.",
      },
      { property: "og:title", content: "FAQ & About — SendCart" },
      {
        property: "og:description",
        content:
          "Common questions about SendCart, how direct bank transfers work, plan limits, and how to reach our team.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FaqPage,
});

const faqs = [
  {
    q: "Does SendCart touch or hold my money?",
    a: "No. Buyers transfer 100% of every order payment directly into your own bank account. SendCart charges zero commission and never holds or pools buyer funds.",
  },
  {
    q: "What is included in the free plan?",
    a: "The Free Starter plan gives you up to 8 active products and 30 orders every month. No credit card is required to open your shop.",
  },
  {
    q: "How do upgrades work?",
    a: "You can stay free forever or upgrade anytime from your dashboard: Booster Pack is ₦1,000 once for +50 extra order credits that never expire, Pro Merchant is ₦4,500/month for up to 50 active products and unlimited orders, and Power Store is ₦10,000/month for unlimited active products and unlimited orders.",
  },
  {
    q: "What happens if a buyer places an order and never pays?",
    a: "You can mark the order as Cancelled / Unresponsive from your Orders tab. Your product stock returns automatically so you can sell it to the next buyer. Cancelled orders cannot be reopened, so late buyers simply place a fresh order.",
  },
  {
    q: "Do my buyers need to create an account?",
    a: "No. Buyers open your link, choose their options, enter delivery details, and send an itemised order straight to your WhatsApp.",
  },
  {
    q: "How do delivery fees work?",
    a: "You set your own delivery areas and fees in Shop Settings (for example, Mainland, Island, or Outside Lagos). You can also offer a WhatsApp delivery quote for areas where the fee depends on distance.",
  },
  {
    q: "Do I need a website to use SendCart?",
    a: "No. Paste your SendCart shop link in your Instagram bio, TikTok profile, or WhatsApp status, or share your shop QR code.",
  },
];

function FaqPage() {
  return (
    <div className="legal-page min-h-screen bg-background text-foreground">
      <header className="legal-header">
        <Link to="/" style={{ textDecoration: "none" }}>
          <SendCartLogo size="md" />
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <ThemeToggle />
          <Link to="/" className="legal-back-link">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to home
          </Link>
        </div>
      </header>

      <main className="legal-container">
        <div className="legal-intro">
          <p className="eyebrow">Help & Info</p>
          <h1>Frequently Asked Questions</h1>
          <p className="legal-effective">Everything sellers and buyers need to know before ordering.</p>
        </div>

        <div className="legal-content">
          {faqs.map((item) => (
            <section key={item.q} className="legal-section">
              <h2>{item.q}</h2>
              <p>{item.a}</p>
            </section>
          ))}

          <section className="legal-section">
            <h2>About SendCart</h2>
            <p>
              SendCart is an independent catalog and order-taking tool built for Nigerian Instagram,
              TikTok, and WhatsApp sellers. We built it so small shops can stop losing orders in
              DMs, show clear prices and stock, and receive itemised WhatsApp orders with direct
              bank transfers.
            </p>
            <div className="legal-contact-card">
              <Mail className="h-4 w-4" />
              <span>
                Need help? Email{" "}
                <a
                  href="mailto:hellosendcart@gmail.com"
                  style={{ textDecoration: "underline", color: "inherit" }}
                >
                  <strong>hellosendcart@gmail.com</strong>
                </a>
              </span>
            </div>
          </section>
        </div>
      </main>

      <footer className="legal-footer">
        <span>© {new Date().getFullYear()} SendCart. All rights reserved.</span>
        <div className="legal-footer-links">
          <Link to="/faq">FAQ</Link>
          <Link to="/terms">Terms of Service</Link>
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/dashboard">Vendor Login</Link>
        </div>
      </footer>
    </div>
  );
}
