"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { toErrorMessage } from "@/lib/utils";

export function LoadDefaultPlayersPanel({
  roomCode,
  existingPlayerCount,
  poolCount,
}: {
  roomCode: string;
  existingPlayerCount: number;
  poolCount: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasPlayers = existingPlayerCount > 0;

  async function handleImportDefaultPool() {
    if (pending || hasPlayers) return;
    setPending(true);
    setMessage(null);
    setError(null);

    try {
      const res = await fetch(`/api/rooms/${roomCode}/players/default`, {
        method: "POST",
      });
      const payload = (await res.json()) as {
        imported?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to load the player pool.");
      }

      const count = payload.imported ?? poolCount;
      setMessage(`Imported ${count} players into this room.`);
      router.refresh();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel" style={{ marginTop: "1rem" }}>
      <div className="eyebrow">Built-in player pool</div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "1rem",
          flexWrap: "wrap",
          marginTop: "0.3rem",
        }}
      >
        <div style={{ flex: 1, minWidth: "240px" }}>
          <h2 style={{ margin: "0 0 0.35rem" }}>Import {poolCount} players</h2>
          <p className="subtle" style={{ margin: 0, fontSize: "0.86rem" }}>
            Load all {poolCount} pre-indexed players (base prices, photos, and IPL/SMAT/T20I stats) without adding any teams — members create their own teams.
          </p>
        </div>

        <button
          className="button secondary"
          disabled={pending || hasPlayers}
          onClick={() => void handleImportDefaultPool()}
          type="button"
        >
          {pending
            ? `Importing ${poolCount} players…`
            : hasPlayers
              ? `${existingPlayerCount} players loaded`
              : `Import ${poolCount} players`}
        </button>
      </div>

      {hasPlayers && !message ? (
        <div className="notice" style={{ marginTop: "0.75rem" }}>
          This room already has {existingPlayerCount} player{existingPlayerCount === 1 ? "" : "s"}.
        </div>
      ) : null}
      {message ? (
        <div className="notice success" style={{ marginTop: "0.75rem" }}>
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="notice warning" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      ) : null}
    </section>
  );
}
