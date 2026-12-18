/**
 * POST /api/rooms/[code]/import-results — offline auction upload (room admin).
 *
 * Reads either:
 * 1) The room's own player list (GET /auction-sheet) with "Sold To" and "Sold Price (Rs.L)" filled in, OR
 * 2) A premade multi-sheet retention + unsold workbook (team sheets + "Unsold Players" sheet).
 */
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { readAuctionSheet } from "@/lib/server/auction-sheet";
import { requireApiUser } from "@/lib/server/auth";
import { getDefaultBasePrice } from "@/lib/server/default-players";
import { notifyWorkerRoomSync } from "@/lib/server/live-worker";
import { listCatalog, normalizeRole, syncRoomFromCatalog, type CatalogPlayer } from "@/lib/server/player-pool";
import { getStaticPlayerProfile, normalizePlayerName } from "@/lib/server/player-profiles";
import { requireRoomAdmin, invalidateRoomCache } from "@/lib/server/room";
import { replaceRoomRoster, type RosterPlayer } from "@/lib/server/room-roster";
import { normalizeName } from "@/lib/server/score-push";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatCurrencyShort, uniqueShortCode } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Derive a <=4-char short code from a team name */
function getShortCode(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 4);
  return initials || name.slice(0, 3).toUpperCase();
}

const list = (names: string[]) => names.slice(0, 10).join(", ") + (names.length > 10 ? ` and ${names.length - 10} more` : "");

