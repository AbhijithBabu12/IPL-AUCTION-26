/**
 * POST /api/rooms/[code]/import-results — offline auction upload (room admin).
 *
 * Reads the room's own player list (GET /auction-sheet) with "Sold To" and
 * "Sold Price (Rs.L)" filled in. Players can only come from the room's pool:
 * a sold row that matches no lot refuses the whole file. Teams, purses and
 * squads are replaced in one transaction; unsold lots stay in the auction.
 */
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { readAuctionSheet } from "@/lib/server/auction-sheet";
import { requireApiUser } from "@/lib/server/auth";
import { notifyWorkerRoomSync } from "@/lib/server/live-worker";
import { listCatalog, syncRoomFromCatalog } from "@/lib/server/player-pool";
import { requireRoomAdmin, invalidateRoomCache } from "@/lib/server/room";
import { replaceRoomRoster, type RosterPlayer } from "@/lib/server/room-roster";
import { normalizeName } from "@/lib/server/score-push";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatCurrencyShort, uniqueShortCode } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Derive a ≤4-char short code from a team name */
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
        "This is not the room's player list. Download it, fill in Sold To and Sold Price, and upload that file.",
        400,
        "NOT_A_PLAYER_LIST",
      );
    }

    const { data, error } = await getSupabaseAdminClient()
      .from("players")
      .select("id, name, role, nationality, base_price, stats, order_index, catalog_player_id")
      .eq("room_id", room.id)
      .order("order_index");
    if (error) throw new AppError(error.message, 500, "DB_QUERY_FAILED");
    const lots = (data ?? []) as Lot[];

    // Match each sold row to a lot: universal player ID first, then a unique name.
    const uids = new Map((await listCatalog()).map((p) => [p.id, p.uid]));
    const byId = new Map(lots.flatMap((l) => (l.catalog_player_id && uids.has(l.catalog_player_id) ? [[uids.get(l.catalog_player_id)!, l] as const] : [])));
    const byName = new Map<string, Lot[]>();
    for (const lot of lots) byName.set(normalizeName(lot.name), [...(byName.get(normalizeName(lot.name)) ?? []), lot]);
    const sales = new Map<string, { team: string; price: number }>();
    const unknown: string[] = [];
    const twice: string[] = [];
    const badPrice: string[] = [];
    for (const row of sheet.sales) {
      const sameName = byName.get(normalizeName(row.name)) ?? [];
      const lot = byId.get(row.playerId) ?? (sameName.length === 1 ? sameName[0] : undefined);
      if (!lot) unknown.push(row.name || "(no name)");
      else if (sales.has(lot.id)) twice.push(lot.name);
      else if (Number.isNaN(row.price)) badPrice.push(lot.name);
      else sales.set(lot.id, { team: row.soldTo, price: row.price ?? lot.base_price });
    }
    if (unknown.length) {
      throw new AppError(`Not in this room's player pool: ${list(unknown)}. Nothing was changed.`, 400, "UNKNOWN_PLAYERS");
    }
    if (twice.length) throw new AppError(`Sold more than once: ${list(twice)}. Nothing was changed.`, 400, "SOLD_TWICE");
    if (badPrice.length) {
      throw new AppError(`Sold Price is not a number for: ${list(badPrice)}. Nothing was changed.`, 400, "BAD_PRICE");
    }

    // Teams: the Teams sheet, plus any Sold To team it does not list.
    const teamNames = [...new Set([...sheet.teams.map((t) => t.name), ...[...sales.values()].map((s) => s.team)])];
    const given = new Map(sheet.teams.map((t) => [t.name, t.shortCode]));
    const takenCodes = new Set<string>();
    const squadLimit = room.squadSize || 25;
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

    // Before migration 019 the roster function drops the pool link; this puts it back by name.
    await syncRoomFromCatalog(room.id, room.code, { add: false });

    // Everything changed, so the live worker must drop its copy too.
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
  } catch (error) {
    return handleRouteError(error);
  }
}
