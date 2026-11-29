// Are two stored score rows the same physical match? A date can hold two matches,
// so the date alone never proves it. Cricsheet rows carry no team names, and the
// sources write names differently ("V Kohli" / "Virat Kohli"), so players are
// compared by first initial + surname.

export type MatchRow = {
  match_id: string;
  player_stats?: unknown;
  calculated_points?: unknown;
};

function playerKeys(row: MatchRow): Set<string> {
  const source = [row.calculated_points, row.player_stats].find(
    (value) => value && typeof value === "object" && Object.keys(value).length > 0,
  );
  return new Set(
    Object.keys((source as object | undefined) ?? {}).map((name) => {
      const parts = name.toLowerCase().replace(/\./g, "").trim().split(/\s+/);
      return `${parts[0]?.[0] ?? ""} ${parts.at(-1) ?? ""}`;
    }),
  );
}

/** Same ID, or at least half of the smaller side's players in common. */
export function isSameMatch(a: MatchRow, b: MatchRow): boolean {
  if (a.match_id === b.match_id) return true;
  const left = playerKeys(a);
  const right = playerKeys(b);
  const smaller = Math.min(left.size, right.size);
  if (smaller === 0) return false; // nothing to compare: never assume a duplicate
  const shared = [...left].filter((key) => right.has(key)).length;
  return shared * 2 >= smaller;
}

/** Split one date's rows into one group per physical match. */
export function groupByMatch<T extends MatchRow>(rows: T[]): T[][] {
  const groups: T[][] = [];
  for (const row of rows) {
    const group = groups.find((members) => members.some((member) => isSameMatch(member, row)));
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups;
}
