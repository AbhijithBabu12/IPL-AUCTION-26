/**
 * lib/server/player-pool.ts
 *
 * The global player pool (migration 018). Only the superadmin changes it.
 * Rooms get it as auction lots through sync_room_from_catalog().
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AppError } from "@/lib/domain/errors";
import type { CareerStats } from "@/lib/domain/career-stats";
import { careerOf, getStaticPlayerProfile } from "@/lib/server/player-profiles";
import { invalidateRoomCache } from "@/lib/server/room";
import { normalizeName } from "@/lib/server/score-push";
import { fetchIplSeasonPlayers, type IplFeedPlayer } from "@/lib/server/webscrape/ipl-feed";
import {
  fetchSeriesSquadPlayers,
  findIPLSeries,
  searchCricbuzzPlayers,
  type IPLSeriesInfo,
} from "@/lib/server/webscrape/rapidapi";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

// ── Settings ─────────────────────────────────────────────────────────────────

export interface PoolSettings {
  /** Season that new rooms and the stats job use, e.g. "2027". */
  season: string;
  /** The daily stats job runs only when this is on. */
  cronEnabled: boolean;
  /** Cricbuzz series of the season. Saved so the job does not spend calls looking it up. */
  cricbuzzSeriesId: string | null;
  /** Season dates (YYYY-MM-DD). Outside them the job makes no API calls. */
  seasonStart: string | null;
  seasonEnd: string | null;
}

const SETTINGS_KEY = "player_pool";

export async function getPoolSettings(): Promise<PoolSettings> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("app_settings").select("value").eq("key", SETTINGS_KEY).maybeSingle();
  if (error) throw new AppError(error.message, 500, "SETTINGS_FETCH_FAILED");
  const value = (data?.value ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    season: text(value.season) ?? "2026",
    cronEnabled: value.cron_enabled !== false,
    cricbuzzSeriesId: text(value.cricbuzz_series_id),
    seasonStart: text(value.season_start),
    seasonEnd: text(value.season_end),
  };
}

