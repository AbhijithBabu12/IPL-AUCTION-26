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
 * SFL Swiss brand mark — framed emblem + "SFL" wordmark + optional tracked index tag.
 */
export function SiteLogo({ suffix, size = 28, compact = false, className }: SiteLogoProps) {
  const framePadding = Math.max(3, Math.round(size * 0.14));

  return (
    <span
      className={`site-logo${className ? ` ${className}` : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.6rem",
      }}
    >
      <span
        aria-hidden
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: framePadding,
          borderRadius: "3px",
          background: "#0b0b0b",
          border: "1px solid #2c2c2c",
          borderLeft: "3px solid #ff5a00",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
          flexShrink: 0,
        }}
      >
        <Image
          alt="SFL logo"
          height={size}
          src="/images/sfl.png"
          style={{ objectFit: "contain", display: "block" }}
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
              color: "#f5f3ee",
              fontWeight: 800,
              letterSpacing: "-0.05em",
            }}
          >
            SFL
          </span>
          <span
            aria-hidden
            style={{
              width: "5px",
              height: "5px",
              background: "#ff5a00",
              display: "inline-block",
              flexShrink: 0,
            }}
          />
          {suffix ? (
            <span
              style={{
                fontFamily: "var(--font-mono), monospace",
                fontSize: "0.48em",
                fontWeight: 600,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#ff7a2f",
                padding: "0.24em 0.5em",
                border: "1px solid rgba(255, 90, 0, 0.36)",
                background: "rgba(255, 90, 0, 0.08)",
                borderRadius: "2px",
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
