/**
 * GET   /api/admin/player-pool/settings — season, timer and the last match updates
 * PATCH /api/admin/player-pool/settings — { season?: "2027", matchTimer?: "23:55" | null }
 *
 * Superadmin only. New rooms and the match updates use the season. matchTimer is the
 * India time of the daily match update; null switches the timer off.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { getRecentStatsRuns } from "@/lib/server/global-stats";
import { getMatchTimer, setMatchTimer } from "@/lib/server/match-timer";
import { getPoolSettings, updatePoolSettings } from "@/lib/server/player-pool";

export const dynamic = "force-dynamic";

const schema = z.object({
  season: z.string().trim().regex(/^\d{4}$/, "Season must be a year.").optional(),
  matchTimer: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 23:55.").nullable().optional(),
});

export async function GET() {
  try {
    await requireSuperAdmin();
    const [settings, timer, runs] = await Promise.all([getPoolSettings(), getMatchTimer(), getRecentStatsRuns()]);
    return NextResponse.json({
      ok: true,
      season: settings.season,
      timer,
      runs,
      apiConfigured: Boolean(process.env.RAPIDAPI_KEY || process.env.RAPIDAPI_KEY_2),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await requireSuperAdmin();
    const { season, matchTimer } = schema.parse(await request.json().catch(() => ({})));
    if (season) await updatePoolSettings({ season });
    if (matchTimer !== undefined) await setMatchTimer(matchTimer, request.url);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