export async function updatePoolSettings(patch: Partial<PoolSettings>): Promise<PoolSettings> {
  const current = await getPoolSettings();
  const next = { ...current, ...patch };
  // A new season has its own Cricbuzz series and dates.
  if (patch.season && patch.season !== current.season && !("cricbuzzSeriesId" in patch)) {
    next.cricbuzzSeriesId = null;
    next.seasonStart = null;
    next.seasonEnd = null;
  }
  const admin = getSupabaseAdminClient();
  const { error } = await admin.from("app_settings").upsert(
    {
      key: SETTINGS_KEY,
      value: {
        season: next.season,
        cron_enabled: next.cronEnabled,
        cricbuzz_series_id: next.cricbuzzSeriesId,
        season_start: next.seasonStart,
        season_end: next.seasonEnd,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) throw new AppError(error.message, 500, "SETTINGS_SAVE_FAILED");
  return next;
}

// ── Catalog ──────────────────────────────────────────────────────────────────

export const PLAYER_ROLES = ["Batsman", "Bowler", "All-Rounder", "Wicketkeeper"] as const;

/** Cricbuzz, CSV and old pool roles → the app's four roles. */
export function normalizeRole(raw: string): string {
  const value = raw.toLowerCase().replace(/[\s_-]+/g, "");
  if (value.includes("wk") || value.includes("keeper")) return "Wicketkeeper";
  if (value.includes("allrounder") || value === "ar") return "All-Rounder";
  if (value.includes("bowl")) return "Bowler";
  if (value.includes("bat")) return "Batsman";
  return raw.trim() || "All-Rounder";
}

const TEAM_CODES: Record<string, string> = {
  "chennai super kings": "CSK",
  "mumbai indians": "MI",
  "royal challengers bengaluru": "RCB",
  "royal challengers bangalore": "RCB",
  "kolkata knight riders": "KKR",
  "sunrisers hyderabad": "SRH",
  "rajasthan royals": "RR",
  "gujarat titans": "GT",
  "lucknow super giants": "LSG",
  "delhi capitals": "DC",
  "punjab kings": "PBKS",
};

export function teamCode(name: string | null | undefined): string | null {
  const value = (name ?? "").trim();
  if (!value) return null;
  return TEAM_CODES[value.toLowerCase()] ?? value.toUpperCase().slice(0, 6);
}

/** Our ID for a player at each data provider: ipl, cricbuzz, cricsheet, cricinfo, … */
export type ProviderIds = Record<string, string>;

export interface CatalogPlayer {
  /** Row ID inside this database only. Use `uid` outside it. */
  id: string;
  /** Our universal player ID ("PL-3F9A21C0"), the same in every database. */
  uid: string;
  providerIds: ProviderIds;
  career: CareerStats | null;
  name: string;
  role: string;
  iplTeam: string | null;
  nationality: string | null;
  basePrice: number | null;
  photoUrl: string | null;
  aliases: string[];
  battingStyle: string | null;
  bowlingStyle: string | null;
  cricbuzzId: string | null;
  cricbuzzImageId: string | null;
  iplId: string | null;
  isActive: boolean;
  source: string;
  updatedAt: string;
}

export function mapCatalogRow(row: Record<string, unknown>): CatalogPlayer {
  const text = (v: unknown) => (v == null || v === "" ? null : String(v));
  return {
    id: String(row.id),
    uid: String(row.player_uid ?? ""),
    providerIds: (row.provider_ids as ProviderIds | null) ?? {},
    career: (row.career_stats as CareerStats | null) ?? null,
    name: String(row.name),
    role: String(row.role),
    iplTeam: text(row.ipl_team),
    nationality: text(row.nationality),
    basePrice: row.base_price == null ? null : Number(row.base_price),
    photoUrl: text(row.photo_url),
    aliases: Array.isArray(row.aliases) ? row.aliases.map(String) : [],
    battingStyle: text(row.batting_style),
    bowlingStyle: text(row.bowling_style),
    cricbuzzId: text(row.cricbuzz_id),
    cricbuzzImageId: text(row.cricbuzz_image_id),
    iplId: text(row.ipl_id),
    isActive: row.is_active !== false,
    source: String(row.source ?? "manual"),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export async function listCatalog(): Promise<CatalogPlayer[]> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("player_catalog").select("*").order("name");
  if (error) throw new AppError(error.message, 500, "CATALOG_FETCH_FAILED");
  return (data ?? []).map((row) => mapCatalogRow(row as Record<string, unknown>));
}

const optionalText = z
  .string()
  .trim()
  .max(120)
  .nullish()
  .transform((v) => (v ? v : null));

export const catalogPlayerSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  role: z.string().trim().min(1, "Role is required.").transform(normalizeRole),
  iplTeam: optionalText,
  nationality: optionalText,
  basePrice: z.number().int().min(0).max(1_000_000_000).nullish().transform((v) => v ?? null),
  photoUrl: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https:\/\//i.test(v), "Photo URL must start with https://"),
  aliases: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
  battingStyle: optionalText,
  bowlingStyle: optionalText,
  isActive: z.boolean().optional().default(true),
});
export type CatalogPlayerInput = z.input<typeof catalogPlayerSchema>;
type CatalogPlayerValues = z.output<typeof catalogPlayerSchema>;

function toRow(values: CatalogPlayerValues, source?: string) {
  return {
    name: values.name,
    role: values.role,
    ipl_team: values.iplTeam,
    nationality: values.nationality,
    base_price: values.basePrice,
    photo_url: values.photoUrl,
    aliases: values.aliases,
    batting_style: values.battingStyle,
    bowling_style: values.bowlingStyle,
    is_active: values.isActive,
    ...(source ? { source } : {}),
  };
}

export async function createCatalogPlayer(input: CatalogPlayerInput): Promise<CatalogPlayer> {
  const values = catalogPlayerSchema.parse(input);
  const existing = await listCatalog();
  const key = normalizeName(values.name);
  if (existing.some((player) => normalizeName(player.name) === key)) {
    throw new AppError(`A player named "${values.name}" is already in the pool.`, 409, "PLAYER_EXISTS");
  }
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("player_catalog").insert(toRow(values, "manual")).select("*").single();
  if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  return mapCatalogRow(data as Record<string, unknown>);
}

export async function updateCatalogPlayer(id: string, input: CatalogPlayerInput): Promise<CatalogPlayer> {
  const values = catalogPlayerSchema.parse(input);
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("player_catalog").update(toRow(values)).eq("id", id).select("*").maybeSingle();
  if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  if (!data) throw new AppError("Player not found.", 404, "NOT_FOUND");
  return mapCatalogRow(data as Record<string, unknown>);
}

export async function setCatalogPhoto(id: string, photoUrl: string | null) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("player_catalog").update({ photo_url: photoUrl }).eq("id", id).select("*").maybeSingle();
  if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  if (!data) throw new AppError("Player not found.", 404, "NOT_FOUND");
  return mapCatalogRow(data as Record<string, unknown>);
}

