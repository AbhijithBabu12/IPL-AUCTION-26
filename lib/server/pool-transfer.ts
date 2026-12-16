/**
 * Moves the global player pool between two databases: the superadmin's Excel
 * export carries these records, and the import of another installation reads
 * them. The universal player ID is what makes the two pools match afterwards.
 * The photos are pictures in the same file; they arrive after the records
 * (POST /api/admin/player-pool/photos). Each record also carries the public
 * address its photo came from (photoLink), never an address in our storage.
 */
import { z } from "zod";

import { AppError } from "@/lib/domain/errors";
import { isStoredPhoto } from "@/lib/server/player-photos";
import { getPoolSettings, listCatalog, requirePoolSchema, updatePoolSettings, type CatalogPlayer } from "@/lib/server/player-pool";
import { normalizeName } from "@/lib/server/score-push";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const text = z.string().trim().max(300).nullable();
const numbers = z.record(z.unknown());

export const poolRecordSchema = z.object({
  uid: z.string().regex(/^PL-[0-9A-F]{8}$/),
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(60),
  iplTeam: text,
  /** Not in files made before 14 December 2026. */
  formerTeam: text.optional(),
  nationality: text,
  basePrice: z.number().int().min(0).max(1_000_000_000).nullable(),
  cricbuzzImageId: text,
  /** The public source of the photo. Not in files made before 16 December 2026. */
  photoLink: z.string().trim().max(500).regex(/^https:\/\/\S+$/).nullable().optional(),
  aliases: z.array(z.string().max(120)).max(20),
  battingStyle: text,
  bowlingStyle: text,
  providerIds: z.record(z.string().max(80)),
  career: z.record(z.union([z.string().max(40), z.number()])).nullable(),
  isActive: z.boolean(),
  source: z.string().max(40),
  seasons: z.record(z.object({ stats: numbers, delta: numbers.optional() })),
});

export const poolTransferSchema = z.object({
  settings: z.object({
    season: z.string().regex(/^\d{4}$/),
    cricbuzzSeriesId: text,
    seasonStart: text,
    seasonEnd: text,
  }),
  players: z.array(poolRecordSchema).min(1).max(5000),
});
export type PoolTransfer = z.infer<typeof poolTransferSchema>;

function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new AppError(error.message, 500, "DB_QUERY_FAILED");
  return data;
}

/** Everything another installation needs to have the same players. */
export async function readPoolTransfer(): Promise<{ transfer: PoolTransfer; players: CatalogPlayer[] }> {
  const admin = getSupabaseAdminClient();
  const [players, settings, stats, deltas] = await Promise.all([
    listCatalog(),
    getPoolSettings(),
    admin.from("player_season_stats").select("player_id, season, stats").then(must),
    admin.from("player_stat_adjustments").select("player_id, season, delta").then(must),
  ]);
  const seasons = new Map<string, PoolTransfer["players"][number]["seasons"]>();
  for (const row of stats ?? []) {
    const id = String(row.player_id);
    seasons.set(id, { ...seasons.get(id), [String(row.season)]: { stats: (row.stats ?? {}) as Record<string, unknown> } });
  }
  for (const row of deltas ?? []) {
    const id = String(row.player_id), season = String(row.season);
    const own = seasons.get(id) ?? {};
    seasons.set(id, { ...own, [season]: { stats: own[season]?.stats ?? {}, delta: (row.delta ?? {}) as Record<string, unknown> } });
  }
  return {
    players,
    transfer: {
      settings: {
        season: settings.season,
        cricbuzzSeriesId: settings.cricbuzzSeriesId,
        seasonStart: settings.seasonStart,
        seasonEnd: settings.seasonEnd,
      },
      players: players.map((p) => ({
        uid: p.uid, name: p.name, role: p.role, iplTeam: p.iplTeam, formerTeam: p.formerTeam, nationality: p.nationality, basePrice: p.basePrice,
        cricbuzzImageId: p.cricbuzzImageId, photoLink: p.photoLink, aliases: p.aliases, battingStyle: p.battingStyle,
        bowlingStyle: p.bowlingStyle, providerIds: p.providerIds, career: p.career as Record<string, string | number> | null,
        isActive: p.isActive, source: p.source, seasons: seasons.get(p.id) ?? {},
      })),
    },
  };
}

