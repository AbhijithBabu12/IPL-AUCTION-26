"use client";

/**
 * Global player pool (superadmin). Every new room gets the active players here.
 * Sources: the IPL import (squads + auction list from the official IPL site,
 * with Cricbuzz IDs and photos), or one player at a time with a photo.
 * Every action here is a button. The match updates and their timer are in Score Sync.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { AdminAction } from "@/components/admin/admin-action";
import { PlayerPhoto } from "@/components/room/player-line";
import { call, formatTime, json } from "@/lib/client/admin-api";
import { readPoolFile } from "@/lib/client/pool-file";
import { shrinkPhoto } from "@/lib/client/shrink-photo";
import { formatAmountInput, formatCurrencyShort, parseAmountInput, toErrorMessage } from "@/lib/utils";

const ROLES = ["Batsman", "Bowler", "All-Rounder", "Wicketkeeper"];
const TEAMS = ["CSK", "MI", "RCB", "KKR", "SRH", "RR", "GT", "LSG", "DC", "PBKS"];
/** Photos sent in one request when a pool export is imported: 25 of about 10 KB. */
const PHOTOS_PER_REQUEST = 25;

interface PoolPlayer {
  id: string;
  name: string;
  role: string;
  iplTeam: string | null;
  formerTeam: string | null;
  nationality: string | null;
  basePrice: number | null;
  photoUrl: string | null;
  photoLink: string | null;
  uid: string;
  providerIds: Record<string, string>;
  career: { mat?: number } | null;
  isActive: boolean;
  source: string;
}

interface PoolSettings {
  season: string;
  cricbuzzSeriesId: string | null;
  seasonStart: string | null;
  seasonEnd: string | null;
}

interface PoolResponse {
  ok: boolean;
  error?: string;
  players?: PoolPlayer[];
  settings?: PoolSettings;
  lastStatsUpdate?: string | null;
  apiConfigured?: boolean;
}

interface Draft {
  name: string;
  role: string;
  iplTeam: string;
  formerTeam: string;
  nationality: string;
  basePrice: string;
  photoLink: string;
  isActive: boolean;
}

const EMPTY_DRAFT: Draft = { name: "", role: "Batsman", iplTeam: "", formerTeam: "", nationality: "", basePrice: "", photoLink: "", isActive: true };

function toDraft(player: PoolPlayer): Draft {
  return {
    name: player.name,
    role: player.role,
    iplTeam: player.iplTeam ?? "",
    formerTeam: player.formerTeam ?? "",
    nationality: player.nationality ?? "",
    basePrice: player.basePrice == null ? "" : formatAmountInput(player.basePrice),
    photoLink: player.photoLink ?? "",
    isActive: player.isActive,
  };
}

/** What happened to a photo link given in the form. */
function linkNote(player: PoolPlayer) {
  if (!player.photoLink) return "";
  return player.photoUrl
    ? " The photo was copied into our storage; the link is kept too."
    : " The photo could not be copied (not a JPG or PNG of 100 KB or less), so the player shows it from the link.";
}

function fromDraft(draft: Draft) {
  return {
    name: draft.name,
    role: draft.role,
    iplTeam: draft.iplTeam || null,
    formerTeam: draft.formerTeam || null,
    nationality: draft.nationality || null,
    basePrice: draft.basePrice.trim() ? parseAmountInput(draft.basePrice) : null,
    photoLink: draft.photoLink.trim(),
    isActive: draft.isActive,
  };
}

// ── Player form ──────────────────────────────────────────────────────────────

function PlayerFields({ draft, onChange, disabled }: { draft: Draft; onChange: (d: Draft) => void; disabled: boolean }) {
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.6rem" }}>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Name</label>
        <input aria-label="Name" className="input" value={draft.name} disabled={disabled} onChange={(e) => set({ name: e.target.value })} required />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Role</label>
        <select aria-label="Role" className="select" value={draft.role} disabled={disabled} onChange={(e) => set({ role: e.target.value })}>
          {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
        </select>
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>IPL team</label>
        <input aria-label="IPL team" className="input" list="ipl-team-codes" value={draft.iplTeam} disabled={disabled} placeholder="CSK" onChange={(e) => set({ iplTeam: e.target.value.toUpperCase() })} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Former IPL team</label>
        <input aria-label="Former IPL team" className="input" list="ipl-team-codes" value={draft.formerTeam} disabled={disabled} placeholder="RR" onChange={(e) => set({ formerTeam: e.target.value.toUpperCase() })} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Nationality</label>
        <input aria-label="Nationality" className="input" value={draft.nationality} disabled={disabled} placeholder="India" onChange={(e) => set({ nationality: e.target.value })} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Base price</label>
        <input aria-label="Base price" className="input" value={draft.basePrice} disabled={disabled} placeholder="Room increment" onChange={(e) => set({ basePrice: e.target.value })} />
      </div>
      <div className="field" style={{ marginBottom: 0 }}>
        <label>Photo link</label>
        <input aria-label="Photo link" className="input" type="url" value={draft.photoLink} disabled={disabled} placeholder="https://… (we keep a copy)" onChange={(e) => set({ photoLink: e.target.value })} />
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.85rem" }}>
        <input type="checkbox" checked={draft.isActive} disabled={disabled} onChange={(e) => set({ isActive: e.target.checked })} />
        In pool (new rooms get this player)
      </label>
      <datalist id="ipl-team-codes">{TEAMS.map((t) => <option key={t} value={t} />)}</datalist>
    </div>
  );
}