/** Lots already in rooms keep their data; they only lose the link. */
export async function deleteCatalogPlayer(id: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.from("player_catalog").delete().eq("id", id).select("id");
  if (error) throw new AppError(error.message, 500, "CATALOG_DELETE_FAILED");
  if (!data?.length) throw new AppError("Player not found.", 404, "NOT_FOUND");
}

// ── IPL import job ───────────────────────────────────────────────────────────

/** Cricbuzz's grey "no photo" pictures (checked 2026-12-12); many uncapped players only have one of these. */
const CRICBUZZ_SILHOUETTES = new Set(["182026", "174146", "582022"]);

/** Cricbuzz's public image server: no API key and no API call. */
export function cricbuzzPhotoUrl(imageId: string | null | undefined) {
  return imageId && !CRICBUZZ_SILHOUETTES.has(imageId)
    ? `https://static.cricbuzz.com/a/img/v1/300x300/i1/c${imageId}/i.jpg`
    : null;
}

/** Lowest IPL base price of the slab, checked on the 2027 list: capped ₹75 L, uncapped ₹30 L. */
const RETAINED_BASE_PRICE = { capped: 7_500_000, uncapped: 3_000_000 };

/** One candidate with the same name, or the same first initial and surname ("Phil" / "Philip Salt"). */
export function pickByName<T extends { name: string }>(name: string, candidates: T[]): T | null {
  const key = normalizeName(name);
  const exact = candidates.filter((c) => normalizeName(c.name) === key);
  if (exact.length > 0) return exact.length === 1 ? exact[0]! : null;
  const short = (n: string) => {
    const parts = normalizeName(n).split(" ");
    return `${parts[0]?.[0] ?? ""} ${parts.at(-1) ?? ""}`;
  };
  const loose = candidates.filter((c) => short(c.name) === short(name));
  return loose.length === 1 ? loose[0]! : null;
}

interface CricbuzzMatch {
  cricbuzzId: string;
  imageId: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
}

// ponytail: one search call per capped auction player in no IPL squad (47 expected for 2027, 76
// at most); uncapped ones are skipped because Cricbuzz mostly has no photo for them. Names that
// stay unmatched are searched again next run (free for a week: Redis). Store "tried" if that bites.
const MAX_SEARCHES = 80;

/**
 * Cricbuzz IDs and photo IDs for the IPL players: this season's squads, last
 * season's squads (players released into the auction), then a name search for
 * capped players still missing. Calls are cached in Redis. Cricbuzz is extra:
 * when it fails (no key, out of calls) the matches found so far are kept.
 */
