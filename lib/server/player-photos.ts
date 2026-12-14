/**
 * Player photos. Every photo is a small file in our own Supabase Storage (public
 * bucket "player-photos"). The pool never links to another website: such a link can
 * be slow, and the photo is gone when that site moves or removes it.
 */
import { createHash } from "node:crypto";

import { appConfig } from "@/lib/config";
import { AppError } from "@/lib/domain/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const BUCKET = "player-photos";
/** The admin screen sends 240 px JPEGs of about 10 KB. All photos together must fit in one Excel file. */
const MAX_BYTES = 100 * 1024;

const publicBase = () => `${appConfig.supabaseUrl}/storage/v1/object/public/${BUCKET}/`;

/** True for a photo in our own storage. */
export function isStoredPhoto(url: string | null | undefined): url is string {
  return Boolean(url && appConfig.supabaseUrl && url.startsWith(publicBase()));
}

/** Read from the bytes, not from the file name. WebP is refused because Excel does not show it. */
function photoType(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return { ext: "png", mime: "image/png" };
  return null;
}

let bucketReady: Promise<void> | null = null;

async function createBucketOnce() {
  const { storage } = getSupabaseAdminClient();
  const { data } = await storage.getBucket(BUCKET);
  if (data) return;
  const { error } = await storage.createBucket(BUCKET, { public: true });
  if (error && !/already exists/i.test(error.message)) throw new AppError(error.message, 500, "PHOTO_BUCKET_FAILED");
}

export async function removeStoredPhoto(url: string | null) {
  if (!isStoredPhoto(url)) return;
  // A file that stays behind does no harm, so a failed delete is not an error.
  await getSupabaseAdminClient().storage.from(BUCKET).remove([url.slice(publicBase().length)]);
}

interface PhotoOwner {
  id: string;
  uid: string;
  photoUrl: string | null;
}

async function setPhotoUrl(id: string, url: string | null) {
  const { data, error } = await getSupabaseAdminClient().from("player_catalog").update({ photo_url: url }).eq("id", id).select("id");
  if (error) throw new AppError(error.message, 500, "CATALOG_SAVE_FAILED");
  if (!data?.length) throw new AppError("Player not found.", 404, "NOT_FOUND");
}

/** Store the file, point the player to it and delete the player's old file. Returns the address. */
export async function savePlayerPhoto(player: PhotoOwner, bytes: Buffer): Promise<string> {
  const type = photoType(bytes);
  if (!type) throw new AppError("Use a JPG or PNG photo.", 400, "BAD_PHOTO_TYPE");
  if (bytes.length > MAX_BYTES) throw new AppError("The photo must be 100 KB or smaller.", 400, "PHOTO_TOO_LARGE");

  // The name holds a hash of the picture: a new picture gets a new address, so caches can keep it for a year.
  const path = `${player.uid}/${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.${type.ext}`;
  const url = publicBase() + path;
  if (url === player.photoUrl) return url;

  bucketReady ??= createBucketOnce().catch((error) => {
    bucketReady = null;
    throw error;
  });
  await bucketReady;
  const { error } = await getSupabaseAdminClient()
    .storage.from(BUCKET)
    .upload(path, bytes, { contentType: type.mime, cacheControl: "31536000", upsert: true });
  if (error) throw new AppError(error.message, 500, "PHOTO_UPLOAD_FAILED");
  await setPhotoUrl(player.id, url);
  await removeStoredPhoto(player.photoUrl);
  return url;
}

export async function removePlayerPhoto(player: PhotoOwner) {
  await setPhotoUrl(player.id, null);
  await removeStoredPhoto(player.photoUrl);
}

/** Run `work` for every item, at most `limit` at a time. */
async function eachLimit<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Copy photos from Cricbuzz's public image server (no API key, no API call) into our
 * storage. One photo that fails, or no time left, does not stop the import: the next
 * import tries again.
 */
export async function copyCricbuzzPhotos(jobs: Array<{ player: PhotoOwner; source: string }>, deadline: number) {
  let copied = 0;
  await eachLimit(jobs, 20, async ({ player, source }) => {
    if (Date.now() > deadline || !source.startsWith("https://static.cricbuzz.com/")) return;
    try {
      // The size is part of the address; 240 px is what the screens and the Excel file need.
      const res = await fetch(source.replace(/\/img\/v1\/\d+x\d+\//, "/img/v1/240x240/"), { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return;
      await savePlayerPhoto(player, Buffer.from(await res.arrayBuffer()));
      copied += 1;
    } catch (error) {
      console.warn("[player-photos] copy failed:", player.uid, error instanceof Error ? error.message : error);
    }
  });
  return copied;
}
