/**
 * The room's Excel file, and the reader for both the offline auction upload
 * and premade retention + unsold multi-sheet Excel workbooks.
 */
import * as XLSX from "xlsx";

import { normalizeRole } from "@/lib/server/player-pool";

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
  /** Pool player -> universal player ID. */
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

/** A Sold Price cell in rupees. Numbers are lakhs; "2 Cr" and "50 L" also work. Empty -> null, unreadable -> NaN. */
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
  role?: string;
  iplTeam?: string;
  soldTo: string;
  price: number | null;
}

export interface SheetUnsoldPlayer {
  name: string;
  role: string;
  iplTeam: string;
  basePrice: number | null;
}

export interface ParsedAuctionSheet {
  format: "room-sheet" | "multi-sheet";
  sales: SheetSale[];
  unsold: SheetUnsoldPlayer[];
  teams: Array<{ name: string; shortCode: string }>;
}

const SUMMARY_ROW_NAMES = new Set([
  "REMAINING PURSE",
  "TOTAL",
  "TOTAL SPENT",
  "PURSE REMAINING",
  "SQUAD COUNT",
]);

function readCell(row: Record<string, unknown>, ...columns: string[]): unknown {
  for (const col of columns) {
    const match = Object.entries(row).find(([key]) => key.trim().toLowerCase() === col.toLowerCase());
    if (match && match[1] !== undefined && String(match[1]).trim() !== "") return match[1];
  }
  return "";
}

function isSummaryPlayer(name: string): boolean {
  const upper = name.trim().toUpperCase();
  return !upper || SUMMARY_ROW_NAMES.has(upper) || upper.startsWith("REMAINING PURSE");
}

function isUnsoldSheetName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower === "unsold players" || lower === "unsold" || lower === "auction pool" || lower === "available players";
}

function isMetaSheetName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower === "teams" || lower === "team members" || lower === "summary" || lower === "standings";
}

/**
 * Reads either:
 * 1) The room's own exported Excel ("Players" sheet with "Sold To" and "Sold Price (Rs.L)"), OR
 * 2) A premade multi-sheet retention + unsold workbook (team sheets + optional "Unsold Players" sheet).
 */
