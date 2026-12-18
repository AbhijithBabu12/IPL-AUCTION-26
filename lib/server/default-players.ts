import defaultPlayerPoolJson from "@/data/default-player-pool.json";

export interface DefaultPoolPlayer {
  name: string;
  role: string;
  position: string;
  iplTeam: string;
  basePrice: number;
  sourceSheet: string;
}

export const DEFAULT_PLAYER_POOL = defaultPlayerPoolJson as DefaultPoolPlayer[];

const BASE_PRICE_BY_NAME = new Map<string, number>(
  DEFAULT_PLAYER_POOL.map((p) => [p.name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim(), p.basePrice]),
);

export function getDefaultBasePrice(name: string): number | null {
  const key = name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return BASE_PRICE_BY_NAME.get(key) ?? null;
}