interface Lot {
  id: string;
  name: string;
  role: string;
  nationality: string | null;
  base_price: number;
  stats: Record<string, unknown> | null;
  order_index: number;
  catalog_player_id: string | null;
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const authUser = await requireApiUser();
    const { room } = await requireRoomAdmin(code, authUser.id);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) throw new AppError("No file uploaded.", 400, "NO_FILE");
    const sheet = readAuctionSheet(await file.arrayBuffer());
    if (!sheet) {
      throw new AppError(
        "Unrecognized Excel format. Upload either the downloaded room player list or a multi-sheet retention/unsold workbook.",
        400,
        "NOT_A_PLAYER_LIST",
      );
    }

    const [{ data, error }, catalog] = await Promise.all([
      getSupabaseAdminClient()
        .from("players")
        .select("id, name, role, nationality, base_price, stats, order_index, catalog_player_id")
        .eq("room_id", room.id)
        .order("order_index"),
      listCatalog(),
    ]);
    if (error) throw new AppError(error.message, 500, "DB_QUERY_FAILED");
    const lots = (data ?? []) as Lot[];

    const catalogByKey = new Map<string, CatalogPlayer>();
    const uids = new Map<string, string>();
    for (const c of catalog) {
      uids.set(c.id, c.uid);
      catalogByKey.set(normalizeName(c.name), c);
      catalogByKey.set(normalizePlayerName(c.name), c);
      for (const alias of c.aliases) {
        catalogByKey.set(normalizeName(alias), c);
        catalogByKey.set(normalizePlayerName(alias), c);
      }
    }

    const byId = new Map(
      lots.flatMap((l) => (l.catalog_player_id && uids.has(l.catalog_player_id) ? [[uids.get(l.catalog_player_id)!, l] as const] : [])),
    );
    const byName = new Map<string, Lot[]>();
    for (const lot of lots) {
      for (const key of new Set([normalizeName(lot.name), normalizePlayerName(lot.name)])) {
        byName.set(key, [...(byName.get(key) ?? []), lot]);
      }
    }

    const findLot = (playerId: string, name: string): Lot | undefined => {
      if (playerId && byId.has(playerId)) return byId.get(playerId);
      const exact = byName.get(normalizeName(name)) ?? byName.get(normalizePlayerName(name)) ?? [];
      return exact.length === 1 ? exact[0] : undefined;
    };

    const findCatalog = (name: string): CatalogPlayer | undefined =>
      catalogByKey.get(normalizeName(name)) ?? catalogByKey.get(normalizePlayerName(name));

    const squadLimit = room.squadSize || 25;

    if (sheet.format === "room-sheet") {
      const sales = new Map<string, { team: string; price: number }>();
      const unknown: string[] = [];
      const twice: string[] = [];
      const badPrice: string[] = [];
      for (const row of sheet.sales) {
        const lot = findLot(row.playerId, row.name);
        if (!lot) unknown.push(row.name || "(no name)");
        else if (sales.has(lot.id)) twice.push(lot.name);
        else if (Number.isNaN(row.price)) badPrice.push(row.name);
        else sales.set(lot.id, { team: row.soldTo, price: row.price ?? lot.base_price });
      }
      if (unknown.length) {
        throw new AppError(`Not in this room's player pool: ${list(unknown)}. Nothing was changed.`, 400, "UNKNOWN_PLAYERS");
      }
      if (twice.length) throw new AppError(`Sold more than once: ${list(twice)}. Nothing was changed.`, 400, "SOLD_TWICE");
      if (badPrice.length) {
        throw new AppError(`Sold Price is not a number for: ${list(badPrice)}. Nothing was changed.`, 400, "BAD_PRICE");
      }

      const teamNames = [...new Set([...sheet.teams.map((t) => t.name), ...[...sales.values()].map((s) => s.team)])];
      const given = new Map(sheet.teams.map((t) => [t.name, t.shortCode]));
      const takenCodes = new Set<string>();
      const teams = teamNames.map((name) => {
        const bought = [...sales.values()].filter((s) => s.team === name);
        const spent = bought.reduce((sum, s) => sum + s.price, 0);
        if (spent > room.purse) {
          throw new AppError(
            `${name} spent ${formatCurrencyShort(spent)}, more than the room purse of ${formatCurrencyShort(room.purse)}. Nothing was changed.`,
            400,
            "PURSE_EXCEEDED",
          );
        }
        if (bought.length > squadLimit) {
          throw new AppError(`${name} bought ${bought.length} players; the squad size is ${squadLimit}. Nothing was changed.`, 400, "SQUAD_FULL");
        }
        const base = (given.get(name) || getShortCode(name)).toUpperCase().slice(0, 6);
        return { name, short_code: uniqueShortCode(base, takenCodes), purse_remaining: room.purse - spent, squad_limit: squadLimit };
      });

      const players: RosterPlayer[] = lots.map((lot) => {
        const sale = sales.get(lot.id);
        return {
          name: lot.name,
          role: lot.role,
          nationality: lot.nationality,
          base_price: lot.base_price,
          status: sale ? "SOLD" : "AVAILABLE",
          stats: lot.stats,
          order_index: lot.order_index,
          team_name: sale?.team ?? null,
          sold_price: sale?.price ?? null,
          catalog_player_id: lot.catalog_player_id,
        };
      });

      const saved = await replaceRoomRoster(
        room.id,
        teams,
        players,
        sales.size > 0
          ? { phase: "COMPLETED", event: "OFFLINE_AUCTION_IMPORTED" }
          : { phase: "WAITING", event: "OFFLINE_TEAMS_IMPORTED" },
      );

      await syncRoomFromCatalog(room.id, room.code, { add: false });
      await notifyWorkerRoomSync(room.id, { force: true });
      await invalidateRoomCache(room.id, room.code, { keepWorkerSync: true });
      revalidatePath(`/room/${room.code}`);
      revalidatePath(`/auction/${room.code}`);
      revalidatePath(`/results/${room.code}`);

      return NextResponse.json({
        ok: true,
        teams: saved.teams,
        soldPlayers: saved.squad,
        unsoldPlayers: lots.length - sales.size,
      });
    }

    // Format 2: Premade multi-sheet retention + unsold workbook
    const seenSales = new Set<string>();
    const twice: string[] = [];
    const badPrice: string[] = [];
    const salesByKey = new Map<string, { name: string; team: string; price: number; role: string }>();

    for (const row of sheet.sales) {
      const key = normalizePlayerName(row.name);
      if (!row.name) continue;
      if (seenSales.has(key)) {
        twice.push(row.name);
        continue;
      }
      if (row.price == null || Number.isNaN(row.price)) {
        badPrice.push(row.name);
        continue;
      }
      seenSales.add(key);
      salesByKey.set(key, {
        name: row.name,
        team: row.soldTo,
        price: row.price,
        role: normalizeRole(row.role ?? "All-Rounder"),
      });
    }
    if (twice.length) throw new AppError(`Sold more than once: ${list(twice)}. Nothing was changed.`, 400, "SOLD_TWICE");
    if (badPrice.length) throw new AppError(`Sold Price is invalid for: ${list(badPrice)}. Nothing was changed.`, 400, "BAD_PRICE");

    const badUnsoldPrice: string[] = [];
    for (const u of sheet.unsold) {
      if (Number.isNaN(u.basePrice)) badUnsoldPrice.push(u.name);
    }
    if (badUnsoldPrice.length) {
      throw new AppError(`Base Price is invalid for: ${list(badUnsoldPrice)}. Nothing was changed.`, 400, "BAD_PRICE");
    }

    const teamNames = [...new Set([...sheet.teams.map((t) => t.name), ...[...salesByKey.values()].map((s) => s.team)])];
    const takenCodes = new Set<string>();
    const teams = teamNames.map((name) => {
      const bought = [...salesByKey.values()].filter((s) => s.team === name);
      const spent = bought.reduce((sum, s) => sum + s.price, 0);
      if (spent > room.purse) {
        throw new AppError(
          `${name} spent ${formatCurrencyShort(spent)}, more than the room purse of ${formatCurrencyShort(room.purse)}. Nothing was changed.`,
          400,
          "PURSE_EXCEEDED",
        );
      }
      if (bought.length > squadLimit) {
        throw new AppError(`${name} bought ${bought.length} players; the squad size is ${squadLimit}. Nothing was changed.`, 400, "SQUAD_FULL");
      }
      const base = getShortCode(name).toUpperCase().slice(0, 6);
      return { name, short_code: uniqueShortCode(base, takenCodes), purse_remaining: room.purse - spent, squad_limit: squadLimit };
    });

    const players: RosterPlayer[] = [];
    const seenPlayers = new Set<string>();
    let orderIndex = 0;

    // Sold/retained players first, preserving order
    for (const [key, sale] of salesByKey.entries()) {
      if (seenPlayers.has(key)) continue;
      seenPlayers.add(key);
      const lot = findLot("", sale.name);
      const cat = findCatalog(sale.name);
      const profile = getStaticPlayerProfile(sale.name);
      const basePrice =
        getDefaultBasePrice(sale.name) ??
        cat?.basePrice ??
        lot?.base_price ??
        20_000_000;

      players.push({
        name: cat?.name ?? lot?.name ?? sale.name,
        role: sale.role || cat?.role || lot?.role || "All-Rounder",
        nationality: cat?.nationality ?? profile?.country ?? lot?.nationality ?? null,
        base_price: basePrice,
        status: "SOLD",
        stats: lot?.stats ?? null,
        order_index: orderIndex++,
        team_name: sale.team,
        sold_price: sale.price,
        catalog_player_id: cat?.id ?? lot?.catalog_player_id ?? null,
      });
    }

    // Unsold / available players next
    let availableCount = 0;
    for (const u of sheet.unsold) {
      const key = normalizePlayerName(u.name);
      if (seenPlayers.has(key)) continue;
      seenPlayers.add(key);
      availableCount += 1;
      const lot = findLot("", u.name);
      const cat = findCatalog(u.name);
      const profile = getStaticPlayerProfile(u.name);
      const basePrice =
        u.basePrice ??
        getDefaultBasePrice(u.name) ??
        cat?.basePrice ??
        lot?.base_price ??
        20_000_000;

      players.push({
        name: cat?.name ?? lot?.name ?? u.name,
        role: u.role || cat?.role || lot?.role || "All-Rounder",
        nationality: cat?.nationality ?? profile?.country ?? lot?.nationality ?? null,
        base_price: basePrice,
        status: "AVAILABLE",
        stats: lot?.stats ?? null,
        order_index: orderIndex++,
        team_name: null,
        sold_price: null,
        catalog_player_id: cat?.id ?? lot?.catalog_player_id ?? null,
      });
    }

    if (players.length === 0) {
      throw new AppError("No players were found in the uploaded Excel file.", 400, "NO_PLAYERS");
    }

    const saved = await replaceRoomRoster(
      room.id,
      teams,
      players,
      availableCount > 0
        ? { phase: "WAITING", event: "OFFLINE_RETENTION_IMPORTED" }
        : { phase: "COMPLETED", event: "OFFLINE_AUCTION_IMPORTED" },
    );

    await syncRoomFromCatalog(room.id, room.code, { add: false });
    await notifyWorkerRoomSync(room.id, { force: true });
    await invalidateRoomCache(room.id, room.code, { keepWorkerSync: true });
    revalidatePath(`/room/${room.code}`);
    revalidatePath(`/auction/${room.code}`);
    revalidatePath(`/results/${room.code}`);

    return NextResponse.json({
      ok: true,
      teams: saved.teams,
      soldPlayers: saved.squad,
      unsoldPlayers: availableCount,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
