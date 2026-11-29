import { notFound } from "next/navigation";

import { AppError } from "@/lib/domain/errors";

/**
 * For room pages: a wrong room code shows the "Room not found" page. Without
 * this the error page appears, and production hides the reason there.
 */
export function showRoomNotFound(error: unknown): never {
  if (error instanceof AppError && error.code === "ROOM_NOT_FOUND") notFound();
  throw error;
}
