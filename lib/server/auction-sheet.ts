/**
 * The room's Excel file, and the reader for the offline auction upload.
 * "Players": player names and IDs, plus the two columns an offline auction
 * fills in (Sold To, Sold Price). "Teams": team names and short codes.
 * "Team Members": who each team has, for reading only; the upload ignores it.
 * Photos, prices and stats are in the superadmin's export (pool-workbook.ts).
 */
import * as XLSX from "xlsx";

const PLAYER_ID = "Player ID";
const SOLD_TO = "Sold To";
const SOLD_PRICE = "Sold Price (Rs.L)";

export interface SheetLot {
  name: string;
  catalog_player_id: string | null;
  status: string;
  current_team_id: string | null;
  sold_price: number | null;
}

const lakhs = (rupees: number | null | undefined) => (rupees == null ? "" : Math.round(rupees / 1_000) / 100);

export function buildAuctionSheet(
  lots: SheetLot[],
  teams: Array<{ id: string; name: string; short_code: string }>,
  /** Pool player → universal player ID. */
  uids: Map<string, string>,
): Buffer {
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const players = lots.map((lot, i) => {
    const id = (lot.catalog_player_id && uids.get(lot.catalog_player_id)) || "";
    const sold = lot.status === "SOLD" && lot.current_team_id ? teamName.get(lot.current_team_id) : undefined;
    return [i + 1, lot.name, id, sold ?? "", sold ? lakhs(lot.sold_price) : ""] as const;
  });
  const members = teams.flatMap((team) =>
    players.filter((p) => p[3] === team.name).map(([, name, id, , price]) => [team.name, name, id, price]),
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["#", "Player", PLAYER_ID, SOLD_TO, SOLD_PRICE],
      ...players.map((p) => [...p]),
    ]),
    "Players",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["Team", "Short Code"], ...teams.map((t) => [t.name, t.short_code])]),
    "Teams",
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Team", "Player", PLAYER_ID, "Price (Rs.L)"], ...members]), "Team Members");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** A Sold Price cell in rupees. Numbers are lakhs; "2 Cr" and "50 L" also work. Empty → null, unreadable → NaN. */
export function soldPriceCell(raw: unknown): number | null {
  if (raw == null || String(raw).trim() === "") return null;
  if (typeof raw === "number") return raw >= 0 ? Math.round(raw * 100_000) : NaN;
  const value = String(raw).replace(/₹|rs\.?|,|\s/gi, "").toUpperCase();
  const amount = Number(value.replace(/(CR|L)$/, ""));
  if (!value || !Number.isFinite(amount) || amount < 0) return NaN;
  return Math.round(amount * (value.endsWith("CR") ? 10_000_000 : 100_000));
}

export interface SheetSale {
  playerId: string;
  name: string;
  soldTo: string;
  price: number | null;
}

/** The rows with a Sold To team, and the Teams sheet. Null when the file is not a player list. */
export function readAuctionSheet(data: ArrayBuffer) {
  const wb = XLSX.read(new Uint8Array(data), { type: "array" });
  const find = (name: string) => wb.SheetNames.find((n) => n.trim().toLowerCase() === name);
  const sheetName = find("players");
  if (!sheetName) return null;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]!, { defval: "" });
  const cell = (row: Record<string, unknown>, column: string) =>
    Object.entries(row).find(([key]) => key.trim().toLowerCase() === column.toLowerCase())?.[1] ?? "";
  const header = rows[0] ? Object.keys(rows[0]).map((k) => k.trim().toLowerCase()) : [];
  if (!header.includes("player") || !header.includes(SOLD_TO.toLowerCase())) return null;

  const sales: SheetSale[] = rows
    .map((row) => ({
      playerId: String(cell(row, PLAYER_ID)).trim(),
      name: String(cell(row, "Player")).trim(),
      soldTo: String(cell(row, SOLD_TO)).trim(),
      price: soldPriceCell(cell(row, SOLD_PRICE)),
    }))
    .filter((row) => row.soldTo);

  const teamsSheet = find("teams");
  const teams = teamsSheet
    ? XLSX.utils
        .sheet_to_json<Record<string, unknown>>(wb.Sheets[teamsSheet]!, { defval: "" })
        .map((row) => ({ name: String(cell(row, "Team")).trim(), shortCode: String(cell(row, "Short Code")).trim() }))
        .filter((team) => team.name)
    : [];
  return { sales, teams };
}
