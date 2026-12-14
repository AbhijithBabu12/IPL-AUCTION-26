/** The match update timer runs once a day. The database keeps it in UTC; the admin sees India time (UTC+5:30). */
const IST_OFFSET = 330;
const DAY = 24 * 60;

const two = (n: number) => String(n).padStart(2, "0");

/** "00:15" in India → "45 18 * * *". */
export function istToCron(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const utc = (hours! * 60 + minutes! - IST_OFFSET + DAY) % DAY;
  return `${utc % 60} ${Math.floor(utc / 60)} * * *`;
}

/** "45 18 * * *" → "00:15". Null for a schedule that is not once a day. */
export function cronToIst(cron: string): string | null {
  const daily = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(cron.trim());
  if (!daily) return null;
  const ist = (Number(daily[2]) * 60 + Number(daily[1]) + IST_OFFSET) % DAY;
  return `${two(Math.floor(ist / 60))}:${two(ist % 60)}`;
}
