/**
 * The global player pool as an Excel file for the superadmin: every player with
 * the photo in the row (or the avatar), IDs, career stats and this season's stats.
 * The second sheet holds the same players as records for "Import pool export" in
 * another installation; changes made by hand on the first sheet are not imported.
 * That import takes the photos from the first sheet: each picture has the player
 * ID as its name (lib/client/pool-file.ts).
 */
import AdmZip from "adm-zip";
import * as XLSX from "xlsx";

import { AppError } from "@/lib/domain/errors";
import { scorePlayer } from "@/lib/domain/scoring";
import type { Player } from "@/lib/domain/types";
import { isStoredPhoto } from "@/lib/server/player-photos";
import type { CatalogPlayer } from "@/lib/server/player-pool";
import type { PoolTransfer } from "@/lib/server/pool-transfer";
import { POOL_DATA_SHEET } from "@/lib/utils/sheet-names";

const PHOTO_PX = 60;
const EMU_PER_PX = 9525;

/** The avatar of components/room/player-line.tsx without initials, 96 px PNG, for players without a photo. */
const AVATAR_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgBAMAAAAQtmoLAAAAMFBMVEVEUkmEpX3x5tbm2cZXaFhKWk55lXRjeWJvg2zFwbGAoXqwrp23w6fr387X0MCVoopDvmGYAAAACXBIWXMAAC4jAAAuIwF4pT92AAACCElEQVR42u2WO08CQRCAKe4AY7WRVwgVWmghRrExRgMa8VFBokKsuMRXrDBRzlih0dgatLEkUWxN/AVWNiYmWtPoP7C2EDgWdpe7ndlGLfgqSObL3uzM3YzL1aPHv0JfNM2DND4+a5A6gUNsfK5CmoTPcfFaK75uJFDCCWkTxMR7CUMJIeyzAuIIjXDAWWzwwp3aEyGeSa/wQhiqt4cIFADBLQp5QMiIgl8tZzhr2he+tRZQ0gYVsiZFXjt6q75k56l2JKfoxEYgobSiQO7h1uMF5/Lp5ovFc2qbZdP5iKjFMPYD4GkJsZsW0AvhjQqU/lzwiAL0PmiiAH5h3/j4QfBey7wwAgpfvDAGCnO8MAQKfbxwCQpuXsjD3fTBxscQ7XfKCpim7WeFB8wEZZ4phpqk8x1hEjcUJ9oH4Iaia5kK19j3tIztI8pjs2VHp/FCfKZWe4+rCE16goxVKiygoo/2CBVI9QJytGJjfAxYwnjj9660AZesmRixhCdr2zhzji/SCXXViJ9qT1Gn+OP2SIt0DpDMxBQzBL8/Z1+Zv7YjLkck2GywuiETAt1fgxUi5RZYJrsRy5GEBJ98N+xG2MPXCciW04LuREgpZTFtN0bIq9yReE8GRgjYLG5y0s4Ltz0FtZzZrDM4we+8cNsTVKkzX2sDJ1S7Fm6oYRXL0CmEsqBhhcSvCD/7u+NNeqCLxwAAAABJRU5ErkJggg==",
  "base64",
);

type Photo = { row: number; player: CatalogPlayer; bytes: Buffer; ext: string };

/** The photos from our own storage. The export fails when one cannot be read: a file without it would look complete. */
async function loadPhotos(players: CatalogPlayer[]): Promise<Photo[]> {
  const loaded: Photo[] = [];
  const queue = players.flatMap((player, row) => (isStoredPhoto(player.photoUrl) ? [{ row, player, url: player.photoUrl }] : []));
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { row, player, url } = job;
      const get = () => fetch(url, { signal: AbortSignal.timeout(8_000) });
      const res = await get().catch(get);
      if (!res.ok) throw new AppError(`The photo of ${player.name} could not be read (${res.status}). Upload it again, then export.`, 502, "PHOTO_NOT_READ");
      loaded.push({ row, player, bytes: Buffer.from(await res.arrayBuffer()), ext: url.endsWith(".png") ? "png" : "jpg" });
    }
  };
  await Promise.all(Array.from({ length: 40 }, worker));
  return loaded;
}

const xmlText = (value: string) =>
  value.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** SheetJS cannot write pictures, so add them to the finished file: one drawing, one picture per row. */
