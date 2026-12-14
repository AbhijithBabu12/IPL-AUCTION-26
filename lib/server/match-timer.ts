/**
 * The daily timer for match updates (migration 021): one pg_cron job in our own
 * database that calls GET /api/cron/player-stats. It is the only job that runs by
 * itself; imports, rebuilds and pushes run only when the superadmin clicks.
 */
import { AppError } from "@/lib/domain/errors";
import { cronToIst, istToCron } from "@/lib/domain/match-timer";
import { isMissingRpc } from "@/lib/server/rpc";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export interface MatchTimer {
  /** False when the database has no timer: migration 021 is missing, or it is not a Supabase database. */
  available: boolean;
  /** India time, "23:55". Null when the timer is off. */
  time: string | null;
}

export async function getMatchTimer(): Promise<MatchTimer> {
  const { data, error } = await getSupabaseAdminClient().rpc("get_match_timer", {});
  if (error) {
    if (isMissingRpc(error)) return { available: false, time: null };
    throw new AppError(error.message, 500, "TIMER_FETCH_FAILED");
  }
  const { available, cron } = data as { available: boolean; cron: string | null };
  // A schedule typed into the Supabase dashboard may not be daily: show it as it is.
  return { available, time: cron ? (cronToIst(cron) ?? cron) : null };
}

/** `time` is India time ("23:55"), or null to switch the timer off. */
export async function setMatchTimer(time: string | null, requestUrl: string): Promise<MatchTimer> {
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const site = production ? `https://${production}` : new URL(requestUrl).origin;
  const secret = process.env.CRON_SECRET;
  if (time && !secret) {
    throw new AppError("Set CRON_SECRET in the site's environment first. The timer uses it to sign in.", 400, "CRON_SECRET_MISSING");
  }
  if (time && !site.startsWith("https://")) {
    throw new AppError("Set the timer on the live site. The database cannot call a site on your own computer.", 400, "TIMER_NEEDS_LIVE_SITE");
  }

  const { error } = await getSupabaseAdminClient().rpc("set_match_timer", {
    p_cron: time ? istToCron(time) : null,
    p_url: time ? `${site}/api/cron/player-stats` : null,
    p_secret: time ? secret : null,
  });
  if (error) {
    throw isMissingRpc(error)
      ? new AppError("The database needs an update (migration 021) before the timer can be set.", 400, "DB_UPDATE_NEEDED")
      : new AppError(error.message, 500, "TIMER_SAVE_FAILED");
  }
  return getMatchTimer();
}
