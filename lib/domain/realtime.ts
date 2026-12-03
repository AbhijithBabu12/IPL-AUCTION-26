import type { AuctionState } from "@/lib/domain/types";

export const ROOM_EVENTS = {
  newBid: "NEW_BID",
  playerSold: "PLAYER_SOLD",
  playerUnsold: "PLAYER_UNSOLD",
  auctionStarted: "AUCTION_STARTED",
  auctionPaused: "AUCTION_PAUSED",
  auctionResumed: "AUCTION_RESUMED",
  roundChanged: "ROUND_CHANGED",
  tradeExecuted: "TRADE_EXECUTED",
  emoji: "EMOJI_REACTION",
  chatMessage: "CHAT_MESSAGE",
} as const;

export function getRoomChannelName(roomCode: string) {
  return `room:${roomCode}`;
}

// ── Live auction socket ─────────────────────────────────────────────────────

/** A bid, as sent to other screens (Supabase broadcast and live socket). */
export interface LiveBid {
  playerId: string;
  teamId: string;
  amount: number;
  expiresAt: string;
  timerSeconds: number;
  version: number;
}

/** A closed lot, as sent to other screens. Same keys as the advance response. */
export interface LiveSale {
  phase: string;
  round: number;
  playerId: string | null;
  previousPlayerId: string | null;
  previousPlayerStatus: "SOLD" | "UNSOLD" | null;
  winningTeamId: string | null;
  winningBid: number | null;
  expiresAt: string | null;
  version: number;
}

export type LiveEvent =
  | { type: "bid"; bid: LiveBid }
  | { type: "sale"; sale: LiveSale }
  /** resync: players or squads changed too, so screens reload the snapshot. */
  | { type: "state"; state: AuctionState; resync?: boolean }
  | { type: "changed" };

export const LIVE_COMMANDS = ["bid", "skip", "advance", "pause", "resume", "endRound", "nextRound"] as const;
export type LiveCommand = (typeof LIVE_COMMANDS)[number];
