"use client";

import { useEffect, useRef } from "react";

type SwarmCursorProps = {
  clickEffect?: "burst";
  count?: number;
  size?: number;
  spread?: number;
  swirl?: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
};

/** Full viewport, non-interactive canvas layer for the shared site shell. */
export default function SwarmCursor({
  clickEffect = "burst",
  count = 800,
  size = 2.6,
  spread = 90,
  swirl = 0.6,
}: SwarmCursorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !ctx) return;

    const pointer = { x: -1000, y: -1000, active: false };
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: 0,
      vy: 0,
      phase: Math.random() * Math.PI * 2,
    }));
    const bursts: Array<{ x: number; y: number; age: number }> = [];
    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const move = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
    };
    const leave = () => { pointer.active = false; };
    const click = (event: MouseEvent) => {
      if (clickEffect === "burst") bursts.push({ x: event.clientX, y: event.clientY, age: 0 });
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const color = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#cf5e32";
      const now = performance.now() * 0.001;
      for (const particle of particles) {
        if (pointer.active) {
          const dx = pointer.x - particle.x;
          const dy = pointer.y - particle.y;
          const distance = Math.max(1, Math.hypot(dx, dy));
          if (distance < spread * 3.4) {
            const force = (1 - distance / (spread * 3.4)) * 0.035;
            particle.vx += (dx / distance) * force - (dy / distance) * force * swirl;
            particle.vy += (dy / distance) * force + (dx / distance) * force * swirl;
          }
        }
        particle.vx += Math.cos(now + particle.phase) * 0.003;
        particle.vy += Math.sin(now * 0.9 + particle.phase) * 0.003;
        particle.vx *= 0.985;
        particle.vy *= 0.985;
        particle.x += particle.vx;
        particle.y += particle.vy;
        if (particle.x < -5) particle.x = width + 5;
        if (particle.x > width + 5) particle.x = -5;
        if (particle.y < -5) particle.y = height + 5;
        if (particle.y > height + 5) particle.y = -5;
        const near = pointer.active ? Math.max(0, 1 - Math.hypot(pointer.x - particle.x, pointer.y - particle.y) / (spread * 3.4)) : 0;
        ctx.globalAlpha = 0.12 + near * 0.5;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * (0.35 + near * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const burst = bursts[i];
        burst.age += 2.4;
        ctx.globalAlpha = Math.max(0, 1 - burst.age / 90);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(burst.x, burst.y, burst.age, 0, Math.PI * 2);
        ctx.stroke();
        if (burst.age >= 90) bursts.splice(i, 1);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("blur", leave);
    window.addEventListener("click", click);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("blur", leave);
      window.removeEventListener("click", click);
    };
  }, [clickEffect, count, size, spread, swirl]);

  return <canvas ref={canvasRef} className="swarm-cursor-layer" aria-hidden="true" />;
}
