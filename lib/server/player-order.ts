import { AppError } from "@/lib/domain/errors";
import { isMissingRpc } from "@/lib/server/rpc";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const BATCH_SIZE = 20;

/**
 * Place `players` (in the given order) into the order slots they already hold.
 */
export async function reorderPlayersSafely(
  roomId: string,
  players: Array<{ id: string; orderIndex: number }>,
) {
  if (players.length === 0) {
    return;
  }

  const admin = getSupabaseAdminClient();
  const { error: rpcError } = await admin.rpc("reorder_room_players", {
    p_room_id: roomId,
    p_player_ids: players.map((player) => player.id),
  });

  if (!rpcError) return;
  if (!isMissingRpc(rpcError)) {
    throw new AppError(rpcError.message, 500, "PLAYER_REORDER_FAILED");
  }

  // Fallback until migration 015 is applied. Two passes because
  // (room_id, order_index) is unique; bounded so 200 players do not open 200
  // connections at once.
  const sortedOrderIndexes = players
    .map((player) => player.orderIndex)
    .sort((left, right) => left - right);
  const tempOffset = Math.max(...sortedOrderIndexes, 0) + 10_000;

  for (const indexFor of [
    (index: number) => tempOffset + index + 1,
    (index: number) => sortedOrderIndexes[index],
  ]) {
    for (let start = 0; start < players.length; start += BATCH_SIZE) {
      const results = await Promise.all(
        players.slice(start, start + BATCH_SIZE).map((player, offset) =>
          admin
            .from("players")
            .update({ order_index: indexFor(start + offset) })
            .eq("id", player.id)
            .eq("room_id", roomId),
        ),
      );
      const failed = results.find((result) => result.error)?.error;
      if (failed) {
        throw new AppError(failed.message, 500, "PLAYER_REORDER_FAILED");
      }
    }
  }
}
