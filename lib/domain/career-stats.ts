/** Career numbers shown on the auction card, from the competition the player played most. */
export interface CareerStats {
  /** "IPL", "SMAT" (Syed Mushtaq Ali Trophy), "T20I", "BBL", … */
  statScope?: string;
  mat?: number;
  runs?: number;
  avg?: number;
  sr?: number;
  hs?: number;
  wkts?: number;
  econ?: number;
}

export function buildPlayerStatChips(
  role: string,
  profile: CareerStats | null | undefined,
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

/** The same numbers in one line for a list: "IPL · Mat 86 · Runs 1712 · Avg 23.5 · SR 131.3". A label never parts from its number. */
export function careerLine(role: string, career: CareerStats | null | undefined): string {
  const chips = buildPlayerStatChips(role, career);
  if (chips.length === 0) return "No career stats";
  return [career?.statScope ?? "IPL", ...chips.map((chip) => `${chip.label}\u00a0${chip.value}`)].join(" · ");
}
