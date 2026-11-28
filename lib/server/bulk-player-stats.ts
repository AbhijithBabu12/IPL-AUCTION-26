import { isMissingRpc } from "@/lib/server/rpc";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type PlayerStatsRow = {
  id: string;
  stats: Record<string, unknown>;
  /** Present (string or null) only when cricsheet_uuid must change. */
  cricsheet_uuid?: string | null;
};

const CHUNK_SIZE = 500;
const BATCH_SIZE = 20;

/**
 * Write many players' stats: one statement per 500 rows (migration 015), or
 * bounded parallel updates until that migration is applied. Returns the ids
 * that failed to write.
 */
export async function writePlayerStats(rows: PlayerStatsRow[]): Promise<Set<string>> {
  const admin = getSupabaseAdminClient();
  const failed = new Set<string>();

  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    const chunk = rows.slice(start, start + CHUNK_SIZE);
    const { error } = await admin.rpc("bulk_update_player_stats", {
      p_rows: chunk.map((row) => ({ ...row, set_uuid: row.cricsheet_uuid !== undefined })),
    });

    if (!error) continue;
    if (!isMissingRpc(error)) {
      console.error("[player-stats] bulk write failed", error.message);
      chunk.forEach((row) => failed.add(row.id));
      continue;
    }

    for (let i = 0; i < chunk.length; i += BATCH_SIZE) {
      await Promise.all(
        chunk.slice(i, i + BATCH_SIZE).map(async ({ id, ...values }) => {
          const result = await admin.from("players").update(values).eq("id", id);
          if (result.error) failed.add(id);
        }),
      );
    }
  }

  return failed;
}
