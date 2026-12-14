"use client";

/** Score Sync, first part: the match updates with their daily timer, and the rebuild from saved matches. */

import { useCallback, useEffect, useState } from "react";

import { AdminAction } from "@/components/admin/admin-action";
import { call, formatTime, json } from "@/lib/client/admin-api";
import { toErrorMessage } from "@/lib/utils";

interface MatchTimer {
  available: boolean;
  /** India time, "23:55"; null when the timer is off. */
  time: string | null;
}

interface StatsRun {
  status: string;
  message: string | null;
  trigger: string;
  finishedAt: string | null;
  matchesNew: number;
  lotsUpdated: number;
  unmatched: string[];
}

interface Status {
  timer: MatchTimer;
  runs: StatsRun[];
  apiConfigured: boolean;
}

/** The one job that can run by itself: a daily time, a button to run it now, and the last run. */
function MatchUpdates({
  timer,
  lastRun,
  canRun,
  busy,
  onRun,
  onSave,
}: {
  timer: MatchTimer | undefined;
  lastRun: StatsRun | undefined;
  canRun: boolean;
  busy: string | null;
  onRun: () => void;
  onSave: (time: string | null) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [auto, setAuto] = useState(true);
  const [time, setTime] = useState("00:15");

  function openEditor() {
    setAuto(true);
    if (/^\d\d:\d\d$/.test(timer?.time ?? "")) setTime(timer!.time!);
    setEditing(!editing);
  }

  return (
    <div className="match-updates">
      <div className="match-updates-head">
        <div>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Match updates</h3>
          <div className="subtle" style={{ fontSize: "0.85rem", marginTop: "0.15rem" }}>
            {!timer ? "Loading…" : timer.time ? `Auto · ${timer.time} IST, every day` : "Manual only"}
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button className="button secondary" type="button" disabled={!!busy || !canRun} onClick={onRun}>
            {busy === "fetch" ? "Updating…" : "Manually trigger"}
          </button>
          <button className="button ghost" type="button" disabled={!!busy || !timer} aria-expanded={editing} onClick={openEditor}>
            Edit schedule
          </button>
        </div>
      </div>

      {editing && !timer?.available ? (
        <div className="notice warning">
          This database has no timer yet. Run the SQL of migration 021 in Supabase, then reload this page. “Manually trigger” works without it.
        </div>
      ) : editing ? (
        <form
          className="match-updates-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave(auto ? time : null).then((saved) => { if (saved) setEditing(false); });
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
            <input type="checkbox" checked={auto} disabled={!!busy} onChange={(e) => setAuto(e.target.checked)} />
            Run automatically every day at
          </label>
          <input aria-label="Time (India)" className="input" style={{ maxWidth: "8.5rem" }} type="time" required value={time} disabled={!!busy || !auto} onChange={(e) => setTime(e.target.value)} />
          <span className="subtle">IST</span>
          <button className="button" type="submit" disabled={!!busy}>{busy === "timer" ? "Saving…" : "Save schedule"}</button>
          <button className="button ghost" type="button" disabled={!!busy} onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : null}

      <p className="subtle" style={{ margin: 0, fontSize: "0.82rem" }}>
        Gets the IPL matches that finished since the last run from Cricbuzz, and adds the points to the players in every room.
        {lastRun ? ` Last run: ${formatTime(lastRun.finishedAt)}, ${lastRun.trigger === "cron" ? "automatic" : "manual"}. ${lastRun.message ?? ""}` : " It has not run yet."}
      </p>
    </div>
  );
}

export function MatchUpdatesPanel() {
  const [data, setData] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await call<Status>("/api/admin/player-pool/settings"));
    } catch (err) {
      setError(toErrorMessage(err));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /** True when the action worked. */
  async function run(label: string, action: () => Promise<string>): Promise<boolean> {
    setBusy(label);
    setMessage(null);
    setError(null);
    try {
      setMessage(await action());
      await load();
      return true;
    } catch (err) {
      setError(toErrorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <MatchUpdates
        timer={data?.timer}
        lastRun={data?.runs[0]}
        canRun={Boolean(data?.apiConfigured)}
        busy={busy}
        onRun={() => void run("fetch", async () => {
          const r = await call<{ message: string }>("/api/admin/player-pool/sync-stats", json("POST", { mode: "fetch" }));
          return `Match updates: ${r.message}`;
        })}
        onSave={(time) => run("timer", async () => {
          await call("/api/admin/player-pool/settings", json("PATCH", { matchTimer: time }));
          return time ? `Match updates run every day at ${time} IST.` : "Match updates run only when you click “Manually trigger”.";
        })}
      />
      <AdminAction button={
        <button
          className="button ghost"
          type="button"
          disabled={!!busy}
          onClick={() => void run("recompute", async () => {
            const { result: x } = await call<{ result: { matches: number; playersMatched: number; lotsUpdated: number; roomsUpdated: number; unmatched: string[] } }>(
              "/api/admin/player-pool/sync-stats",
              json("POST", { mode: "recompute" }),
            );
            return `${x.matches} matches → ${x.playersMatched} players; ${x.lotsUpdated} lots changed in ${x.roomsUpdated} rooms.` +
              (x.unmatched.length ? ` Not in the pool: ${x.unmatched.slice(0, 12).join(", ")}${x.unmatched.length > 12 ? "…" : ""}` : "");
          })}
        >
          {busy === "recompute" ? "Rebuilding…" : "Rebuild stats from stored matches"}
        </button>
      }>
        Counts every saved match of the season again and copies the totals to all rooms. It gets nothing from the internet. Use it
        when points look wrong.
      </AdminAction>

      {message && <div className="notice success">{message}</div>}
      {error && <div className="notice warning">{error}</div>}

      {data?.runs.length ? (
        <details>
          <summary className="subtle" style={{ cursor: "pointer", fontSize: "0.85rem" }}>Recent match updates</summary>
          <div style={{ display: "grid", gap: "0.35rem", marginTop: "0.5rem", fontSize: "0.8rem" }}>
            {data.runs.map((r, i) => (
              <div key={i}>
                <strong style={{ color: r.status === "error" ? "var(--danger)" : r.status === "ok" ? "var(--success)" : undefined }}>{r.status}</strong>{" "}
                {formatTime(r.finishedAt)} · {r.trigger === "cron" ? "automatic" : "manual"} · {r.matchesNew} new · {r.lotsUpdated} lots — {r.message}
                {r.unmatched.length ? <span className="subtle"> · not in pool: {r.unmatched.slice(0, 8).join(", ")}</span> : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
