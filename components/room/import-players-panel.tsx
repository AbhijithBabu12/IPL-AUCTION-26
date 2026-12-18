"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { toErrorMessage } from "@/lib/utils";

/** Room admin: import all combined IPL 2027 players (unsold + 9 teams at base price) without creating teams. */
export function ImportPlayersPanel({
  disabled,
  roomCode,
}: {
  disabled: boolean;
  roomCode: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<"default" | "excel" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function importCombinedDefault() {
    if (pending || disabled) return;
    setPending("default");
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/import-players`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "default" }),
      });
      const payload = (await res.json()) as { imported?: number; error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Failed to import players.");
      setMessage(`Loaded ${payload.imported ?? 249} IPL 2027 players (unsold + 9 teams at base price). Existing teams stayed intact.`);
      router.refresh();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  async function importFromExcel() {
    if (!file || pending || disabled) return;
    setPending("excel");
    setMessage(null);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/rooms/${roomCode}/import-players`, {
        method: "POST",
        body: form,
      });
      const payload = (await res.json()) as { imported?: number; error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Excel player import failed.");
      setMessage(`Loaded ${payload.imported} players from Excel at base price without importing teams.`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="form-grid" style={{ gap: "0.85rem" }}>
      <p className="subtle" style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.55 }}>
        Load all <strong>249 IPL 2027 players</strong> (232 unsold players + 17 players from the 9 retained teams at
        their base prices) into the auction pool without creating or overwriting teams.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem", alignItems: "center" }}>
        <button
          className="button"
          disabled={disabled || pending !== null}
          onClick={() => void importCombinedDefault()}
          type="button"
        >
          {pending === "default" ? "Importing 249 players…" : "Import 249 IPL 2027 players"}
        </button>
      </div>

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: "0.75rem", display: "grid", gap: "0.6rem" }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="players-only-upload">Or upload an Excel workbook (.xlsx) to import only players</label>
          <input
            accept=".xlsx"
            className="input"
            disabled={disabled || pending !== null}
            id="players-only-upload"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setMessage(null);
              setError(null);
            }}
            ref={inputRef}
            type="file"
          />
        </div>
        <button
          className="button ghost"
          disabled={disabled || !file || pending !== null}
          onClick={() => void importFromExcel()}
          type="button"
        >
          {pending === "excel" ? "Importing from Excel…" : "Import players from Excel (no teams)"}
        </button>
      </div>

      {disabled ? (
        <div className="notice warning">
          Finish or reset the live auction before importing a new player list.
        </div>
      ) : null}
      {message ? <div className="notice success">{message}</div> : null}
      {error ? <div className="notice warning">{error}</div> : null}
    </div>
  );
}