/**
 * Make this pool match the file. A player is recognised by universal ID, then by
 * a shared provider ID, then by a unique name, and then takes the file's universal
 * ID. Players only this pool has are kept. A photo in our own storage stays until
 * the file's photo replaces it; a link to another website is dropped.
 */
export async function importPoolTransfer({ settings, players }: PoolTransfer) {
  await requirePoolSchema();
  const admin = getSupabaseAdminClient();
  const existing = await listCatalog();
  const byUid = new Map(existing.map((p) => [p.uid, p]));
  const byProvider = new Map(existing.flatMap((p) => Object.entries(p.providerIds).map(([k, v]) => [`${k}:${v}`, p] as const)));
  const byName = new Map<string, CatalogPlayer[]>();
  for (const p of existing) byName.set(normalizeName(p.name), [...(byName.get(normalizeName(p.name)) ?? []), p]);

  // Two passes: exact IDs claim their row before names are tried.
  const matched = new Map<number, CatalogPlayer>();
  const taken = new Set<string>();
  const claim = (i: number, p: CatalogPlayer | undefined) => {
    if (!p || matched.has(i) || taken.has(p.id)) return;
    matched.set(i, p);
    taken.add(p.id);
  };
  players.forEach((r, i) => claim(i, byUid.get(r.uid)));
  players.forEach((r, i) => Object.entries(r.providerIds).forEach(([k, v]) => claim(i, byProvider.get(`${k}:${v}`))));
  players.forEach((r, i) => {
    const same = byName.get(normalizeName(r.name)) ?? [];
    if (same.length === 1) claim(i, same[0]);
  });

  const toRow = (r: PoolTransfer["players"][number]) => ({
    player_uid: r.uid, name: r.name, role: r.role, ipl_team: r.iplTeam, former_team: r.formerTeam ?? null, nationality: r.nationality, base_price: r.basePrice,
    cricbuzz_image_id: r.cricbuzzImageId, aliases: r.aliases, batting_style: r.battingStyle,
    bowling_style: r.bowlingStyle, provider_ids: r.providerIds, career_stats: r.career, is_active: r.isActive, source: r.source,
  });
  const updates = players.flatMap((r, i) => {
    const old = matched.get(i);
    // A file made before photoLink existed keeps the link this pool has.
    return old ? [{ id: old.id, ...toRow(r), photo_url: isStoredPhoto(old.photoUrl) ? old.photoUrl : null, photo_link: r.photoLink === undefined ? old.photoLink : r.photoLink }] : [];
  });
  const inserts = players.filter((_, i) => !matched.has(i)).map((r) => ({ ...toRow(r), photo_link: r.photoLink ?? null }));
  // A corrected ID can move from one player to another (Cricbuzz 8257 did). An ID belongs to one
  // player only, so the old owner must lose it before the new owner is saved.
  const moved = players.flatMap((r, i) =>
    Object.entries(matched.get(i)?.providerIds ?? {}).some(([k, v]) => r.providerIds[k] !== v) ? [matched.get(i)!.id] : [],
  );
  if (moved.length) must(await admin.from("player_catalog").update({ provider_ids: {} }).in("id", moved));
  if (updates.length) must(await admin.from("player_catalog").upsert(updates, { onConflict: "id" }));
  if (inserts.length) must(await admin.from("player_catalog").insert(inserts));

  const ids = new Map((await listCatalog()).map((p) => [p.uid, p.id]));
  const seasonRows = players.flatMap((r) =>
    Object.entries(r.seasons).map(([season, s]) => ({ player_id: ids.get(r.uid)!, season, ...s })),
  );
  if (seasonRows.length) {
    must(await admin.from("player_season_stats").upsert(
      seasonRows.map(({ player_id, season, stats }) => ({ player_id, season, stats })), { onConflict: "player_id,season" }));
  }
  const deltaRows = seasonRows.filter((r) => r.delta);
  if (deltaRows.length) {
    must(await admin.from("player_stat_adjustments").upsert(
      deltaRows.map(({ player_id, season, delta }) => ({ player_id, season, delta })), { onConflict: "player_id,season" }));
  }
  await updatePoolSettings(settings);

  return { season: settings.season, added: inserts.length, updated: updates.length, onlyHere: existing.length - updates.length };
}
