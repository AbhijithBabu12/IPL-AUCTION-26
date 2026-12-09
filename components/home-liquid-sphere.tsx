"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/theme/theme-provider";

const NUM_POINTS = 64;
const SPRING_K = 0.026;
const DAMPING = 0.036;
const SPREAD = 0.24;

interface Ripple {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

/**
 * Interactive Wabi-Sabi water orb driven by a 1D spring-wave surface + ripple physics.
 * Reacts smoothly to mouse hover, pointer drag, and touch gestures.
 */
export function HomeLiquidSphere() {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightsRef = useRef<Float32Array>(new Float32Array(NUM_POINTS));
  const velocitiesRef = useRef<Float32Array>(new Float32Array(NUM_POINTS));
  const ripplesRef = useRef<Ripple[]>([]);
  const lastPointerRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const tiltRef = useRef<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const [active, setActive] = useState(false);

  const injectSplash = (normX: number, normY: number, impulse: number, addRipple = true) => {
    const idx = Math.max(1, Math.min(NUM_POINTS - 2, Math.round(normX * (NUM_POINTS - 1))));
    const clamped = Math.max(-22, Math.min(22, impulse));
    const velocities = velocitiesRef.current;
    velocities[idx] += clamped;
    if (idx > 1) velocities[idx - 1] += clamped * 0.55;
    if (idx < NUM_POINTS - 2) velocities[idx + 1] += clamped * 0.55;

    if (addRipple && ripplesRef.current.length < 10) {
      ripplesRef.current.push({
        x: normX,
        y: normY,
        r: 4,
        alpha: 0.72,
      });
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 280;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isLight = theme === "light";

    // Subtle opening wave so the orb looks alive on first view
    if (!reducedMotion) {
      injectSplash(0.5, 0.55, 6.5, false);
    }

    let rafId = 0;
    let phase = 0;

    const step = () => {
      const heights = heightsRef.current;
      const velocities = velocitiesRef.current;

      if (!reducedMotion) {
        phase += 0.032;
        // Gentle organic ambient sway
        heights[1] += Math.sin(phase) * 0.08;
        heights[NUM_POINTS - 2] += Math.cos(phase * 0.85) * 0.08;

        for (let i = 0; i < NUM_POINTS; i++) {
          const force = -SPRING_K * heights[i] - DAMPING * velocities[i];
          velocities[i] += force;
          heights[i] += velocities[i];
        }

        // Propagate neighboring height deltas across liquid columns
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < NUM_POINTS; i++) {
            if (i > 0) {
              const delta = SPREAD * (heights[i] - heights[i - 1]);
              velocities[i - 1] += delta;
            }
            if (i < NUM_POINTS - 1) {
              const delta = SPREAD * (heights[i] - heights[i + 1]);
              velocities[i + 1] += delta;
            }
          }
        }
      }

      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const radius = size / 2 - 4;
      const waterLevel = size * 0.52;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Inner orb vessel backdrop
      const orbBg = ctx.createRadialGradient(cx * 0.72, cy * 0.6, 12, cx, cy, radius);
      if (isLight) {
        orbBg.addColorStop(0, "rgba(255, 252, 245, 0.96)");
        orbBg.addColorStop(0.65, "rgba(235, 224, 206, 0.92)");
        orbBg.addColorStop(1, "rgba(209, 192, 167, 0.95)");
      } else {
        orbBg.addColorStop(0, "rgba(42, 33, 25, 0.96)");
        orbBg.addColorStop(0.68, "rgba(24, 19, 15, 0.96)");
        orbBg.addColorStop(1, "rgba(13, 10, 8, 0.98)");
      }
      ctx.fillStyle = orbBg;
      ctx.fillRect(0, 0, size, size);

      // Back wave (antique gold / warm clay shimmer)
      ctx.beginPath();
      ctx.moveTo(0, size);
      for (let i = 0; i < NUM_POINTS; i++) {
        const x = (i / (NUM_POINTS - 1)) * size;
        const mirrorIdx = NUM_POINTS - 1 - i;
        const y = waterLevel + 5 + heights[mirrorIdx] * 0.55 + Math.cos(phase + i * 0.16) * 2.2;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(size, size);
      ctx.closePath();
      const backGrad = ctx.createLinearGradient(0, waterLevel - 16, 0, size);
      backGrad.addColorStop(0, isLight ? "rgba(199, 166, 99, 0.52)" : "rgba(223, 193, 128, 0.42)");
      backGrad.addColorStop(1, isLight ? "rgba(140, 104, 76, 0.75)" : "rgba(105, 68, 42, 0.85)");
      ctx.fillStyle = backGrad;
      ctx.fill();

      // Front primary wave (vermilion persimmon orange liquid)
      ctx.beginPath();
      ctx.moveTo(0, size);
      for (let i = 0; i < NUM_POINTS; i++) {
        const x = (i / (NUM_POINTS - 1)) * size;
        const y = waterLevel + heights[i] + Math.sin(phase * 1.15 + i * 0.14) * 1.8;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(size, size);
      ctx.closePath();
      const frontGrad = ctx.createLinearGradient(0, waterLevel - 18, 0, size);
      frontGrad.addColorStop(0, isLight ? "rgba(223, 99, 51, 0.88)" : "rgba(227, 123, 79, 0.9)");
      frontGrad.addColorStop(0.45, isLight ? "rgba(196, 74, 28, 0.92)" : "rgba(207, 94, 50, 0.92)");
      frontGrad.addColorStop(1, isLight ? "rgba(92, 42, 22, 0.96)" : "rgba(88, 34, 15, 0.98)");
      ctx.fillStyle = frontGrad;
      ctx.fill();

      // Luminous crest line along liquid meniscus
      ctx.beginPath();
      for (let i = 0; i < NUM_POINTS; i++) {
        const x = (i / (NUM_POINTS - 1)) * size;
        const y = waterLevel + heights[i] + Math.sin(phase * 1.15 + i * 0.14) * 1.8;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isLight ? "rgba(255, 248, 235, 0.85)" : "rgba(243, 237, 226, 0.72)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Touch / click ripple rings inside the liquid sphere
      const nextRipples: Ripple[] = [];
      for (const rp of ripplesRef.current) {
        ctx.beginPath();
        ctx.ellipse(rp.x * size, rp.y * size, rp.r * 1.4, rp.r * 0.55, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isLight
          ? `rgba(255, 248, 235, ${rp.alpha})`
          : `rgba(243, 237, 226, ${rp.alpha * 0.85})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        rp.r += 2.2;
        rp.alpha *= 0.93;
        if (rp.alpha > 0.04 && rp.r < radius) {
          nextRipples.push(rp);
        }
      }
      ripplesRef.current = nextRipples;

      // Specular glass crescent + inner rim shadow
      ctx.beginPath();
      ctx.ellipse(cx * 0.68, cy * 0.46, radius * 0.42, radius * 0.16, -0.48, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? "rgba(255, 255, 255, 0.48)" : "rgba(243, 237, 226, 0.11)";
      ctx.fill();

      ctx.restore();

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [theme]);

  const handlePointerInteraction = (
    clientX: number,
    clientY: number,
    currentTarget: HTMLElement,
    isTap: boolean,
  ) => {
    const rect = currentTarget.getBoundingClientRect();
    const normX = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    const normY = Math.max(0.15, Math.min(0.9, (clientY - rect.top) / rect.height));
    const now = performance.now();

    tiltRef.current = {
      rx: (0.5 - normY) * 10,
      ry: (normX - 0.5) * 10,
    };

    if (isTap) {
      injectSplash(normX, normY, 15, true);
      lastPointerRef.current = { x: normX, y: normY, time: now };
      return;
    }

    const prev = lastPointerRef.current;
    if (prev) {
      const dt = Math.max(8, now - prev.time);
      const speed = Math.hypot(normX - prev.x, normY - prev.y) / dt;
      const impulse = Math.max(2.5, Math.min(14, speed * 950));
      const dir = normY >= prev.y ? 1 : -1;
      injectSplash(normX, normY, dir * impulse, speed > 0.004);
    } else {
      injectSplash(normX, normY, 6, true);
    }
    lastPointerRef.current = { x: normX, y: normY, time: now };
  };

  return (
    <div className="wabi-orb-stage">
      <div
        aria-label="Interactive liquid sphere — hover or touch to move the water"
        className={`wabi-orb-shell${active ? " is-active" : ""}`}
        onPointerDown={(e) => {
          setActive(true);
          handlePointerInteraction(e.clientX, e.clientY, e.currentTarget, true);
        }}
        onPointerEnter={(e) => {
          setActive(true);
          handlePointerInteraction(e.clientX, e.clientY, e.currentTarget, true);
        }}
        onPointerLeave={() => {
          setActive(false);
          lastPointerRef.current = null;
        }}
        onPointerMove={(e) => {
          handlePointerInteraction(e.clientX, e.clientY, e.currentTarget, false);
        }}
        role="img"
      >
        <div className="wabi-orb-halo" />
        <canvas ref={canvasRef} className="wabi-orb-canvas" />
        <div aria-hidden="true" className="wabi-orb-ring" />
        <div aria-hidden="true" className="wabi-orb-crest">
          <span>SFL</span>
        </div>
      </div>
      <span className="wabi-orb-caption">Hover or touch to stir the water</span>
    </div>
  );
}
