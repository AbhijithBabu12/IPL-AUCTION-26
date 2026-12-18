"use client";

import { useRef, useState } from "react";

import { toErrorMessage } from "@/lib/utils";

/** Offline auction upload: the room's own player list with Sold To and Sold Price filled in. */
export function ImportResultsForm({ roomCode }: { roomCode: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload() {
    if (!file) return;
    setPending(true);
    setResult(null);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/rooms/${roomCode}/import-results`, { method: "POST", body: form });
      const payload = (await res.json()) as { teams?: number; soldPlayers?: number; unsoldPlayers?: number; error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Upload failed.");
      setResult(`Saved ${payload.teams} teams and ${payload.soldPlayers} sold players. ${payload.unsoldPlayers} players stay in the auction.`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="form-grid">
      <ol className="subtle" style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.35rem" }}>
        <li>
          <strong>Exported room list:</strong>{" "}
          <a href={`/api/rooms/${roomCode}/auction-sheet`}>Download the player list</a>, fill in{" "}
          <span className="mono">Sold To</span> and <span className="mono">Sold Price (Rs.L)</span> (plus optional{" "}
          <span className="mono">Teams</span> short codes), and upload it.
        </li>
        <li>
          <strong>Premade retention / unsold Excel:</strong> Upload a multi-sheet <span className="mono">.xlsx</span> with
          one sheet per team (<span className="mono">Player</span>, <span className="mono">Price</span> /{" "}
          <span className="mono">Price (Rs.L)</span>) and an <span className="mono">Unsold Players</span> sheet.
        </li>
        <li>It sets every team&apos;s squad and remaining purse while keeping unsold players ready for auction.</li>
      </ol>

      <div className="field">
        <label htmlFor="results-upload">Filled player list (.xlsx)</label>
        <input
          accept=".xlsx"
          className="input"
          disabled={pending}
          id="results-upload"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(null); }}
          ref={inputRef}
          type="file"
        />
      </div>

      {result && <div className="notice success">{result}</div>}
      {error && <div className="notice warning">{error}</div>}

      <button className="button secondary" disabled={!file || pending} onClick={() => void handleUpload()} type="button">
        {pending ? "Uploading…" : "Upload offline auction"}
      </button>
    </div>
  );
}