async function matchOnCricbuzz(season: string, players: IplFeedPlayer[], known: Set<number>) {
  // Keyed by position in `players`: an IPL ID can be empty (see fetchIplSeasonPlayers).
  const found = new Map<number, CricbuzzMatch>();
  let series: IPLSeriesInfo | null = null;
  let searches = 0;
  try {
    series = await findIPLSeries(season);
    const squads = await fetchSeriesSquadPlayers(series.id);
    for (const [i, p] of players.entries()) {
      if (!p.team || known.has(i)) continue;
      const match = pickByName(p.name, squads.filter((c) => teamCode(c.teamName) === p.team));
      if (match) found.set(i, match);
    }

    let missing = [...players.entries()].filter(([i, p]) => !p.team && !known.has(i));
    if (missing.length > 0) {
      const last = await fetchSeriesSquadPlayers((await findIPLSeries(String(Number(season) - 1))).id);
      for (const [i, p] of missing) {
        const match = pickByName(p.name, last);
        if (match) found.set(i, match);
      }
    }

    // Cricbuzz answers 410 for a name with an apostrophe and finds none without it
    // (checked 2026-12-12 with "Will O'Rourke"), so those are not searched.
    missing = missing.filter(([i, p]) => p.capped && !found.has(i) && !/['’]/.test(p.name)).slice(0, MAX_SEARCHES);
    let searchError: string | null = null;
    for (const [i, p] of missing) {
      searches += 1;
      try {
        const country = normalizeName(p.nationality ?? "");
        const hits = (await searchCricbuzzPlayers(p.name)).filter((h) => !country || normalizeName(h.teamName) === country);
        const match = pickByName(p.name, hits);
        if (match) found.set(i, match);
      } catch (err) {
        // One bad name must not stop the others; running out of calls does.
        searchError = err instanceof Error ? err.message : String(err);
        if (/RATE_LIMITED/.test(searchError)) break;
      }
    }
    return { found, series, searches, error: searchError };
  } catch (err) {
    return { found, series, searches, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Season pool from the official IPL site: every squad player plus every player
 * to be auctioned, with IPL ID, Cricbuzz ID and photo. Players with an IPL ID
 * who are no longer listed leave the pool. Manual photos are kept.
 */
export async function importIplSeasonPool(season: string) {
  // Before any outside call: without migration 019 the save would fail after spending Cricbuzz calls.
  const probe = await getSupabaseAdminClient().from("player_catalog").select("player_uid").limit(1);
  if (probe.error) {
    throw probe.error.code === "42703"
      ? new AppError("The database needs an update (migration 019) before this can run. Nothing was changed.", 400, "DB_UPDATE_NEEDED")
      : new AppError(probe.error.message, 500, "CATALOG_FETCH_FAILED");
  }

  const { squad, auction } = await fetchIplSeasonPlayers(season).catch((err: unknown) => {
    throw new AppError(
      `The IPL site's player data could not be read (${err instanceof Error ? err.message : String(err)}). Nothing was changed.`,
      502,
      "IPL_FEED_FAILED",
    );
  });
  const players = [...squad, ...auction];
  const existing = await listCatalog();
  const byIpl = new Map(existing.filter((p) => p.iplId).map((p) => [p.iplId!, p]));
  const byName = new Map<string, CatalogPlayer[]>();
  for (const player of existing.filter((p) => !p.iplId)) {
    const key = normalizeName(player.name);
    byName.set(key, [...(byName.get(key) ?? []), player]);
  }
  const matchExisting = (p: IplFeedPlayer) => {
    const sameName = byName.get(normalizeName(p.name)) ?? [];
    return (p.iplId ? byIpl.get(p.iplId) : undefined) ?? (sameName.length === 1 ? sameName[0] : undefined);
  };

  const known = new Set(players.flatMap((p, i) => (matchExisting(p)?.cricbuzzId ? [i] : [])));
  const cricbuzz = await matchOnCricbuzz(season, players, known);

  const takenCricbuzzIds = new Set(existing.map((p) => p.cricbuzzId).filter(Boolean));
  const updates: Array<Record<string, unknown>> = [];
  const inserts: Array<Record<string, unknown>> = [];
  for (const [i, p] of players.entries()) {
    const old = matchExisting(p);
    let match = cricbuzz.found.get(i);
    if (match && match.cricbuzzId !== old?.cricbuzzId && takenCricbuzzIds.has(match.cricbuzzId)) match = undefined;
    if (match) takenCricbuzzIds.add(match.cricbuzzId);
    const imageId = match?.imageId ?? old?.cricbuzzImageId ?? null;
    const profile = getStaticPlayerProfile(p.name);
    const scorecardName = profile?.scorecardName;
    const manualPhoto = old?.photoUrl && !old.photoUrl.startsWith("https://static.cricbuzz.com/") ? old.photoUrl : null;
    const row = {
      provider_ids: {
        ...old?.providerIds,
        ...(profile?.cricsheetId ? { cricsheet: profile.cricsheetId } : {}),
        ...(profile?.cricinfoId ? { cricinfo: profile.cricinfoId } : {}),
        ...(match ? { cricbuzz: match.cricbuzzId } : {}),
        ...(p.iplId ? { ipl: p.iplId } : {}),
      },
      career_stats: careerOf(profile) ?? old?.career ?? null,
      // The scorecard spelling ("RD Gaikwad") makes the stats job match exactly.
      aliases: [...new Set([...(old?.aliases ?? []), ...(scorecardName && normalizeName(scorecardName) !== normalizeName(p.name) ? [scorecardName] : [])])],
      name: p.name,
      role: normalizeRole(p.role),
      ipl_team: p.team,
      nationality: p.nationality ?? old?.nationality ?? null,
      base_price: p.basePrice ?? (p.capped ? RETAINED_BASE_PRICE.capped : RETAINED_BASE_PRICE.uncapped),
      cricbuzz_image_id: imageId,
      photo_url: manualPhoto ?? cricbuzzPhotoUrl(imageId) ?? profile?.imageUrl ?? null,
      batting_style: match?.battingStyle ?? old?.battingStyle ?? null,
      bowling_style: match?.bowlingStyle ?? old?.bowlingStyle ?? null,
      is_active: true,
      source: p.team ? "ipl-squad" : "ipl-auction",
    };
    if (old) updates.push({ id: old.id, ...row });
    else inserts.push(row);
  }

  const admin = getSupabaseAdminClient();
  if (updates.length > 0) {
    const { error } = await admin.from("player_catalog").upsert(updates, { onConflict: "id" });
    if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  }
  if (inserts.length > 0) {
    const { error } = await admin.from("player_catalog").insert(inserts);
    if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  }

  const listed = new Set(players.map((p) => p.iplId).filter(Boolean));
  const stale = existing.filter((p) => p.iplId && p.isActive && !listed.has(p.iplId)).map((p) => p.id);
  if (stale.length > 0) {
    const { error } = await admin.from("player_catalog").update({ is_active: false }).in("id", stale);
    if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  }

  const series = cricbuzz.series;
  await updatePoolSettings(
    series
      ? { season, cricbuzzSeriesId: series.id, seasonStart: series.startDate, seasonEnd: series.endDate }
      : { season },
  );

  const rows = [...updates, ...inserts];
  return {
    season,
    squadPlayers: squad.length,
    auctionPlayers: auction.length,
    added: inserts.length,
    updated: updates.length,
    deactivated: stale.length,
    withCricbuzzId: rows.filter((r) => (r.provider_ids as ProviderIds).cricbuzz).length,
    withCareer: rows.filter((r) => r.career_stats).length,
    withPhoto: rows.filter((r) => r.photo_url).length,
    searches: cricbuzz.searches,
    cricbuzzError: cricbuzz.error,
  };
}

// ── Rooms ────────────────────────────────────────────────────────────────────

export interface RoomSyncResult {
  linked: number;
  added: number;
  phase: string;
}

/** Link the room's lots to the catalog and, before the auction, add missing players. */
export async function syncRoomFromCatalog(
  roomId: string,
  roomCode: string,
  { add = true }: { add?: boolean } = {},
): Promise<RoomSyncResult> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc("sync_room_from_catalog", { p_room_id: roomId, p_add: add });
  if (error) throw new AppError(error.message, 500, "ROOM_POOL_SYNC_FAILED");
  const result = (Array.isArray(data) ? data[0]?.sync_room_from_catalog ?? data[0] : data) as Partial<RoomSyncResult> | null;
  const summary = {
    linked: Number(result?.linked ?? 0),
    added: Number(result?.added ?? 0),
    phase: String(result?.phase ?? "WAITING"),
  };
  if (summary.linked > 0 || summary.added > 0) {
    // Links and new lots only: a running auction keeps its unsaved bids in Redis.
    await invalidateRoomCache(roomId, roomCode, { keepRedisLive: true });
    revalidatePath(`/room/${roomCode}`);
    revalidatePath(`/auction/${roomCode}`);
  }
  return summary;
}

/** Push the pool to every room. Rooms that have started only get links, never new lots. */
export async function syncAllRoomsFromCatalog() {
  const admin = getSupabaseAdminClient();
  const { data: rooms, error } = await admin.from("rooms").select("id, code");
  if (error) throw new AppError(error.message, 500, "DB_QUERY_FAILED");

  let added = 0;
  let linked = 0;
  let roomsChanged = 0;
  const errors: string[] = [];
  for (const room of rooms ?? []) {
    try {
      const result = await syncRoomFromCatalog(String(room.id), String(room.code));
      added += result.added;
      linked += result.linked;
      if (result.added || result.linked) roomsChanged += 1;
    } catch (err) {
      errors.push(`${room.code}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { rooms: (rooms ?? []).length, roomsChanged, added, linked, errors };
}
