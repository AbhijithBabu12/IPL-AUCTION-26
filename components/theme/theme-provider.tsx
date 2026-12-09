"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ThemeMode = "dark" | "light";

const THEME_STORAGE_KEY = "sfl-theme";
const SWITCH_AT_MS = 740;
const FINISH_AT_MS = 1600;
const DRAGON_SEGMENTS = ["seg-1", "seg-2", "seg-3", "seg-4", "seg-5"] as const;

interface ThemeContextValue {
  theme: ThemeMode;
  isTransitioning: boolean;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  isTransitioning: false,
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

function DragonCloudOverlay({ targetTheme }: { targetTheme: ThemeMode }) {
  const toLight = targetTheme === "light";

  return (
    <div
      aria-hidden="true"
      className={`wabi-dragon-overlay ${toLight ? "to-light" : "to-dark"}`}
    >
      {/* Rolling mist & cloud banks sweeping top-right -> bottom-left */}
      <div className="wabi-cloud-veil" />
      <svg
        className="wabi-cloud-bank wabi-cloud-bank-1"
        fill="none"
        preserveAspectRatio="none"
        viewBox="0 0 1200 700"
      >
        <path
          d="M1260 -60 C1120 40 1010 110 880 120 C760 130 680 210 560 270 C440 330 330 350 210 440 C90 530 -40 610 -120 740 L1260 740 Z"
          fill="currentColor"
          fillOpacity="0.46"
        />
        <circle cx="960" cy="140" r="190" fill="currentColor" fillOpacity="0.34" />
        <circle cx="720" cy="260" r="220" fill="currentColor" fillOpacity="0.38" />
        <circle cx="460" cy="390" r="240" fill="currentColor" fillOpacity="0.4" />
        <circle cx="200" cy="540" r="210" fill="currentColor" fillOpacity="0.36" />
      </svg>
      <svg
        className="wabi-cloud-bank wabi-cloud-bank-2"
        fill="none"
        preserveAspectRatio="none"
        viewBox="0 0 1200 700"
      >
        <circle cx="1050" cy="90" r="160" fill="currentColor" fillOpacity="0.42" />
        <circle cx="840" cy="200" r="175" fill="currentColor" fillOpacity="0.44" />
        <circle cx="590" cy="330" r="195" fill="currentColor" fillOpacity="0.46" />
        <circle cx="330" cy="460" r="185" fill="currentColor" fillOpacity="0.44" />
        <circle cx="90" cy="600" r="175" fill="currentColor" fillOpacity="0.4" />
      </svg>

      {/* Long golden Chinese dragon undulating head-to-tail as it flies top-right -> bottom-left */}
      <div className="wabi-dragon-flight">
        <div className="wabi-dragon-rig">
          {DRAGON_SEGMENTS.map((seg) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={seg}
              alt=""
              className={`wabi-dragon-seg ${seg}`}
              decoding="async"
              src="/images/wabi-dragon.webp"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [transitionTarget, setTransitionTarget] = useState<ThemeMode | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      const initial: ThemeMode = saved === "light" ? "light" : "dark";
      setTheme(initial);
      document.documentElement.dataset.theme = initial;
    } catch {
      document.documentElement.dataset.theme = "dark";
    }
    const preload = new window.Image();
    preload.src = "/images/wabi-dragon.webp";
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    if (transitionTarget) return;
    const next: ThemeMode = theme === "dark" ? "light" : "dark";

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setTheme(next);
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
      return;
    }

    setTransitionTarget(next);
    const swapTimer = window.setTimeout(() => {
      setTheme(next);
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }, SWITCH_AT_MS);

    const endTimer = window.setTimeout(() => {
      setTransitionTarget(null);
    }, FINISH_AT_MS);

    timersRef.current = [swapTimer, endTimer];
  }, [theme, transitionTarget]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isTransitioning: transitionTarget !== null,
        toggleTheme,
      }}
    >
      {children}
      {transitionTarget ? <DragonCloudOverlay targetTheme={transitionTarget} /> : null}
    </ThemeContext.Provider>
  );
}
