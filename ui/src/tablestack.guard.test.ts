import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Tabel yang berubah jadi kartu di HP (tbl-stack) hanya terbaca bila tiap sel punya label: tanpa data-label, nilainya muncul tanpa keterangan. */
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [join(d, f)] : []));

describe("tabel tbl-stack", () => {
  it("setiap kolom berjudul punya data-label pada selnya", () => {
    const found: string[] = [];
    for (const f of walk(join(__dirname))) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/<table className="[^"]*\btbl-stack\b[^"]*"/g)) {
        const blk = s.slice(m.index!, s.indexOf("</table>", m.index!));
        const head = blk.slice(blk.indexOf("<thead>"), blk.indexOf("</thead>"));
        const titled = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].filter((h) => !h[1].includes('className="sr"') && h[1].trim() !== "").length;
        const body = blk.slice(blk.indexOf("<tbody>"));
        const labelled = (body.match(/<(?:td|th scope="row")[^>]*\sdata-label=/g) ?? []).length;
        found.push(`${f.split("/src/")[1]}: ${labelled}/${titled}`);
        // Sel judul baris (<th scope="row"> tanpa label) menjadi judul kartu, jadi tidak perlu label.
        const rowTitle = /<th scope="row"/.test(body) && !/<th scope="row"[^>]*\sdata-label=/.test(body) ? 1 : 0;
        expect(labelled, `${f}: ${titled - rowTitle} kolom perlu label tapi hanya ${labelled} sel berlabel`).toBeGreaterThanOrEqual(titled - rowTitle);
      }
    }
    expect(found.length).toBeGreaterThanOrEqual(7);
  });
});
