/**
 * POST /api/admin/player-pool/import  { season: "2027" }
 *
 * Superadmin only. Loads the season's IPL squads and auction list from the
 * official IPL site into the pool, with former teams, and with Cricbuzz IDs and
 * photos where Cricbuzz has them (about 25 Cricbuzz calls plus one per capped
 * auction player not in a squad, cached). Photos are copied into our storage. Run
 * it again after the IPL auction to move bought players to their teams.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { importIplSeasonPool } from "@/lib/server/player-pool";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  season: z.string().trim().regex(/^\d{4}$/, "Season must be a year."),
});

export async function POST(request: Request) {
  try {
    await requireSuperAdmin();
    const { season } = bodySchema.parse(await request.json().catch(() => ({})));
    const result = await importIplSeasonPool(season);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return handleRouteError(error);
  }
}
