/**
 * The global player pool as an Excel file for the superadmin: every player with
 * the photo in the row, IDs, career stats and this season's stats. The second
 * sheet holds the same players as records for "Import pool export" in another
 * installation; changes made by hand on the first sheet are not imported.
 */
import AdmZip from "adm-zip";
import * as XLSX from "xlsx";

import { scorePlayer } from "@/lib/domain/scoring";
import type { Player } from "@/lib/domain/types";
import type { CatalogPlayer } from "@/lib/server/player-pool";
import type { PoolTransfer } from "@/lib/server/pool-transfer";
import { POOL_DATA_SHEET } from "@/lib/utils/sheet-names";

// Vercel refuses replies over 4.5 MB. Photos past this total keep only their link.
const MAX_PHOTO_BYTES = 3_500_000;
const PHOTO_PX = 60;
const EMU_PER_PX = 9525;

type Photo = { row: number; bytes: Buffer; ext: "jpeg" | "png" };

/** Only the hosts the pool itself uses: the server must not fetch any address typed into a photo field. */
function photoSource(url: string): string | null {
  const { protocol, host } = new URL(url);
  if (protocol !== "https:") return null;
  if (host === "static.cricbuzz.com") return url.replace(/\/img\/v1\/\d+x\d+\//, "/img/v1/152x152/");
  const own = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return own && host === new URL(own).host ? url : null;
}

async function loadPhotos(players: CatalogPlayer[]): Promise<Photo[]> {
  const loaded: Photo[] = [];
  const queue = players.flatMap((p, row) => (p.photoUrl ? [{ row, url: p.photoUrl }] : []));
  let total = 0;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const source = photoSource(job.url);
        if (!source) continue;
        const res = await fetch(source, { signal: AbortSignal.timeout(8_000) });
        if (!res.ok) continue;
        const bytes = Buffer.from(await res.arrayBuffer());
        // Excel shows JPEG and PNG; a WebP upload keeps its link.
        const ext = bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpeg" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "png" : null;
        if (!ext || total + bytes.length > MAX_PHOTO_BYTES) continue;
        total += bytes.length;
        loaded.push({ row: job.row, bytes, ext });
      } catch {
        // One missing photo must not stop the export.
      }
    }
  };
  await Promise.all(Array.from({ length: 40 }, worker));
  return loaded;
}

/** SheetJS cannot write pictures, so add them to the finished file: one drawing, one picture per row. */
function addPhotos(xlsx: Buffer, photos: Photo[]): Buffer {
  if (photos.length === 0) return xlsx;
  const zip = new AdmZip(xlsx);
  const edit = (path: string, change: (xml: string) => string) =>
    zip.updateFile(path, Buffer.from(change(zip.readAsText(path)), "utf8"));
  const add = (path: string, body: string | Buffer) => zip.addFile(path, Buffer.from(body));
  const rels = (items: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const size = PHOTO_PX * EMU_PER_PX;

  photos.forEach((photo, i) => add(`xl/media/image${i + 1}.${photo.ext}`, photo.bytes));
  add(
    "xl/drawings/drawing1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}">${photos
      .map(
        (photo, i) =>
          `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>${photo.row + 1}</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="${size}" cy="${size}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Photo ${photo.row + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`,
      )
      .join("")}</xdr:wsDr>`,
  );
  add(
    "xl/drawings/_rels/drawing1.xml.rels",
    rels(photos.map((photo, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/image" Target="../media/image${i + 1}.${photo.ext}"/>`).join("")),
  );
  add("xl/worksheets/_rels/sheet1.xml.rels", rels(`<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`));
  edit("xl/worksheets/sheet1.xml", (xml) => xml.replace("</worksheet>", '<drawing r:id="rId1"/></worksheet>'));
  edit("[Content_Types].xml", (xml) => {
    const defaults = ["jpeg", "png"]
      .filter((ext) => !xml.includes(`Extension="${ext}"`))
      .map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`)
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
    "Photo", "#", "Player", "Role", "IPL Team", "Nationality", "Base Price (Rs.L)", "In Pool", "Player ID", "IPL ID", "Cricbuzz ID", "Cricsheet ID", "Cricinfo ID", "Photo URL",
    "Career", "Career Mat", "Career Runs", "Career Avg", "Career SR", "Career HS", "Career Wkts", "Career Econ",
    ...["Points", "Mat", "Runs", "Balls", "4s", "6s", "Wkts", "Balls Bowled", "Runs Conceded", "Catches", "Stumpings", "Run Outs"].map((c) => `${season} ${c}`),
  ];
  const rows = players.map((p, i) => {
    const { career } = p;
    const s = seasonStats.get(p.uid);
    return [
      "", i + 1, p.name, p.role, p.iplTeam ?? "", p.nationality ?? "", p.basePrice == null ? "" : p.basePrice / 100_000,
      p.isActive ? "Yes" : "No", p.uid, p.iplId ?? "", p.cricbuzzId ?? "", p.providerIds.cricsheet ?? "", p.providerIds.cricinfo ?? "", p.photoUrl ?? "",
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
  return addPhotos(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, await loadPhotos(players));
}
