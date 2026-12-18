/**
 * POST /api/rooms/[code]/import-players — imports the combined IPL 2027 player list
 * (all Unsold Players + players from the 9 retained teams at base price) WITHOUT
 * creating or overwriting room teams. Existing member teams keep their owners & full purse.
 */
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { readPlayersOnlyWorkbook } from "@/lib/server/auction-sheet";
import { requireApiUser } from "@/lib/server/auth";
import { DEFAULT_PLAYER_POOL, getDefaultBasePrice } from "@/lib/server/default-players";
import { notifyWorkerRoomSync } from "@/lib/server/live-worker";
import { listCatalog, normalizeRole, syncRoomFromCatalog, type CatalogPlayer } from "@/lib/server/player-pool";
import { getStaticPlayerProfile, normalizePlayerName } from "@/lib/server/player-profiles";
import { getRoomEntities, invalidateRoomCache, requireRoomAdmin } from "@/lib/server/room";
import { replaceRoomRoster, type RosterPlayer } from "@/lib/server/room-roster";
import { normalizeName } from "@/lib/server/score-push";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    const authUser = await requireApiUser();
    const { room } = await requireRoomAdmin(code, authUser.id);

    const { auctionState, teams: existingTeams } = await getRoomEntities(room.id);
    if (auctionState && !["WAITING", "COMPLETED"].includes(auctionState.phase)) {
      throw new AppError(
        "Finish, reset, or wait until the auction is Waiting/Completed before replacing the room player pool.",
        400,
        "AUCTION_ACTIVE",
      );
    }

    let sourcePlayers: Array<{ name: string; role: string; iplTeam: string; basePrice: number }>;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof Blob)) {
        throw new AppError("No Excel file uploaded.", 400, "NO_FILE");
      }
      const parsed = readPlayersOnlyWorkbook(await file.arrayBuffer(), getDefaultBasePrice);
      if (!parsed || parsed.length === 0) {
        throw new AppError("No players found in the uploaded Excel file.", 400, "NO_PLAYERS");
      }
      sourcePlayers = parsed;
    } else {
      sourcePlayers = DEFAULT_PLAYER_POOL.map((p) => ({
        name: p.name,
        role: p.role,
        iplTeam: p.iplTeam,
        basePrice: p.basePrice,
      }));
    }

    const catalog = await listCatalog();
    const catalogByKey = new Map<string, CatalogPlayer>();
    for (const c of catalog) {
      catalogByKey.set(normalizeName(c.name), c);
      catalogByKey.set(normalizePlayerName(c.name), c);
      for (const alias of c.aliases) {
        catalogByKey.set(normalizeName(alias), c);
        catalogByKey.set(normalizePlayerName(alias), c);
      }
    }

    // Preserve existing teams + owners (replaceRoomRoster recreates teams without owners, so save and restore owner_user_id!).
    const ownerByShortCode = new Map(
      existingTeams.map((t) => [t.shortCode, t.ownerUserId] as const),
    );
    const keepTeams = existingTeams.map((t) => ({
      name: t.name,
      short_code: t.shortCode,
      purse_remaining: room.purse,
      squad_limit: room.squadSize,
    }));

    const rosterPlayers: RosterPlayer[] = sourcePlayers.map((p, index) => {
      const cat = catalogByKey.get(normalizeName(p.name)) ?? catalogByKey.get(normalizePlayerName(p.name));
      const profile = getStaticPlayerProfile(p.name);
      return {
        name: cat?.name ?? p.name,
        role: normalizeRole(p.role || profile?.role || cat?.role || "All-Rounder"),
        nationality: cat?.nationality ?? profile?.country ?? null,
        base_price: p.basePrice,
        status: "AVAILABLE",
        stats: null,
        order_index: index,
        team_name: null,
        sold_price: null,
        catalog_player_id: cat?.id ?? null,
      };
    });

    const saved = await replaceRoomRoster(room.id, keepTeams, rosterPlayers, {
      phase: "WAITING",
      event: "PLAYERS_IMPORTED",
    });

    // Restore team owners after replace_room_roster resets team rows.
    const admin = getSupabaseAdminClient();
    const hasOwners = [...ownerByShortCode.values()].some(Boolean);
    if (hasOwners) {
      const { data: refreshedTeams } = await admin
        .from("teams")
        .select("id, short_code")
        .eq("room_id", room.id);
      for (const teamRow of refreshedTeams ?? []) {
        const ownerId = ownerByShortCode.get(String(teamRow.short_code));
        if (ownerId) {
          await admin.from("teams").update({ owner_user_id: ownerId }).eq("id", String(teamRow.id));
        }
      }
    }

    await syncRoomFromCatalog(room.id, room.code, { add: false });
    await notifyWorkerRoomSync(room.id, { force: true });
    await invalidateRoomCache(room.id, room.code, { keepWorkerSync: true });
    revalidatePath(`/room/${room.code}`);
    revalidatePath(`/auction/${room.code}`);
    revalidatePath(`/results/${room.code}`);

    return NextResponse.json({
      ok: true,
      imported: saved.players,
      teamsKept: saved.teams,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
