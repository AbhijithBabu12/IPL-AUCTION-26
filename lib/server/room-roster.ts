import { AppError } from "@/lib/domain/errors";
import { isMissingRpc } from "@/lib/server/rpc";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type RosterTeam = {
  name: string;
  short_code: string;
  purse_remaining: number;
  squad_limit: number;
};

export type RosterPlayer = {
  name: string;
  role: string;
  base_price: number;
  status: "AVAILABLE" | "SOLD";
  stats: Record<string, unknown> | null;
  order_index: number;
  team_name: string | null;
  sold_price: number | null;
  /** Kept by migration 019; ignored by older databases. */
  nationality?: string | null;
  catalog_player_id?: string | null;
};

/**
 * Replace every team and player of a room, all or nothing (migration 017).
 * There is deliberately no multi-request fallback: that is what could leave a
 * room empty.
 */
export async function replaceRoomRoster(
  roomId: string,
  teams: RosterTeam[],
  players: RosterPlayer[],
  next?: { phase: "WAITING" | "COMPLETED"; event: string },
) {
  const { data, error } = await getSupabaseAdminClient().rpc("replace_room_roster", {
    p_room_id: roomId,
    p_teams: teams,
    p_players: players,
    p_phase: next?.phase ?? null,
    p_event: next?.event ?? null,
  });

  if (error) {
    if (isMissingRpc(error)) {
      throw new AppError(
        "The database needs an update (migration 017) before this can run. Nothing was changed.",
        400,
        "DB_UPDATE_NEEDED",
      );
    }
    console.error("[replace_room_roster]", error.message);
    throw new AppError(
      "The new teams and players could not be saved. Nothing was changed.",
      400,
      "ROSTER_NOT_REPLACED",
    );
  }

  return data as { teams: number; players: number; squad: number };
}
