import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SendCartLogo } from "@/components/SendCartLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FeedbackModal } from "@/components/FeedbackModal";
import { ArrowRight, CheckCircle2, ShieldCheck, Smartphone, Store } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SendCart — Turn WhatsApp into your online store" },
      { name: "description", content: "The simple order-taking catalog for Nigerian social sellers. Direct bank transfers, automated WhatsApp order receipts, and zero commission fees." },
      { property: "og:title", content: "SendCart — Turn WhatsApp into your online store" },
      { property: "og:description", content: "The simple order-taking catalog for Nigerian social sellers. Direct bank transfers, automated WhatsApp order receipts, and zero commission fees." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://sendcart.vercel.app/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://sendcart.vercel.app/og-image.png" },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <div className="landing-page">
      {/* Top Navigation */}
      <header className="landing-nav">
        <div className="landing-brand">
          <Link to="/" style={{ textDecoration: "none" }}>
            <SendCartLogo size="md" variant="light" />
          </Link>
        </div>
        <div className="landing-nav-actions">
          <ThemeToggle />
          <Link to="/s/$storeSlug" params={{ storeSlug: "sendcart" }} className="landing-nav-link">
            See Example Store
          </Link>
          <Link to="/dashboard" className="landing-nav-btn">
            Open Dashboard
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="landing-hero">
        <div className="landing-pill">
          <span>MADE FOR NIGERIA INSTAGRAM & WHATSAPP SELLERS</span>
        </div>

        <h1 className="landing-title">
          Stop losing sales in the DMs.<br />
          <em>Turn WhatsApp into your storefront.</em>
        </h1>

        <p className="landing-subtitle">
          Give your buyers a fast, mobile catalog with one-tap WhatsApp checkout, custom delivery zones, and verified direct bank transfers. Zero commission fees.
        </p>

        <div className="landing-cta-group">
          <Link to="/dashboard" search={{ mode: "signup" }} className="landing-primary-btn">
            Create Your Store — Free
            <ArrowRight size={18} />
          </Link>
          <Link to="/s/$storeSlug" params={{ storeSlug: "sendcart" }} className="landing-secondary-btn">
            <Store size={18} />
            Explore Example Store
          </Link>
        </div>

        <p className="landing-footnote">
          Free Starter plan includes up to 8 active products and 30 orders every month. No credit card required.
        </p>

        {/* Feature Highlights Grid */}
        <div className="landing-features-grid">
          <div className="landing-feature-card">
            <div className="landing-feature-icon">
              <Smartphone size={22} />
            </div>
            <h3>1-Link Mobile Catalog</h3>
            <p>
              Paste your custom SendCart link in your Instagram bio, TikTok, or WhatsApp status. Fast, light, and optimized for Nigerian mobile data.
            </p>
          </div>

          <div className="landing-feature-card">
            <div className="landing-feature-icon">
              <ShieldCheck size={22} />
            </div>
            <h3>Direct Bank Transfers</h3>
            <p>
              Buyers pay 100% directly into your verified bank account (Access, GTB, Moniepoint, OPay). We never touch or hold your money.
            </p>
          </div>

          <div className="landing-feature-card">
            <div className="landing-feature-icon">
              <CheckCircle2 size={22} />
            </div>
            <h3>Itemised WhatsApp Orders</h3>
            <p>
              Receive ready-to-dispatch order tickets on WhatsApp with exact customer address, phone number, delivery fee, and transfer proof.
            </p>
          </div>
        </div>
        
        {/* How It Works */}
        <section style={{ marginTop: "56px" }}>
          <p className="eyebrow" style={{ marginBottom: "8px", textAlign: "center" }}>
            How it works
          </p>
          <h2 style={{ fontSize: "24px", fontWeight: 600, marginBottom: "20px" }}>
            Live in three simple steps.
          </h2>
          <div className="landing-features-grid">
            <div className="landing-feature-card">
              <div className="landing-feature-icon" style={{ fontWeight: 700, fontSize: "15px" }}>
                1
              </div>
              <h3>Set up your shop</h3>
              <p>
                Add your products, prices, delivery areas, Whatsapp number and the bank account buyers should transfer to.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="landing-feature-icon" style={{ fontWeight: 700, fontSize: "15px" }}>
                2
              </div>
              <h3>Share your link</h3>
              <p>
                Put your store link or QR code in your Instagram bio, TikTok profile, or WhatsApp status.
              </p>
            </div>

            <div className="landing-feature-card">
              <div className="landing-feature-icon" style={{ fontWeight: 700, fontSize: "15px" }}>
                3
              </div>
              <h3>Take orders on WhatsApp</h3>
              <p>
                Buyers send an itemised order straight to your WhatsApp and pay directly into your bank.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-footer-brand" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <SendCartLogo size="sm" variant="light" />
          <span>· The independent social commerce tool</span>
        </div>
        <div className="landing-footer-links">
          <Link to="/faq">FAQ</Link>
          <Link to="/terms">Terms of Service</Link>
          <Link to="/privacy">Privacy Policy</Link>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="landing-footer-btn"
          >
            Feedback
          </button>
          <Link to="/dashboard">Merchant Sign In</Link>
        </div>
      </footer>

      <FeedbackModal
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
      />
    </div>
  );
      }
