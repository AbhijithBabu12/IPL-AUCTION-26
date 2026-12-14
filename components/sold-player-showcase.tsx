"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

import { PlayerPhoto, PlayerTeamAndId } from "@/components/room/player-line";
import type { PlayerCard } from "@/lib/domain/types";
import { formatCurrencyShort } from "@/lib/utils";

export type SoldShowcaseItem = {
  id: string;
  playerName: string;
  teamCode: string;
  teamName?: string | null;
  amount: number;
  role: string;
  card: PlayerCard | undefined;
};

function SoldPlayerShowcaseView({
  items,
  title,
  variant,
  showDetail = true,
}: {
  items: SoldShowcaseItem[];
  title?: string;
  variant: "ticker" | "cards";
  showDetail?: boolean;
}) {
  const orderedItems = useMemo(
    () => [...items].sort((left, right) => right.amount - left.amount || left.playerName.localeCompare(right.playerName)),
    [items],
  );
  const [selectedId, setSelectedId] = useState<string | null>(orderedItems[0]?.id ?? null);
  const [isPaused, setIsPaused] = useState(false);
  const resumeTimerRef = useRef<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const selectedItem =
    orderedItems.find((item) => item.id === selectedId) ?? orderedItems[0] ?? null;
  const loopItems = useMemo(() => {
    const minItemCount = variant === "ticker" ? 10 : 8;
    const repeated = [...orderedItems];

    while (repeated.length < minItemCount && orderedItems.length > 0) {
      repeated.push(...orderedItems);
    }

    return repeated;
  }, [orderedItems, variant]);
  const renderedItems = useMemo(() => [...loopItems, ...loopItems], [loopItems]);

  // Constant pixel speed: derive the CSS animation duration from the width.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || orderedItems.length === 0) return;
    const pixelsPerSecond = variant === "ticker" ? 30 : 24;
    track.style.animationDuration = `${track.scrollWidth / 2 / pixelsPerSecond}s`;
  }, [orderedItems.length, renderedItems.length, variant]);

  useEffect(
    () => () => {
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    },
    [],
  );

  function pauseAutoScroll() {
    setIsPaused(true);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setIsPaused(false);
    }, 2200);
  }

  if (orderedItems.length === 0) {
    return null;
  }

  return (
    <div className={`sold-showcase sold-showcase-${variant}`}>
      {title ? (
        <div className="sold-showcase-head">
          <h3 style={{ margin: 0 }}>{title}</h3>
          <span className="subtle" style={{ fontSize: "0.8rem" }}>
            Highest sold prices first. Click any item for details.
          </span>
        </div>
      ) : null}

      <div className="sold-showcase-slider">
        <div
          className={`sold-showcase-marquee${isPaused ? " paused" : ""}`}
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onPointerDown={pauseAutoScroll}
          onTouchStart={pauseAutoScroll}
        >
          <div className="sold-showcase-track" ref={trackRef}>
            {renderedItems.map((item, index) => (
              <button
                className={`sold-showcase-item${selectedItem?.id === item.id ? " active" : ""}`}
                key={`${item.id}-${index}`}
                onClick={() => {
                  pauseAutoScroll();
                  setSelectedId(item.id);
                }}
                type="button"
              >
                <span className="sold-showcase-badge">SOLD</span>
                <PlayerPhoto card={item.card} name={item.playerName} size={variant === "ticker" ? 22 : 44} />
                <strong>{item.playerName}</strong>
                <span className="subtle">{item.teamCode}</span>
                <span className="sold-showcase-price">{formatCurrencyShort(item.amount)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {showDetail && selectedItem ? (
        <div className="sold-showcase-detail">
          <div>
            <div className="sold-showcase-detail-title">{selectedItem.playerName}</div>
            <div className="subtle" style={{ fontSize: "0.82rem" }}>
              {selectedItem.teamName ?? selectedItem.teamCode} • <PlayerTeamAndId card={selectedItem.card} role={selectedItem.role} />
            </div>
          </div>
          <div className="sold-showcase-detail-price">
            {formatCurrencyShort(selectedItem.amount)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// memo: the auction screen re-renders on every timer tick.
export const SoldPlayerShowcase = memo(SoldPlayerShowcaseView);
