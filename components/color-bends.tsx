"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

type ColorBendsProps = {
  colors: string[];
  rotation: number;
  speed: number;
  scale: number;
  frequency: number;
  warpStrength: number;
  mouseInfluence: number;
  noise: number;
  parallax: number;
  iterations: number;
  intensity: number;
  bandWidth: number;
  transparent?: boolean;
};

const vertexShader = `
attribute vec2 position;
varying vec2 vUv;
void main() { vUv = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }
`;

const fragmentShader = `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize;
uniform vec2 uPointer;
uniform vec3 uColors[3];
uniform float uTime;
uniform float uRotation;
uniform float uSpeed;
uniform float uScale;
uniform float uFrequency;
uniform float uWarp;
uniform float uMouse;
uniform float uNoise;
uniform float uParallax;
uniform float uIntensity;
uniform float uBand;
uniform float uTransparent;
uniform float uIterations;
void main() {
  float t = uTime * uSpeed;
  vec2 p = vUv * 2.0 - 1.0;
  p += uPointer * uParallax * 0.1;
  float c = cos(uRotation), s = sin(uRotation);
  vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vec2 q = vec2(rp.x * (uSize.x / uSize.y), rp.y) / max(uScale, 0.0001);
  q /= 0.5 + 0.2 * dot(q, q);
  q += 0.2 * cos(t) - 7.56;
  q += (uPointer - rp) * uMouse * 0.2;
  for (int j=0; j<4; j++) {
    if (float(j) >= uIterations - 1.0) break;
    vec2 r = sin(1.5 * (q.yx * uFrequency) + 2.0 * cos(q * uFrequency));
    q += (r - q) * 0.15;
  }
  vec3 col = vec3(0.0);
  float cover = 0.0;
  for (int i=0; i<3; i++) {
    vec2 v = q - float(i) * 0.01;
    vec2 r = sin(1.5 * (v.yx * uFrequency) + 2.0 * cos(v * uFrequency));
    float m = length(mix(r, v + (r-v) * uWarp, clamp(uWarp, 0.0, 1.0)) + sin(5.0*r.y*uFrequency - 3.0*t + float(i))/4.0);
    float w = 1.0 - exp(-uBand / exp(uBand * m));
    col += uColors[i] * w;
    cover = max(cover, w);
  }
  col = clamp(col * uIntensity, 0.0, 1.0);
  float n = fract(sin(dot(gl_FragCoord.xy + vec2(uTime), vec2(12.9898,78.233))) * 43758.5453);
  col = clamp(col + (n - 0.5) * uNoise, 0.0, 1.0);
  float alpha = mix(1.0, cover, uTransparent);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create color bends shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message || "Unable to compile color bends shader");
  }
  return shader;
}

export default function ColorBends({
  colors,
  rotation,
  speed,
  scale,
  frequency,
  warpStrength,
  mouseInfluence,
  noise,
  parallax,
  iterations,
  intensity,
  bandWidth,
  transparent = true,
}: ColorBendsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The bidding page has its own busy screen: no background there.
  const hidden = usePathname()?.startsWith("/auction/") ?? false;
  // The layout passes a new `colors` array on every server refresh. Keying the
  // effect on the values (not the array identity) stops a refresh from
  // throwing away the WebGL context and restarting the animation.
  const settings = JSON.stringify([colors, rotation, speed, scale, frequency, warpStrength, mouseInfluence, noise, parallax, iterations, intensity, bandWidth, transparent]);

  useEffect(() => {
    if (hidden) return;
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!canvas || !gl) return;

    try {
      const program = gl.createProgram();
      if (!program) return;
      const vs = compile(gl, gl.VERTEX_SHADER, vertexShader);
      const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentShader);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Unable to link shader");
      gl.useProgram(program);

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, "position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      const uniform = (name: string) => gl.getUniformLocation(program, name);
      const colorValues = colors.slice(0, 3).map((hex) => {
        const value = hex.replace("#", "");
        return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
      });
      while (colorValues.length < 3) colorValues.push([0, 0, 0]);
      gl.uniform3fv(uniform("uColors[0]"), new Float32Array(colorValues.flat()));
      gl.uniform1f(uniform("uRotation"), (rotation * Math.PI) / 180);
      gl.uniform1f(uniform("uSpeed"), speed);
      gl.uniform1f(uniform("uScale"), scale);
      gl.uniform1f(uniform("uFrequency"), frequency);
      gl.uniform1f(uniform("uWarp"), warpStrength);
      gl.uniform1f(uniform("uMouse"), mouseInfluence);
      gl.uniform1f(uniform("uNoise"), noise);
      gl.uniform1f(uniform("uParallax"), parallax);
      gl.uniform1f(uniform("uIterations"), iterations);
      gl.uniform1f(uniform("uIntensity"), intensity);
      gl.uniform1f(uniform("uBand"), bandWidth);
      gl.uniform1f(uniform("uTransparent"), transparent ? 1 : 0);

      const uTime = uniform("uTime");
      const uPointer = uniform("uPointer");
      // The pointer eases toward the mouse instead of jumping to it.
      const target = [0, 0];
      const pointer = [0, 0];
      let raf = 0;
      const start = performance.now();
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const resize = () => {
        // A soft gradient looks the same at 1x; 2x costs four times the pixels.
        const dpr = Math.min(window.devicePixelRatio || 1, 1);
        const w = Math.max(1, Math.floor(window.innerWidth * dpr));
        const h = Math.max(1, Math.floor(window.innerHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
        gl.uniform2f(uniform("uSize"), w, h);
      };
      const move = (event: PointerEvent) => {
        target[0] = (event.clientX / window.innerWidth) * 2 - 1;
        target[1] = 1 - (event.clientY / window.innerHeight) * 2;
      };
      const render = (now: number) => {
        pointer[0] += (target[0] - pointer[0]) * 0.08;
        pointer[1] += (target[1] - pointer[1]) * 0.08;
        gl.uniform1f(uTime, (now - start) / 1000);
        gl.uniform2f(uPointer, pointer[0], pointer[1]);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };
      const draw = (now: number) => {
        render(now);
        raf = requestAnimationFrame(draw);
      };
      // No frames while the tab is in the background.
      const visibility = () => {
        cancelAnimationFrame(raf);
        raf = 0;
        if (!document.hidden) raf = requestAnimationFrame(draw);
      };
      const onResize = () => {
        resize();
        if (still) render(start);
      };
      window.addEventListener("resize", onResize);
      resize();
      if (still) {
        render(start);
      } else {
        window.addEventListener("pointermove", move, { passive: true });
        document.addEventListener("visibilitychange", visibility);
        visibility();
      }
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("pointermove", move);
        document.removeEventListener("visibilitychange", visibility);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      };
    } catch {
      return;
    }
    // `settings` carries every prop value; see the note above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, hidden]);

  if (hidden) return null;
  return <canvas ref={canvasRef} className="color-bends-layer" aria-hidden="true" />;
}
