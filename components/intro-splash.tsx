"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

const FRAME_AT_MS = 1250;
const EXPAND_AT_MS = 2550;
const SETTLE_AT_MS = 3900;
const DONE_AT_MS = 4450;

export const INTRO_REVEAL_EVENT = "sfl:intro-reveal";

export default function IntroSplash() {
  const [phase, setPhase] = useState<number>(0);

  const dismiss = useCallback(() => {
    window.dispatchEvent(new Event(INTRO_REVEAL_EVENT));
    setPhase(5);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.dispatchEvent(new Event(INTRO_REVEAL_EVENT));
      setPhase(5);
      return;
    }

    const rafId = window.requestAnimationFrame(() => setPhase(1));
    const frameTimer = window.setTimeout(() => setPhase(2), FRAME_AT_MS);
    const expandTimer = window.setTimeout(() => {
      setPhase(3);
      window.dispatchEvent(new Event(INTRO_REVEAL_EVENT));
    }, EXPAND_AT_MS);
    const settleTimer = window.setTimeout(() => setPhase(4), SETTLE_AT_MS);
    const doneTimer = window.setTimeout(() => setPhase(5), DONE_AT_MS);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(frameTimer);
      window.clearTimeout(expandTimer);
      window.clearTimeout(settleTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase >= 5) {
    return null;
  }

  return (
    <div
      className="sfl-reveal"
      data-phase={phase}
      aria-hidden="true"
      onClick={dismiss}
    >
      <div className="sfl-reveal-frame">
        <div className="sfl-reveal-logo">
          <div className="sfl-reveal-aura" />
          <div className="sfl-reveal-ring" />
          <div className="sfl-reveal-emblem">
            <Image
              src="/images/sfl.png"
              alt="SFL"
              width={64}
              height={64}
              priority
              className="sfl-reveal-img"
            />
          </div>
          <span className="sfl-reveal-mark">SFL</span>
        </div>
      </div>
    </div>
  );
}
