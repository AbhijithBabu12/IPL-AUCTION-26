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
const VIDEO_PLAYBACK_RATE = 2.15;
const VIDEO_CROSSOVER_TIME_S = 3.2;
const EXIT_FADE_MS = 420;
const FALLBACK_SWAP_MS = 1850;
const HARD_FINISH_MS = 5800;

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

function ThemeTransitionVideoOverlay({
  targetTheme,
  onSwapTheme,
  onComplete,
}: {
  targetTheme: ThemeMode;
  onSwapTheme: () => void;
  onComplete: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const swappedRef = useRef(false);
  const exitingRef = useRef(false);
  const exitTimersRef = useRef<number[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const src =
    targetTheme === "light"
      ? "/videos/dark_to_light.mp4"
      : "/videos/light_to_dark.mp4";

  const triggerSwap = useCallback(() => {
    if (swappedRef.current) return;
    swappedRef.current = true;
    onSwapTheme();
  }, [onSwapTheme]);

  const beginExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    triggerSwap();
    setIsExiting(true);
    const id = window.setTimeout(onComplete, EXIT_FADE_MS);
    exitTimersRef.current.push(id);
  }, [onComplete, triggerSwap]);

  useEffect(() => {
    const fallbackSwap = window.setTimeout(triggerSwap, FALLBACK_SWAP_MS);
    const hardFinish = window.setTimeout(beginExit, HARD_FINISH_MS);

    const video = videoRef.current;
    if (video) {
      video.defaultPlaybackRate = VIDEO_PLAYBACK_RATE;
      video.playbackRate = VIDEO_PLAYBACK_RATE;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          triggerSwap();
          const catchExit = window.setTimeout(beginExit, 320);
          exitTimersRef.current.push(catchExit);
        });
      }
    }

    const trackedExitTimers = exitTimersRef.current;
    return () => {
      window.clearTimeout(fallbackSwap);
      window.clearTimeout(hardFinish);
      for (const id of trackedExitTimers) {
        window.clearTimeout(id);
      }
    };
  }, [beginExit, triggerSwap]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = VIDEO_PLAYBACK_RATE;
  };

  const handleCanPlay = () => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = VIDEO_PLAYBACK_RATE;
    }
    setIsReady(true);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!swappedRef.current && video.currentTime >= VIDEO_CROSSOVER_TIME_S) {
      triggerSwap();
    }
    if (
      !exitingRef.current &&
      Number.isFinite(video.duration) &&
      video.duration > 1 &&
      video.currentTime >= video.duration - 0.85
    ) {
      beginExit();
    }
  };

  return (
    <div
      aria-hidden="true"
      className={`wabi-video-overlay ${targetTheme === "light" ? "to-light" : "to-dark"}${isReady ? " is-ready" : ""}${isExiting ? " is-exiting" : ""}`}
    >
      <video
        ref={videoRef}
        autoPlay
        className="wabi-transition-video"
        disablePictureInPicture
        muted
        playsInline
        preload="auto"
        src={src}
        onCanPlay={handleCanPlay}
        onEnded={beginExit}
        onError={beginExit}
        onLoadedMetadata={handleLoadedMetadata}
        onPlaying={() => setIsReady(true)}
        onTimeUpdate={handleTimeUpdate}
      />
      <div className="wabi-video-vignette" />
    </div>
  );
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [transitionTarget, setTransitionTarget] = useState<ThemeMode | null>(null);

  const commitTheme = useCallback((next: ThemeMode) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      const initial: ThemeMode = saved === "light" ? "light" : "dark";
      setTheme(initial);
      document.documentElement.dataset.theme = initial;
    } catch {
      document.documentElement.dataset.theme = "dark";
    }
  }, []);

  const toggleTheme = useCallback(() => {
    if (transitionTarget) return;
    const next: ThemeMode = theme === "dark" ? "light" : "dark";

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      commitTheme(next);
      return;
    }

    setTransitionTarget(next);
  }, [commitTheme, theme, transitionTarget]);

  const handleSwapTheme = useCallback(() => {
    if (!transitionTarget) return;
    commitTheme(transitionTarget);
  }, [commitTheme, transitionTarget]);

  const handleComplete = useCallback(() => {
    setTransitionTarget(null);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isTransitioning: transitionTarget !== null,
        toggleTheme,
      }}
    >
      {children}
      {transitionTarget ? (
        <ThemeTransitionVideoOverlay
          key={transitionTarget}
          targetTheme={transitionTarget}
          onComplete={handleComplete}
          onSwapTheme={handleSwapTheme}
        />
      ) : null}
    </ThemeContext.Provider>
  );
}