function addPhotos(xlsx: Buffer, players: CatalogPlayer[], photos: Photo[]): Buffer {
  const zip = new AdmZip(xlsx);
  const edit = (path: string, change: (xml: string) => string) =>
    zip.updateFile(path, Buffer.from(change(zip.readAsText(path)), "utf8"));
  const add = (path: string, body: string | Buffer) => zip.addFile(path, Buffer.from(body));
  const rels = (items: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const size = PHOTO_PX * EMU_PER_PX;

  // The picture's name is the player ID: the import reads it, also after someone saved the file in Excel.
  const photoOf = new Map(photos.map((photo, i) => [photo.row, { ...photo, rel: `rId${i + 2}` }]));
  photos.forEach((photo) => add(`xl/media/${photo.player.uid}.${photo.ext}`, photo.bytes));
  add("xl/media/avatar.png", AVATAR_PNG);
  add(
    "xl/drawings/drawing1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}">${players
      .map((player, row) => {
        const photo = photoOf.get(row);
        return `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>${row + 1}</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="${size}" cy="${size}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${row + 2}" name="${photo ? player.uid : `Avatar ${row + 1}`}" descr="${xmlText(player.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${photo?.rel ?? "rId1"}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
      })
      .join("")}</xdr:wsDr>`,
  );
  const image = (id: string, file: string) => `<Relationship Id="${id}" Type="${REL}/image" Target="../media/${file}"/>`;
  add(
    "xl/drawings/_rels/drawing1.xml.rels",
    rels(image("rId1", "avatar.png") + [...photoOf.values()].map((photo) => image(photo.rel, `${photo.player.uid}.${photo.ext}`)).join("")),
  );
  add("xl/worksheets/_rels/sheet1.xml.rels", rels(`<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`));
  edit("xl/worksheets/sheet1.xml", (xml) => xml.replace("</worksheet>", '<drawing r:id="rId1"/></worksheet>'));
  edit("[Content_Types].xml", (xml) => {
    const defaults = [["jpg", "jpeg"], ["png", "png"]]
      .filter(([ext]) => !xml.includes(`Extension="${ext}"`))
      .map(([ext, type]) => `<Default Extension="${ext}" ContentType="image/${type}"/>`)
      .join("");
    return xml
      .replace(/(<Types[^>]*>)/, `$1${defaults}`)
      .replace("</Types>", '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
  });
  return zip.toBuffer();
}

export async function buildPoolWorkbook(
  players: CatalogPlayer[],
  transfer: PoolTransfer,
) {
  const { season } = transfer.settings;
  const seasonStats = new Map(transfer.players.map((r) => [r.uid, r.seasons[season]?.stats]));
  const num = (value: unknown) => (typeof value === "number" ? value : "");
  const header = [
    "Photo", "#", "Player", "Role", "IPL Team", "Former IPL Team", "Nationality", "Base Price (Rs.L)", "In Pool", "Player ID", "IPL ID", "Cricbuzz ID", "Cricsheet ID", "Cricinfo ID",
    "Career", "Career Mat", "Career Runs", "Career Avg", "Career SR", "Career HS", "Career Wkts", "Career Econ",
    ...["Points", "Mat", "Runs", "Balls", "4s", "6s", "Wkts", "Balls Bowled", "Runs Conceded", "Catches", "Stumpings", "Run Outs"].map((c) => `${season} ${c}`),
  ];
  const rows = players.map((p, i) => {
    const { career } = p;
    const s = seasonStats.get(p.uid);
    return [
      "", i + 1, p.name, p.role, p.iplTeam ?? "-", p.formerTeam ?? "-", p.nationality ?? "", p.basePrice == null ? "" : p.basePrice / 100_000,
      p.isActive ? "Yes" : "No", p.uid, p.iplId ?? "", p.cricbuzzId ?? "", p.providerIds.cricsheet ?? "", p.providerIds.cricinfo ?? "",
      career?.mat ? (career.statScope ?? "IPL") : "", num(career?.mat), num(career?.runs), num(career?.avg), num(career?.sr), num(career?.hs), num(career?.wkts), num(career?.econ),
      ...(s
        ? [
            scorePlayer({ role: p.role, stats: s } as unknown as Player),
            num(s.matches_played), num(s.runs), num(s.balls_faced), num(s.fours), num(s.sixes), num(s.wickets), num(s.balls_bowled),
            num(s.runs_conceded), num(s.catches), num(s.stumpings), Number(s.run_outs_direct ?? 0) + Number(s.run_outs_indirect ?? 0),
          ]
        : Array(12).fill("")),
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = header.map((h, i) => ({ wpx: i === 0 ? PHOTO_PX + 10 : h === "Player" ? 160 : h === "#" ? 34 : Math.max(60, h.length * 7) }));
  ws["!rows"] = [{ hpx: 22 }, ...players.map(() => ({ hpx: PHOTO_PX + 8 }))];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 1 }, e: { r: rows.length, c: header.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Players");
  // One JSON record per row (a cell holds 32,767 characters; a player needs about 1,000).
  const records = [["Do not edit: read by the pool import"], [JSON.stringify(transfer.settings)], ...transfer.players.map((r) => [JSON.stringify(r)])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(records), POOL_DATA_SHEET);
  return addPhotos(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, players, await loadPhotos(players));
}
