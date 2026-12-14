/**
 * Reads the file of "Export all players (Excel)" from another installation, in the
 * browser: the file with its photos can be over the size that Vercel accepts in one
 * request. Records are on the POOL_DATA_SHEET; photos are the pictures of the first
 * sheet, each with the player ID as its name (lib/server/pool-workbook.ts).
 */
import { POOL_DATA_SHEET } from "@/lib/utils/sheet-names";

export interface PoolFile {
  settings: unknown;
  players: unknown[];
  photos: Array<{ uid: string; file: Blob }>;
}

type ZipEntries = Record<string, { content: ArrayLike<number> } | undefined>;

export async function readPoolFile(data: ArrayBuffer): Promise<PoolFile> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(data, { type: "array", bookFiles: true });
  const sheet = book.Sheets[POOL_DATA_SHEET];
  if (!sheet) throw new Error("This is not a player pool export. Use the file from “Export all players (Excel)”.");
  const [, settings, ...records] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
  return {
    settings: JSON.parse(settings![0]!),
    players: records.map((row) => JSON.parse(row[0]!)),
    photos: readPhotos((book as unknown as { files: ZipEntries }).files),
  };
}

function readPhotos(files: ZipEntries): PoolFile["photos"] {
  const bytes = (path: string) => (files[path] ? Uint8Array.from(files[path].content) : null);
  const xml = (path: string) => {
    const data = bytes(path);
    return data ? new DOMParser().parseFromString(new TextDecoder().decode(data), "application/xml") : null;
  };
  const photos = new Map<string, Blob>();
  for (const path of Object.keys(files)) {
    const name = /^xl\/drawings\/([^/]+\.xml)$/.exec(path)?.[1];
    if (!name) continue;
    const targets = new Map(
      [...(xml(`xl/drawings/_rels/${name}.rels`)?.getElementsByTagName("Relationship") ?? [])].map((rel) => [
        rel.getAttribute("Id"),
        `xl/media/${rel.getAttribute("Target")?.split("/").pop()}`,
      ]),
    );
    for (const picture of xml(path)!.getElementsByTagNameNS("*", "pic")) {
      const uid = picture.getElementsByTagNameNS("*", "cNvPr")[0]?.getAttribute("name") ?? "";
      const id = picture.getElementsByTagNameNS("*", "blip")[0]?.getAttribute("r:embed") ?? "";
      const data = bytes(targets.get(id) ?? "");
      // Avatars have another name: a player without a photo stays without one.
      if (/^PL-[0-9A-F]{8}$/.test(uid) && data) photos.set(uid, new Blob([data]));
    }
  }
  return [...photos].map(([uid, file]) => ({ uid, file }));
}
