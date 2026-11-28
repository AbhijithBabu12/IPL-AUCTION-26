import type { AuctionState } from "@/lib/domain/types";

/**
 * The ONLY way the client merges an update (HTTP response, broadcast, realtime
 * row) into its auction state.
 *
 * The server owns `version`. Never derive one on the client (no `+ 1`): a client
 * one ahead of the server ignores every later poll and its auto-advance is
 * answered with `noop`, which left the auction stuck at 0s.
 */
export function mergeAuctionState(
  current: AuctionState,
  patch: Partial<AuctionState> & { version: number | undefined },
): AuctionState {
  if (typeof patch.version !== "number" || patch.version < current.version) {
    return current;
  }
  return { ...current, ...patch, version: patch.version };
}

/**
 * How long a browser waits after the timer ends before asking the server to
 * resolve the player. Admin tabs go first; the others only act if no state
 * change has arrived by then, so one expiry is not N identical requests.
 */
export function autoAdvanceDelayMs(
  msUntilExpiry: number,
  isAdmin: boolean,
  random: number = Math.random(),
) {
  const grace = Math.max(0, msUntilExpiry + 100);
  return isAdmin ? grace : grace + 1200 + Math.floor(random * 1500);
}
