import { NextResponse } from "next/server";

import { skipVoteSchema } from "@/lib/domain/schemas";
import { readJson, handleRouteError } from "@/lib/server/api";
import { voteSkip } from "@/lib/server/auction-commands";
import { requireApiUser } from "@/lib/server/auth";
import { requireRoomMember } from "@/lib/server/room";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const authUser = await requireApiUser();
    const { room, member } = await requireRoomMember(code, authUser.id);
    const input = await readJson(request, skipVoteSchema);

    const { body, settled } = await voteSkip({
      room,
      member,
      userId: authUser.id,
      teamId: input.teamId,
    });
    await settled;

    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError(error);
  }
}
