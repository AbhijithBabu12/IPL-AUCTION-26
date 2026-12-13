/**
 * Valid, unique Excel worksheet names, in the order given. Excel forbids
 * \ / ? * [ ] :, a leading or trailing apostrophe, the name "History", more than
 * 31 characters, and two names that differ only in letter case.
 */
export function excelSheetNames(names: string[], reserved: string[] = []): string[] {
  const taken = new Set(reserved.map((name) => name.toLowerCase()));

  return names.map((name) => {
    let base = name.replace(/[\\/?*[\]:]/g, "").slice(0, 31).replace(/^['\s]+|['\s]+$/g, "") || "Team";
    if (base.toLowerCase() === "history") base = "History team";

    let candidate = base;
    for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) {
      const suffix = ` ${n}`;
      candidate = base.slice(0, 31 - suffix.length) + suffix;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

/** The sheet of the superadmin's pool export that the pool import reads. */
export const POOL_DATA_SHEET = "System Data";
