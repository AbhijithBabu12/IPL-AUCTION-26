"use client";

import Image from "next/image";
import { useState, type ComponentType } from "react";

/**
 * The button only. The assistant and framer-motion download on first click, not
 * on every page view.
 */
export default function AiLauncher() {
  const [Widget, setWidget] = useState<ComponentType<{ defaultOpen?: boolean }> | null>(null);

  if (Widget) return <Widget defaultOpen />;

  return (
    <div style={{ position: "fixed", bottom: "24px", right: "24px", zIndex: 50 }}>
      <button
        aria-label="Open Rocky, the SFL assistant"
        className="sfl-chatbot-pulse"
        onClick={() => {
          void import("@/components/ai/auction-ai-widget").then((module) =>
            setWidget(() => module.default),
          );
        }}
        style={{
          width: "60px",
          height: "60px",
          borderRadius: "4px",
          background: "#0b0b0b",
          border: "1px solid #2e2e2e",
          borderBottom: "3px solid #ff5a00",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.7)",
          overflow: "hidden",
        }}
        type="button"
      >
        <Image alt="" height={42} src="/images/sfl.png" style={{ objectFit: "contain" }} width={42} />
      </button>
    </div>
  );
}
