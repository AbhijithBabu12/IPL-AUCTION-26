import playerProfilesJson from "@/data/player-profiles.json";

export interface StaticPlayerProfile {
  imageUrl?: string;
  mat?: number;
  runs?: number;
  avg?: number;
  sr?: number;
  hs?: number;
  wkts?: number;
  econ?: number;
}

const PROFILES = playerProfilesJson as Record<string, StaticPlayerProfile>;

function normalizePlayerName(name: string): string {
  return name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
}

export function getStaticPlayerProfile(name: string | null | undefined): StaticPlayerProfile | null {
  if (!name) return null;
  return PROFILES[normalizePlayerName(name)] ?? null;
}

export function buildPlayerStatChips(
  role: string,
  profile: StaticPlayerProfile | null,
): Array<{ label: string; value: string }> {
  if (!profile || !profile.mat) return [];

  const chips: Array<{ label: string; value: string }> = [
    { label: "Mat", value: String(profile.mat) },
  ];
  const r = role.toLowerCase();
  const isBowler = r.includes("bowl") && !r.includes("all");
  const isAllRounder = r.includes("all");

  if (isBowler) {
    if (profile.wkts !== undefined) chips.push({ label: "Wkts", value: String(profile.wkts) });
    if (profile.econ !== undefined) chips.push({ label: "Econ", value: String(profile.econ) });
    if (profile.runs !== undefined && profile.runs >= 100) {
      chips.push({ label: "Runs", value: String(profile.runs) });
    }
  } else if (isAllRounder) {
    if (profile.runs !== undefined) chips.push({ label: "Runs", value: String(profile.runs) });
    if (profile.sr !== undefined) chips.push({ label: "SR", value: String(profile.sr) });
    if (profile.wkts !== undefined) chips.push({ label: "Wkts", value: String(profile.wkts) });
    if (profile.econ !== undefined) chips.push({ label: "Econ", value: String(profile.econ) });
  } else {
    if (profile.runs !== undefined) chips.push({ label: "Runs", value: String(profile.runs) });
    if (profile.avg !== undefined) chips.push({ label: "Avg", value: String(profile.avg) });
    if (profile.sr !== undefined) chips.push({ label: "SR", value: String(profile.sr) });
    if (profile.hs !== undefined) chips.push({ label: "HS", value: String(profile.hs) });
  }

  return chips;
}
