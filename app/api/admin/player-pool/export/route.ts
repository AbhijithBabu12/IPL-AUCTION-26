/** GET /api/admin/player-pool/export — superadmin only: every pool player with photo and stats, as Excel. */
import { handleRouteError } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/auth";
import { readPoolTransfer } from "@/lib/server/pool-transfer";
import { buildPoolWorkbook } from "@/lib/server/pool-workbook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    await requireSuperAdmin();
    const { players, transfer } = await readPoolTransfer();
    const file = await buildPoolWorkbook(players, transfer);
    // Streamed: Vercel refuses other replies over 4.5 MB, and the photos can take the file there.
    return new Response(new Blob([new Uint8Array(file)]).stream(), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="player-pool-${transfer.settings.season}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
