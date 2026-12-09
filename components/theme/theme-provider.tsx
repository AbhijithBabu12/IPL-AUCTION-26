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
const SWITCH_AT_MS = 560;
const FINISH_AT_MS = 1220;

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

      {/* Long serpentine Chinese dragon flying from top-right to bottom-left */}
      <div className="wabi-dragon-flight">
        <svg
          className="wabi-dragon-svg"
          fill="none"
          viewBox="0 0 920 300"
        >
          <defs>
            <linearGradient id="dragon-body-grad" x1="60" x2="880" y1="120" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e87a46" />
              <stop offset="45%" stopColor="#cf5e32" />
              <stop offset="85%" stopColor="#a8431e" />
              <stop offset="100%" stopColor="#dfc180" />
            </linearGradient>
            <linearGradient id="dragon-belly-grad" x1="80" x2="860" y1="150" y2="170" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f3e6cc" />
              <stop offset="60%" stopColor="#dfc180" />
              <stop offset="100%" stopColor="#c7a663" />
            </linearGradient>
          </defs>

          {/* Tail flame & trailing wisps (top-right side, trailing behind) */}
          <path
            d="M842 128 C876 106 900 112 914 96 M848 138 C884 134 904 146 916 140 M840 144 C870 156 892 172 904 166"
            stroke="#dfc180"
            strokeLinecap="round"
            strokeWidth="4"
          />

          {/* Flowing dorsal flame/spines along serpentine coils */}
          <path
            d="M200 112 L212 90 L226 108 L244 82 L262 102 L284 78 L306 100 L332 82 L356 108 L382 96 L406 124 L434 114 L458 142 L486 130 L512 152 L540 134 L568 150 L596 124 L624 138 L652 106 L680 120 L708 92 L734 110 L762 92 L788 112 L814 104 L838 124"
            stroke="#dfc180"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.5"
          />

          {/* Long undulating Chinese dragon body */}
          <path
            d="M170 142 C215 92 285 88 338 134 C390 180 452 186 508 136 C566 86 626 88 678 136 C726 178 784 166 846 132"
            stroke="url(#dragon-body-grad)"
            strokeLinecap="round"
            strokeWidth="30"
          />

          {/* Cream/gold underbelly stripe */}
          <path
            d="M174 152 C218 106 282 104 334 146 C388 190 454 194 510 148 C568 98 624 102 676 148 C726 188 784 174 844 138"
            stroke="url(#dragon-belly-grad)"
            strokeLinecap="round"
            strokeWidth="10"
          />

          {/* Scale rib ticks along body */}
          <path
            d="M232 108 L224 126 M268 104 L260 124 M304 118 L296 136 M366 156 L372 138 M404 170 L408 150 M444 170 L446 150 M542 112 L536 132 M580 100 L574 120 M620 106 L614 124 M704 156 L708 138 M744 164 L746 144 M788 154 L788 136"
            stroke="#181411"
            strokeLinecap="round"
            strokeOpacity="0.4"
            strokeWidth="2.5"
          />

          {/* Four tucked dragon legs & claws */}
          <path
            d="M294 142 C286 172 268 186 248 188 M248 188 L236 196 M248 188 L242 200 M248 188 L256 198"
            stroke="#c7a663"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="5"
          />
          <path
            d="M454 174 C446 204 428 216 408 218 M408 218 L396 226 M408 218 L402 230 M408 218 L416 228"
            stroke="#c7a663"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="5"
          />
          <path
            d="M640 132 C634 162 618 176 598 178 M598 178 L586 186 M598 178 L592 190 M598 178 L606 188"
            stroke="#c7a663"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.5"
          />

          {/* Crimson flowing mane behind head */}
          <path
            d="M174 118 C196 86 218 82 234 90 M182 134 C208 112 228 110 244 122 M176 154 C202 152 222 156 236 170"
            stroke="#cf5e32"
            strokeLinecap="round"
            strokeWidth="6"
          />

          {/* Antler-like golden horns */}
          <path
            d="M144 114 C166 84 190 70 214 66 M174 88 C184 72 194 64 204 60"
            stroke="#dfc180"
            strokeLinecap="round"
            strokeWidth="5"
          />
          <path
            d="M136 112 C154 90 170 78 192 78"
            stroke="#c7a663"
            strokeLinecap="round"
            strokeWidth="4"
          />

          {/* Dragon head facing bottom-left */}
          <path
            d="M180 126 C168 108 136 108 112 124 L76 134 C66 138 68 150 82 152 L114 152 L90 166 C82 170 88 178 102 176 L142 168 C164 166 184 150 180 126 Z"
            fill="#cf5e32"
            stroke="#181411"
            strokeOpacity="0.45"
            strokeWidth="2.5"
          />

          {/* Glowing gold eye & brow */}
          <path
            d="M124 124 C132 118 144 118 152 124"
            stroke="#dfc180"
            strokeLinecap="round"
            strokeWidth="3"
          />
          <circle cx="132" cy="132" r="5" fill="#f6efe2" />
          <circle cx="131" cy="132" r="2.2" fill="#181411" />

          {/* Teeth & glowing pearl near snout */}
          <path
            d="M84 152 L88 160 M96 152 L100 160 M108 152 L112 159"
            stroke="#f6efe2"
            strokeLinecap="round"
            strokeWidth="2.2"
          />
          <circle cx="38" cy="148" r="11" fill="#dfc180" fillOpacity="0.9" />
          <circle cx="38" cy="148" r="18" stroke="#dfc180" strokeOpacity="0.4" strokeWidth="2" />

          {/* Long flowing dragon whiskers */}
          <path
            d="M80 138 C50 122 24 128 6 112 M84 148 C52 152 28 168 10 162"
            stroke="#dfc180"
            strokeLinecap="round"
            strokeWidth="2.8"
          />
        </svg>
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
