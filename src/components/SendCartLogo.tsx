import React from "react";

export type SendCartLogoProps = {
  /** "light" = Dark Ink "Send" (for white/ivory pages); "dark" = Crisp White "Send" (for dark pages like Admin) */
  variant?: "light" | "dark";
  /** If true, renders only the dual-ribbon "S" mark (great for avatars, favicons, and compact pills) */
  iconOnly?: boolean;
  /** Pre-tuned size scales or a custom pixel height number */
  size?: "sm" | "md" | "lg" | "xl" | number;
  className?: string;
  href?: string;
};

const SIZE_MAP = {
  sm: { icon: 20, font: 16, gap: 7 },
  md: { icon: 26, font: 20, gap: 8 },
  lg: { icon: 32, font: 25, gap: 10 },
  xl: { icon: 42, font: 32, gap: 12 },
};

export function SendCartIcon({
  size = 26,
  variant = "light",
  className = "",
}: {
  size?: number;
  variant?: "light" | "dark";
  className?: string;
}) {
  const topColor = variant === "dark" ? "#FFFFFF" : "var(--foreground, currentColor)";
  const bottomColor = "#F97316"; // Vibrant Nigerian Commercial Orange

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}
    >
      {/* Top Ribbon (White on dark, Ink on light) */}
      <path
        d="M22 45L42 22C45 18.5 49.5 17 54 17H78C84.5 17 89 21.5 89 28C89 34.5 84.5 39 78 39H51C46 39 42 41.5 39 45.5L34 52C31.5 55 26.5 55 24 52L22.5 50.5C20 48 20 47 22 45Z"
        fill={topColor}
      />
      {/* Bottom Ribbon (Vibrant Orange) */}
      <path
        d="M78 55L58 78C55 81.5 50.5 83 46 83H22C15.5 83 11 78.5 11 72C11 65.5 15.5 61 22 61H49C54 61 58 58.5 61 54.5L66 48C68.5 45 73.5 45 76 48L77.5 49.5C80 52 80 53 78 55Z"
        fill={bottomColor}
      />
    </svg>
  );
}

export function SendCartLogo({
  variant = "light",
  iconOnly = false,
  size = "md",
  className = "",
  href,
}: SendCartLogoProps) {
  const config =
    typeof size === "number"
      ? { icon: size, font: Math.round(size * 0.78), gap: Math.round(size * 0.3) }
      : SIZE_MAP[size] || SIZE_MAP.md;

  const sendColor = variant === "dark" ? "#FFFFFF" : "var(--foreground, currentColor)";
  const cartColor = "#F97316";

  const content = (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: `${config.gap}px`,
        textDecoration: "none",
        lineHeight: 1,
        userSelect: "none",
      }}
    >
      <SendCartIcon size={config.icon} variant={variant} />
      {!iconOnly && (
        <span
          style={{
            fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            fontWeight: 800,
            fontSize: `${config.font}px`,
            letterSpacing: "-0.03em",
            display: "inline-flex",
            alignItems: "baseline",
          }}
        >
          <span style={{ color: sendColor }}>Send</span>
          <span style={{ color: cartColor }}>Cart</span>
        </span>
      )}
    </span>
  );

  if (href) {
    return (
      <a href={href} aria-label="SendCart Home" style={{ textDecoration: "none" }}>
        {content}
      </a>
    );
  }

  return content;
        }
