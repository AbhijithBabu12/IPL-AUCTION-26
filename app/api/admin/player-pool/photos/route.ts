/**
 * POST /api/admin/player-pool/photos — superadmin only. Multipart form: one file per
 * player, the field name is our player ID ("PL-3F9A21C0"). The panel sends one photo;
 * the import of another installation's Excel file sends its photos in groups, because
 * Vercel refuses requests over 4.5 MB.
 */
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { savePlayerPhoto } from "@/lib/server/player-photos";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILES = 50;

export async function POST(request: Request) {
  try {
    await requireSuperAdmin();
    const form = await request.formData();
    // The pool file's photos are copies of its records' links: keep the links. A photo
    // uploaded by hand is another picture: its old link goes.
    const keepLink = form.get("keepLink") === "1";
    const files = [...form.entries()].flatMap(([uid, file]) =>
      file instanceof File ? [{ uid, file }] : [],
    );
    if (files.length === 0) throw new AppError("Choose a photo first.", 400, "NO_FILE");
    if (files.length > MAX_FILES) throw new AppError(`Send at most ${MAX_FILES} photos at once.`, 400, "INVALID_INPUT");

    const { data, error } = await getSupabaseAdminClient()
      .from("player_catalog")
      .select("id, player_uid, photo_url, photo_link")
      .in("player_uid", files.map((f) => f.uid));
    if (error) throw new AppError(error.message, 500, "CATALOG_FETCH_FAILED");
    const players = new Map((data ?? []).map((row) => [String(row.player_uid), row]));

    const results = await Promise.allSettled(
      files.map(async ({ uid, file }) => {
        const row = players.get(uid);
        if (!row) throw new AppError(`Player ${uid} is not in the pool.`, 404, "PLAYER_NOT_FOUND");
        await savePlayerPhoto(
          { id: String(row.id), uid, photoUrl: row.photo_url ? String(row.photo_url) : null },
          Buffer.from(await file.arrayBuffer()),
          keepLink && row.photo_link ? String(row.photo_link) : null,
        );
      }),
    );
    // One bad photo must not stop the others; when nothing was saved the reason is the answer.
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length === files.length) throw failed[0]!.reason;
    return NextResponse.json({ ok: true, saved: files.length - failed.length, failed: failed.length });
  } catch (error) {
    return handleRouteError(error);
  }
}
