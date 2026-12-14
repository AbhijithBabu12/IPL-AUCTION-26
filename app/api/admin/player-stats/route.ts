/**
 * GET   /api/admin/player-stats — every pool player with this season's stats and points
 * PATCH /api/admin/player-stats — score correction: { playerId, stats }
 *
 * Superadmin only. A correction belongs to the pool player, so it is the same in every
 * room and survives a rebuild. No room is named here: the superadmin cannot look into
 * one room or change one room.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/domain/errors";
import { scorePlayer } from "@/lib/domain/scoring";
import type { Player } from "@/lib/domain/types";
import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { correctSeasonStats } from "@/lib/server/global-stats";
import { getPoolSettings, listCatalog } from "@/lib/server/player-pool";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    await requireSuperAdmin();
    const { season } = await getPoolSettings();
    const [pool, rows] = await Promise.all([
      listCatalog(),
      getSupabaseAdminClient().from("player_season_stats").select("player_id, stats").eq("season", season),
    ]);
    if (rows.error) throw new AppError(rows.error.message, 500, "DB_QUERY_FAILED");
    const statsById = new Map((rows.data ?? []).map((row) => [String(row.player_id), (row.stats ?? {}) as Record<string, unknown>]));
    const players = pool.map((p) => {
      const stats = statsById.get(p.id) ?? {};
      return { id: p.id, uid: p.uid, name: p.name, role: p.role, stats, totalPoints: scorePlayer({ role: p.role, stats } as unknown as Player) };
    });
    return NextResponse.json({ ok: true, season, players });
  } catch (error) {
    return handleRouteError(error);
  }
}

const correctionSchema = z.object({
  playerId: z.string().uuid(),
  stats: z.record(z.number()),
});

export async function PATCH(request: Request) {
  try {
    await requireSuperAdmin();
    const { playerId, stats } = correctionSchema.parse(await request.json().catch(() => ({})));
    if (!(await listCatalog()).some((p) => p.id === playerId)) throw new AppError("This player is not in the pool.", 404, "PLAYER_NOT_FOUND");
    const { season } = await getPoolSettings();
    const result = await correctSeasonStats(playerId, season, stats);
    return NextResponse.json({ ok: true, roomsUpdated: result.roomsUpdated });
  } catch (error) {
    return handleRouteError(error);
  }
}