// ── Panel ────────────────────────────────────────────────────────────────────

export function PlayerPoolPanel() {
  const [data, setData] = useState<PoolResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seasonDraft, setSeasonDraft] = useState("");
  const [newPlayer, setNewPlayer] = useState<Draft>(EMPTY_DRAFT);
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");

  const load = useCallback(async () => {
    try {
      const next = await call<PoolResponse>("/api/admin/player-pool");
      setData(next);
      setSeasonDraft((current) => current || next.settings?.season || "");
    } catch (err) {
      setError(toErrorMessage(err));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function run(label: string, action: () => Promise<string>) {
    setBusy(label);
    setMessage(null);
    setError(null);
    try {
      setMessage(await action());
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  const players = useMemo(() => data?.players ?? [], [data]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) =>
      (!teamFilter || (teamFilter === "-" ? !p.iplTeam : p.iplTeam === teamFilter)) &&
      (!q || p.name.toLowerCase().includes(q) || (p.nationality ?? "").toLowerCase().includes(q)),
    );
  }, [players, search, teamFilter]);
  const activeCount = players.filter((p) => p.isActive).length;
  const teams = useMemo(() => [...new Set(players.map((p) => p.iplTeam).filter(Boolean) as string[])].sort(), [players]);
  const settings = data?.settings;

  async function uploadPhoto(uid: string, file: File) {
    const form = new FormData();
    form.append(uid, await shrinkPhoto(file), "photo.jpg");
    await call("/api/admin/player-pool/photos", { method: "POST", body: form });
  }

  function onAdd(event: FormEvent) {
    event.preventDefault();
    void run("add", async () => {
      const { player } = await call<{ player: PoolPlayer }>("/api/admin/player-pool", json("POST", fromDraft(newPlayer)));
      if (newPhoto) await uploadPhoto(player.uid, newPhoto);
      setNewPlayer(EMPTY_DRAFT);
      setNewPhoto(null);
      return `${player.name} added to the pool.${newPhoto ? "" : linkNote(player)} Use "Push pool to rooms" to add him to rooms that have not started.`;
    });
  }

  function onSaveEdit(player: PoolPlayer) {
    void run("edit", async () => {
      const { player: saved } = await call<{ player: PoolPlayer }>(`/api/admin/player-pool/${player.id}`, json("PATCH", fromDraft(editDraft)));
      setEditingId(null);
      return `${editDraft.name} saved.${saved.photoLink !== player.photoLink ? linkNote(saved) : ""}`;
    });
  }

  function onPoolFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void run("transfer", async () => {
      const { settings, players: records, photos } = await readPoolFile(await file.arrayBuffer());
      const r = await call<{ season: string; added: number; updated: number; onlyHere: number }>(
        "/api/admin/player-pool/transfer",
        json("POST", { settings, players: records }),
      );
      let saved = 0;
      for (let i = 0; i < photos.length; i += PHOTOS_PER_REQUEST) {
        setProgress(`Photos ${i} of ${photos.length}…`);
        const form = new FormData();
        form.append("keepLink", "1");
        for (const photo of photos.slice(i, i + PHOTOS_PER_REQUEST)) form.append(photo.uid, photo.file, "photo.jpg");
        saved += (await call<{ saved: number }>("/api/admin/player-pool/photos", { method: "POST", body: form })).saved;
      }
      return `Season ${r.season}: ${r.added} players added, ${r.updated} matched and updated, ${saved} of ${photos.length} photos saved.` +
        (r.onlyHere ? ` ${r.onlyHere} players are only in this pool and were kept.` : "");
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Settings and status */}
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Season (new rooms + match updates)</label>
          <input aria-label="Season (new rooms + match updates)" className="input" style={{ maxWidth: "7rem" }} value={seasonDraft} onChange={(e) => setSeasonDraft(e.target.value)} disabled={!!busy} />
        </div>
        <button
          className="button ghost"
          type="button"
          disabled={!!busy || !seasonDraft || seasonDraft === settings?.season}
          onClick={() => void run("season", async () => {
            await call("/api/admin/player-pool/settings", json("PATCH", { season: seasonDraft }));
            return `Season set to ${seasonDraft}. New rooms use it from now on.`;
          })}
        >
          Save season
        </button>
      </div>

      <div className="pill-row" style={{ fontSize: "0.78rem" }}>
        <span className="pill">{players.length} players · {activeCount} in pool</span>
        <span className="pill">Cricbuzz key: {data?.apiConfigured ? "set" : "missing"}</span>
        <span className="pill">
          Series: {settings?.cricbuzzSeriesId ?? "not linked"}
          {settings?.seasonStart ? ` (${settings.seasonStart} → ${settings.seasonEnd ?? "?"})` : ""}
        </span>
        <span className="pill">Stats last changed: {formatTime(data?.lastStatsUpdate)}</span>
      </div>

      <div className="pool-actions">
        <h3 style={{ margin: 0, fontSize: "0.92rem" }}>Player list</h3>
        <AdminAction button={
          <button
            className="button secondary"
            type="button"
            disabled={!!busy || !/^\d{4}$/.test(seasonDraft || settings?.season || "")}
            onClick={() => void run("ipl", async () => {
              const r = await call<{
                season: string; squadPlayers: number; auctionPlayers: number; added: number; updated: number;
                deactivated: number; withCricbuzzId: number; withPhoto: number; withCareer: number; searches: number; cricbuzzError: string | null;
              }>("/api/admin/player-pool/import", json("POST", { season: seasonDraft || settings?.season }));
              return `IPL ${r.season}: ${r.squadPlayers} squad players + ${r.auctionPlayers} in the auction. ` +
                `${r.added} added, ${r.updated} updated, ${r.deactivated} no longer listed (taken out of the pool). ` +
                `${r.withCricbuzzId} with a Cricbuzz ID, ${r.withPhoto} with a photo, ${r.withCareer} with career stats (${r.searches} name searches).` +
                (r.cricbuzzError ? ` Cricbuzz stopped early: ${r.cricbuzzError}` : "");
            })}
          >
            {busy === "ipl" ? "Importing…" : `Import IPL ${seasonDraft || settings?.season || ""} squads + auction list`}
          </button>
        }>
          Reads the official IPL site. It adds new players and updates teams, base prices and IDs. It never deletes: a player
          who is no longer listed stays here, but not in new rooms. Run it again after the IPL auction, so the bought
          players move to their teams. It uses about 25 to 75 Cricbuzz calls.
        </AdminAction>
        {players.length > 0 ? (
          <AdminAction button={
            <a className="button ghost" download href="/api/admin/player-pool/export">
              Export all players (Excel)
            </a>
          }>
            Downloads one file with every player: photo, teams, IDs, career and season stats. Give it to another installation of this app.
          </AdminAction>
        ) : null}
        <AdminAction button={
          <label className="button ghost" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
            {busy === "transfer" ? (progress ?? "Importing…") : "Import pool export"}
            <input type="file" accept=".xlsx" hidden disabled={!!busy} onChange={onPoolFile} />
          </label>
        }>
          Reads such a file from another installation, photos included. Players are matched by our player ID, so nobody is added
          twice. Players that only this pool has stay.
        </AdminAction>
        <AdminAction button={
          <button
            className="button ghost"
            type="button"
            disabled={!!busy}
            onClick={() => void run("rooms", async () => {
              const r = await call<{ rooms: number; roomsChanged: number; added: number; linked: number; errors: string[] }>(
                "/api/admin/player-pool/sync-rooms",
                { method: "POST" },
              );
              return `${r.rooms} rooms checked: ${r.added} lots added (rooms not started), ${r.linked} linked.` +
                (r.errors.length ? ` Errors: ${r.errors.join("; ")}` : "");
            })}
          >
            {busy === "rooms" ? "Pushing…" : "Push pool to rooms"}
          </button>
        }>
          Adds players that are new in the pool to every room whose auction has not started. It removes nothing, and a started
          auction keeps its players. New rooms get the pool without this button.
        </AdminAction>
      </div>

      {message && <div className="notice success">{message}</div>}
      {error && <div className="notice warning">{error}</div>}

      {/* Manual add */}
      <form onSubmit={onAdd} style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem", display: "grid", gap: "0.6rem" }}>
        <h3 style={{ margin: 0, fontSize: "0.92rem" }}>Add a player</h3>
        <PlayerFields draft={newPlayer} onChange={setNewPlayer} disabled={!!busy} />
        <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
          <input aria-label="Photo file" className="input" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} style={{ maxWidth: "320px" }} onChange={(e) => setNewPhoto(e.target.files?.[0] ?? null)} />
          <button className="button" type="submit" disabled={!!busy || !newPlayer.name.trim()}>
            {busy === "add" ? "Adding…" : "Add player"}
          </button>
        </div>
      </form>

      {/* List */}
      <div style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem", display: "grid", gap: "0.6rem" }}>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: "200px" }}>
            <label>Search</label>
            <input aria-label="Search" className="input" value={search} placeholder="Name or nationality" onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>IPL team</label>
            <select aria-label="IPL team" className="select" value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
              <option value="">All</option>
              {teams.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value="-">No team</option>
            </select>
          </div>
          <div className="subtle" style={{ fontSize: "0.8rem", paddingBottom: "0.5rem" }}>{visible.length} shown</div>
        </div>

        {!data ? <p className="subtle">Loading…</p> : visible.length === 0 ? <p className="subtle">No players. Import a list or add one above.</p> : (
          <div style={{ display: "grid", gap: "0.35rem", maxHeight: "560px", overflowY: "auto" }}>
            {visible.map((player) => (
              <div key={player.id} style={{ padding: "0.5rem 0.6rem", borderRadius: "10px", background: "var(--surface-inset)", opacity: player.isActive ? 1 : 0.55 }}>
                {editingId === player.id ? (
                  <div style={{ display: "grid", gap: "0.6rem" }}>
                    <PlayerFields draft={editDraft} onChange={setEditDraft} disabled={!!busy} />
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button className="button" type="button" disabled={!!busy} onClick={() => onSaveEdit(player)}>Save</button>
                      <button className="button ghost" type="button" onClick={() => setEditingId(null)}>Cancel</button>
                      {player.photoUrl || player.photoLink ? (
                        <button className="button ghost" type="button" disabled={!!busy} style={{ color: "var(--danger)" }}
                          onClick={() => void run("photo", async () => {
                            await call(`/api/admin/player-pool/${player.id}/photo`, { method: "DELETE" });
                            return `Photo of ${player.name} deleted. The avatar shows now.`;
                          })}>
                          Delete photo
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                    <PlayerPhoto card={player} name={player.name} size={42} />
                    <div style={{ flex: 1, minWidth: "180px" }}>
                      <div style={{ fontWeight: 600 }}>{player.name}{!player.isActive && <span className="subtle"> · not in pool</span>}</div>
                      <div className="subtle" style={{ fontSize: "0.78rem" }}>
                        {player.role} · {player.iplTeam ?? (player.formerTeam ? `${player.formerTeam} (former)` : "no team")} · {player.nationality ?? "nationality —"} ·{" "}
                        {player.basePrice != null ? formatCurrencyShort(player.basePrice) : "room increment"} · {player.source}
                        {player.career?.mat ? "" : " · no career stats"}
                        <br />
                        <span className="mono">{player.uid}</span>
                        {Object.entries(player.providerIds).map(([provider, id]) => ` · ${provider} ${id}`).join("")}
                      </div>
                    </div>
                    <label className="button ghost" style={{ fontSize: "0.78rem", padding: "0.3rem 0.6rem", cursor: "pointer" }}>
                      Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        disabled={!!busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void run("photo", async () => { await uploadPhoto(player.uid, file); return `Photo saved for ${player.name}.`; });
                        }}
                      />
                    </label>
                    <button className="button ghost" type="button" style={{ fontSize: "0.78rem", padding: "0.3rem 0.6rem" }} disabled={!!busy}
                      onClick={() => { setEditingId(player.id); setEditDraft(toDraft(player)); }}>
                      Edit
                    </button>
                    <button className="button ghost" type="button" style={{ fontSize: "0.78rem", padding: "0.3rem 0.6rem", color: "var(--danger)" }} disabled={!!busy}
                      onClick={() => {
                        if (!window.confirm(`Delete ${player.name} from the pool? Rooms keep their copy, but it stops getting stats.`)) return;
                        void run("delete", async () => {
                          await call(`/api/admin/player-pool/${player.id}`, { method: "DELETE" });
                          return `${player.name} deleted from the pool.`;
                        });
                      }}>
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
