/**
 * POST /api/admin/player-pool/transfer — superadmin only. Takes the records inside
 * another installation's "Export all players (Excel)" file. The browser reads them
 * from the file, because the file itself (with photos) can be over Vercel's 4.5 MB limit.
 */
import { NextResponse } from "next/server";

import { AppError } from "@/lib/domain/errors";
import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { importPoolTransfer, poolTransferSchema } from "@/lib/server/pool-transfer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    await requireSuperAdmin();
    const body = poolTransferSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      const issue = body.error.issues[0];
      throw new AppError(`This export file is not valid (${issue?.path.join(".") || "file"}: ${issue?.message}). Nothing was changed.`, 400, "BAD_POOL_FILE");
    }
    return NextResponse.json({ ok: true, ...(await importPoolTransfer(body.data)) });
  } catch (error) {
    return handleRouteError(error);
  }
}
