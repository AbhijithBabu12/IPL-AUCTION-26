/**
 * The auction feed of iplt20.com: the JSON the official IPL site's own auction
 * pages load. It is not a published API and can change without notice.
 * Shapes checked against real replies on 2026-12-10 (season 2027):
 *   /{season}/teams             → { data: { teams: [{ shortName: "CSK" }] } }
 *   /{season}/squad?team=CSK    → { data: { players: [{ id, displayName, nationality, role, capped, squadStatus }] } }
 *   /{season}/to-be-auctioned   → { data: { players: [{ id, displayName, nationality, role, capped, basePrice, status }] } }
 * basePrice is in crore (0.3 = ₹30 L). A released or traded player also has
 * previousTeam: { shortName: "RR" } (checked 2026-12-14: 63 of 282 in the auction, 16 in squads).
 */

const BASE = "https://www.iplt20.com/api/bff/auction";

export interface IplFeedPlayer {
  /** The player's ID on iplt20.com; empty when the feed also gave it to another player. */
  iplId: string;
  name: string;
  role: string;
  nationality: string | null;
  capped: boolean;
  /** Team code for squad players; null for players still to be auctioned. */
  team: string | null;
  /** Team code of the season before, for a player who was released or traded. */
  formerTeam: string | null;
  /** Official auction base price in rupees; null for squad players. */
  basePrice: number | null;
}

interface FeedPlayer {
  id?: unknown;
  displayName?: unknown;
  nationality?: unknown;
  role?: unknown;
  capped?: unknown;
  basePrice?: unknown;
  status?: unknown;
  previousTeam?: { shortName?: unknown } | null;
}

async function feed<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`IPL feed ${path}: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: T };
  if (!body?.data) throw new Error(`IPL feed ${path}: no data`);
  return body.data;
}

function toPlayer(p: FeedPlayer, team: string | null): IplFeedPlayer | null {
  const iplId = p.id == null ? "" : String(p.id).trim();
  const name = typeof p.displayName === "string" ? p.displayName.trim() : "";
  if (!iplId || !name) return null;
  const crore = typeof p.basePrice === "number" ? p.basePrice : 0;
  return {
    iplId,
    name,
    role: typeof p.role === "string" ? p.role : "",
    nationality: typeof p.nationality === "string" && p.nationality.trim() ? p.nationality.trim() : null,
    capped: p.capped === true,
    team,
    formerTeam: typeof p.previousTeam?.shortName === "string" ? p.previousTeam.shortName : null,
    basePrice: team === null && crore > 0 ? Math.round(crore * 10_000_000) : null,
  };
}

const isPlayer = (p: IplFeedPlayer | null): p is IplFeedPlayer => p !== null;

/** Every squad player and every player still to be auctioned. 12 requests, no key. */
export async function fetchIplSeasonPlayers(season: string) {
  const { teams } = await feed<{ teams?: Array<{ shortName?: unknown }> }>(`/${season}/teams`);
  const codes = (teams ?? []).map((t) => (typeof t.shortName === "string" ? t.shortName : "")).filter(Boolean);
  if (codes.length === 0) throw new Error(`The IPL feed has no teams for ${season}.`);

  const squads = await Promise.all(
    codes.map(async (code) => {
      const { players } = await feed<{ players?: FeedPlayer[] }>(`/${season}/squad?team=${encodeURIComponent(code)}`);
      return (players ?? []).map((p) => toPlayer(p, code));
    }),
  );
  const squad = squads.flat().filter(isPlayer);

  // After the auction, sold players move to squads and unsold ones leave this list.
  // An ID in a squad and in the auction list is one player when the names agree (the squad
  // wins). Otherwise the feed is wrong (2027: ID 238 is Sai Sudharsan in GT's squad and Aman
  // Bhadoriya in the auction list): keep the auction player, without the ID.
  const squadNames = new Map(squad.map((p) => [p.iplId, p.name.toLowerCase()]));
  const { players } = await feed<{ players?: FeedPlayer[] }>(`/${season}/to-be-auctioned`);
  const auction = (players ?? [])
    .filter((p) => p.status === undefined || p.status === "to_be_auctioned")
    .map((p) => toPlayer(p, null))
    .filter(isPlayer)
    .flatMap((p) => {
      const squadName = squadNames.get(p.iplId);
      if (squadName === undefined) return [p];
      return squadName === p.name.toLowerCase() ? [] : [{ ...p, iplId: "" }];
    });

  return { squad, auction };
}
