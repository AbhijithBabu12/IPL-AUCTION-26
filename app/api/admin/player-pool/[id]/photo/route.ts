/**
 * DELETE /api/admin/player-pool/[id]/photo — superadmin only: delete a player's photo.
 * The player then shows the avatar. Photos are saved by POST /api/admin/player-pool/photos.
 */
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { removePlayerPhoto } from "@/lib/server/player-photos";
import { listCatalog } from "@/lib/server/player-pool";

export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireSuperAdmin();
    const { id } = await context.params;
    const player = (await listCatalog()).find((p) => p.id === id);
    if (!player) throw new AppError("Player not found.", 404, "NOT_FOUND");
    await removePlayerPhoto(player);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
