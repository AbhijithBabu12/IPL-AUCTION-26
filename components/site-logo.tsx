import Image from "next/image";

interface SiteLogoProps {
  /** Extra text shown after the logo+SFL, e.g. "Fantasy IPL" or "Lobby" */
  suffix?: string;
  /** Size of the logo image in px (default 28) */
  size?: number;
  /** Show only the framed emblem (for collapsed sidebar) */
  compact?: boolean;
  /** Additional className for the wrapper span */
  className?: string;
}

/**
 * SFL Wabi-Sabi brand mark — warm stoneware emblem + crisp "SFL" wordmark + terracotta seal + soft pill badge.
 */
export function SiteLogo({ suffix, size = 28, compact = false, className }: SiteLogoProps) {
  const framePadding = Math.max(4, Math.round(size * 0.16));

  return (
    <span
      className={`site-logo${className ? ` ${className}` : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.65rem",
      }}
    >
      <span
        aria-hidden
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: framePadding,
          borderRadius: "10px",
          background: "linear-gradient(145deg, #211e1a 0%, #161411 100%)",
          border: "1px solid rgba(235, 226, 212, 0.15)",
          boxShadow: "inset 0 1px 0 rgba(237, 230, 219, 0.08), 0 4px 12px rgba(0, 0, 0, 0.35)",
          flexShrink: 0,
        }}
      >
        <Image
          alt="SFL logo"
          height={size}
          src="/images/sfl.png"
          style={{ objectFit: "contain", display: "block", borderRadius: "6px" }}
          width={size}
        />
      </span>
      {!compact && (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            lineHeight: 1,
          }}
        >
          <span
            style={{
              color: "#ede6db",
              fontWeight: 700,
              letterSpacing: "-0.025em",
            }}
          >
            SFL
          </span>
          <span
            aria-hidden
            style={{
              width: "5px",
              height: "5px",
              borderRadius: "999px",
              background: "#d47348",
              display: "inline-block",
              flexShrink: 0,
            }}
          />
          {suffix ? (
            <span
              style={{
                fontFamily: "var(--font-body), sans-serif",
                fontSize: "0.48em",
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#e29570",
                padding: "0.28em 0.65em",
                border: "1px solid rgba(212, 115, 72, 0.32)",
                background: "rgba(212, 115, 72, 0.1)",
                borderRadius: "999px",
                whiteSpace: "nowrap",
              }}
            >
              {suffix}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