export function readAuctionSheet(data: ArrayBuffer): ParsedAuctionSheet | null {
  const wb = XLSX.read(new Uint8Array(data), { type: "array" });
  const find = (name: string) => wb.SheetNames.find((n) => n.trim().toLowerCase() === name);

  // Format 1: Exported room sheet ("Players" + optional "Teams")
  const playersSheetName = find("players");
  if (playersSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[playersSheetName]!, { defval: "" });
    const header = rows[0] ? Object.keys(rows[0]).map((k) => k.trim().toLowerCase()) : [];
    if (header.includes("player") && header.includes(SOLD_TO.toLowerCase())) {
      const sales: SheetSale[] = rows
        .map((row) => ({
          playerId: String(readCell(row, PLAYER_ID)).trim(),
          name: String(readCell(row, "Player")).trim(),
          soldTo: String(readCell(row, SOLD_TO)).trim(),
          price: soldPriceCell(readCell(row, SOLD_PRICE, "Sold Price", "Price (Rs.L)", "Price")),
        }))
        .filter((row) => row.soldTo && !isSummaryPlayer(row.name));

      const teamsSheet = find("teams");
      const teams = teamsSheet
        ? XLSX.utils
            .sheet_to_json<Record<string, unknown>>(wb.Sheets[teamsSheet]!, { defval: "" })
            .map((row) => ({
              name: String(readCell(row, "Team")).trim(),
              shortCode: String(readCell(row, "Short Code")).trim(),
            }))
            .filter((team) => team.name)
        : [];
      return { format: "room-sheet", sales, unsold: [], teams };
    }
  }

  // Format 2: Premade multi-sheet retention + unsold Excel workbook
  const sales: SheetSale[] = [];
  const unsold: SheetUnsoldPlayer[] = [];
  const teams: Array<{ name: string; shortCode: string }> = [];
  let recognizedAnySheet = false;

  for (const sheetName of wb.SheetNames) {
    if (isMetaSheetName(sheetName)) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]!, { defval: "" });
    const headerKeys = new Set(
      rows.flatMap((r) => Object.keys(r)).map((k) => k.trim().toLowerCase()),
    );
    if (!headerKeys.has("player")) continue;

    if (isUnsoldSheetName(sheetName)) {
      recognizedAnySheet = true;
      for (const row of rows) {
        const name = String(readCell(row, "Player")).trim();
        if (isSummaryPlayer(name)) continue;
        const roleRaw = String(readCell(row, "Role", "Position")).trim();
        const iplTeam = String(readCell(row, "IPL Team", "Team")).trim();
        const baseRaw = readCell(row, "Base Price", "Price (Rs.L)", "Price");
        unsold.push({
          name,
          role: normalizeRole(roleRaw || "All-Rounder"),
          iplTeam,
          basePrice: soldPriceCell(baseRaw),
        });
      }
      continue;
    }

    const hasPriceCol =
      headerKeys.has("price") ||
      headerKeys.has("price (rs.l)") ||
      headerKeys.has("sold price (rs.l)") ||
      headerKeys.has("sold price") ||
      headerKeys.has("base price");
    if (!hasPriceCol) continue;

    recognizedAnySheet = true;
    const teamName = sheetName.trim();
    teams.push({ name: teamName, shortCode: "" });

    for (const row of rows) {
      const name = String(readCell(row, "Player")).trim();
      if (isSummaryPlayer(name)) continue;
      const roleRaw = String(readCell(row, "Role", "Position")).trim();
      const iplTeam = String(readCell(row, "IPL Team", "Team")).trim();
      const lakhCell = readCell(row, "Price (Rs.L)", "Sold Price (Rs.L)");
      const textCell = readCell(row, "Price", "Sold Price", "Base Price");
      const price =
        lakhCell !== "" ? soldPriceCell(lakhCell) : soldPriceCell(textCell);

      sales.push({
        playerId: String(readCell(row, PLAYER_ID)).trim(),
        name,
        role: roleRaw ? normalizeRole(roleRaw) : undefined,
        iplTeam,
        soldTo: teamName,
        price,
      });
    }
  }

  if (!recognizedAnySheet) return null;
  return { format: "multi-sheet", sales, unsold, teams };
}

/**
 * Extracts all unique players (unsold + team sheets combined) with their base price
 * for importing only the player pool into a room without creating teams.
 */
export function readPlayersOnlyWorkbook(
  data: ArrayBuffer,
  defaultBasePriceLookup?: (name: string) => number | null,
): Array<{ name: string; role: string; iplTeam: string; basePrice: number }> | null {
  const wb = XLSX.read(new Uint8Array(data), { type: "array" });
  const players: Array<{ name: string; role: string; iplTeam: string; basePrice: number }> = [];
  const seen = new Set<string>();
  let foundPlayerSheet = false;

  // Prefer unsold sheets first so their base price wins if duplicated
  const orderedSheets = [
    ...wb.SheetNames.filter((s) => isUnsoldSheetName(s)),
    ...wb.SheetNames.filter((s) => !isUnsoldSheetName(s) && !isMetaSheetName(s)),
  ];

  for (const sheetName of orderedSheets) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]!, { defval: "" });
    const headerKeys = new Set(rows.flatMap((r) => Object.keys(r)).map((k) => k.trim().toLowerCase()));
    if (!headerKeys.has("player")) continue;
    foundPlayerSheet = true;

    for (const row of rows) {
      const name = String(readCell(row, "Player")).trim();
      if (isSummaryPlayer(name)) continue;
      const key = name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
      if (seen.has(key)) continue;
      seen.add(key);

      const roleRaw = String(readCell(row, "Role", "Position")).trim();
      const iplTeam = String(readCell(row, "IPL Team", "Team")).trim();
      const baseCell = readCell(row, "Base Price");
      const parsedBase = baseCell !== "" ? soldPriceCell(baseCell) : null;
      const basePrice =
        parsedBase != null && Number.isFinite(parsedBase) && parsedBase > 0
          ? parsedBase
          : defaultBasePriceLookup?.(name) ?? 20_000_000;

      players.push({
        name,
        role: normalizeRole(roleRaw || "All-Rounder"),
        iplTeam,
        basePrice,
      });
    }
  }

  return foundPlayerSheet && players.length > 0 ? players : null;
}
