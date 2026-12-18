/**
 * Starting data for the global pool: career stats, photos and Cricsheet / Cricinfo
 * IDs by player name. The IPL import copies it into the database; screens read the
 * database. IPL, SMAT and other league numbers were counted from Cricsheet's
 * ball-by-ball files on 2026-12-12 (matched on surname, first name and state).
 */
import playerProfilesJson from "@/data/player-profiles.json";
import type { CareerStats } from "@/lib/domain/career-stats";

export interface StaticSmatInfo {
  team?: string;
  mat?: number;
  runs?: number;
  avg?: number;
  sr?: number;
  hs?: number;
  wkts?: number;
  econ?: number;
}

export interface StaticPlayerProfile extends CareerStats {
  imageUrl?: string;
  team?: string;
  iplTeam?: string;
  role?: string;
  country?: string;
  domesticTeam?: string;
  smat?: string | StaticSmatInfo | null;
  cricsheetId?: string;
  cricinfoId?: string;
  /** The name Cricsheet scorecards use, e.g. "RD Gaikwad". */
  scorecardName?: string;
}

const PROFILES = playerProfilesJson as Record<string, StaticPlayerProfile>;

const PLAYER_NAME_ALIASES: Record<string, string> = {
  "auqib nabi": "auqib nabi dar",
  "digvesh rathi": "digvesh singh rathi",
  "r sai kishore": "sai kishore",
  "ravisrinivasan sai kishore": "sai kishore",
  "rasikh dar": "rasikh salam dar",
  "raj angad bawa": "raj bawa",
  "allah mohammad ghazanfar": "am ghazanfar",
  "zak foulkes": "zakary foulkes",
  "ajay mandal": "ajay jadav mandal",
  "pravin dubey": "praveen dubey",
  "yudhvir charak": "yudhvir singh charak",
  "yudhvir singh": "yudhvir singh charak",
  "onkar tarmale": "onkar tukaram tarmale",
  "mohammed izhar": "mohammed salahuddin izhar",
  "akash singh": "akash maharaj singh",
  "phil salt": "philip salt",
  "mitchell santner": "mitch santner",
  "mohammed shami": "mohammad shami",
  "t natarajan": "thangarasu natarajan",
  "smaran ravichandran": "ravichandran smaran",
  "aman rao perala": "aman rao",
  "emanjot singh chahal": "emanjot chahal",
};

export function normalizePlayerName(name: string): string {
  const normalized = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
  return PLAYER_NAME_ALIASES[normalized] ?? normalized;
}

export function getStaticPlayerProfile(name: string | null | undefined): StaticPlayerProfile | null {
  if (!name) return null;
  const rawKey = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
  return PROFILES[rawKey] ?? PROFILES[normalizePlayerName(name)] ?? null;
}

export function careerOf(profile: StaticPlayerProfile | null): CareerStats | null {
  if (!profile?.mat) return null;
  const { statScope = "IPL", mat, runs, avg, sr, hs, wkts, econ } = profile;
  return { statScope, mat, runs, avg, sr, hs, wkts, econ };
}
