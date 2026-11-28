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
          width: "64px",
          height: "64px",
          borderRadius: "50%",
          background: "linear-gradient(135deg, #1e1b4b 0%, #3730a3 100%)",
          border: "2px solid rgba(165, 180, 252, 0.4)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          boxShadow: "0 10px 30px rgba(0,0,0,0.6), inset 0 2px 10px rgba(255,255,255,0.2)",
          overflow: "hidden",
        }}
        type="button"
      >
        <Image alt="" height={42} src="/images/sfl.png" style={{ objectFit: "contain" }} width={42} />
      </button>
    </div>
  );
}
