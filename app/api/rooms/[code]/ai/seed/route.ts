import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import * as fs from "fs";
import * as path from "path";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { requireApiUser } from "@/lib/server/auth";
import { getRoomEntities, requireRoomAdmin, invalidateRoomCache } from "@/lib/server/room";
import { replaceRoomRoster } from "@/lib/server/room-roster";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const authUser = await requireApiUser();
    const { room } = await requireRoomAdmin(code, authUser.id);

    // Seeding replaces every team and player, so it only fills an empty room.
    // The default pool and default team loaders follow the same rule.
    const existing = await getRoomEntities(room.id, true);
    if (existing.teams.length > 0 || existing.players.length > 0) {
      throw new AppError(
        "This room already has teams or players. The seed only fills an empty room.",
        400,
        "ROOM_NOT_EMPTY",
      );
    }

    // 1. Create standard 10 teams
    const defaultTeams = [
      { name: "Chennai Super Kings", shortCode: "CSK" },
      { name: "Mumbai Indians", shortCode: "MI" },
      { name: "Royal Challengers Bengaluru", shortCode: "RCB" },
      { name: "Kolkata Knight Riders", shortCode: "KKR" },
      { name: "Sunrisers Hyderabad", shortCode: "SRH" },
      { name: "Rajasthan Royals", shortCode: "RR" },
      { name: "Gujarat Titans", shortCode: "GT" },
      { name: "Lucknow Super Giants", shortCode: "LSG" },
      { name: "Delhi Capitals", shortCode: "DC" },
      { name: "Punjab Kings", shortCode: "PBKS" },
    ];

    const teamRows = defaultTeams.map((t) => ({
      name: t.name,
      short_code: t.shortCode,
      purse_remaining: room.purse,
      squad_limit: room.squadSize,
    }));

    // 2. Read players from file
    const filePath = path.join(process.cwd(), "data", "default-player-pool.json");
    if (!fs.existsSync(filePath)) {
       throw new AppError("Default player pool JSON file is missing from data directory.", 404);
    }

    const rawData = fs.readFileSync(filePath, "utf-8");
    const parsedPlayers = JSON.parse(rawData) as any[];

    // 3. Replace teams and players in one transaction
    const playerRows = parsedPlayers.map((p, i) => ({
      name: p.name,
      role: p.role ?? "All-Rounder",
      base_price: p.basePrice ?? 10,
      status: "AVAILABLE" as const,
      order_index: i + 1,
      stats: { ipl_team: p.iplTeam ?? null },
      team_name: null,
      sold_price: null,
    }));

    await replaceRoomRoster(room.id, teamRows, playerRows);

    await invalidateRoomCache(room.id, room.code);
    revalidatePath(`/room/${room.code}`);
    revalidatePath(`/auction/${room.code}`);

    return NextResponse.json({ ok: true, teamsImported: teamRows.length, playersImported: playerRows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}
