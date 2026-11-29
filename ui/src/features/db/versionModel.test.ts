import { describe, expect, it } from "vitest";
import { confirmWord, defaultPick, hasInstalledNewer, rowState, selectable, type VerRow } from "./versionModel";

const r = (version: string, o: Partial<VerRow> = {}): VerRow => ({ version, installed: false, active: false, newer: false, formula: `postgresql@${version}`, ...o });
const ROWS = [r("16"), r("17", { active: true, installed: true }), r("18", { newer: true }), r("19", { newer: true, installed: true })];

describe("ganti versi database", () => {
  it("status baris: aktif, lebih lama, terpasang, tersedia", () => {
    expect(rowState(ROWS[1])).toBe("active");
    expect(rowState(ROWS[0])).toBe("older");
    expect(rowState(ROWS[3])).toBe("installed");
    expect(rowState(ROWS[2])).toBe("available");
  });
  it("hanya versi lebih baru yang bisa dipilih; yang aktif dan lebih lama tidak", () => {
    expect(ROWS.map(selectable)).toEqual([false, false, true, true]);
    expect(selectable(r("17", { active: true, newer: true }))).toBe(false);
  });
  it("pilihan awal = versi terbaru yang bisa dipilih; null bila tidak ada", () => {
    expect(defaultPick(ROWS)).toBe("19");
    expect(defaultPick([r("16"), r("17", { active: true })])).toBeNull();
    expect(defaultPick([])).toBeNull();
  });
  it("urutan numerik dihormati oleh server; model mengambil yang terakhir dalam daftar", () => {
    const rows = [r("9", { newer: true }), r("10", { newer: true })];
    expect(defaultPick(rows)).toBe("10");
  });
  it("petunjuk bila ada versi baru yang sudah terpasang", () => {
    expect(hasInstalledNewer(ROWS)).toBe(true);
    expect(hasInstalledNewer([ROWS[0], ROWS[1], ROWS[2]])).toBe(false);
  });
  it("kata konfirmasi = nama formula dari server, kosong bila versi tak dikenal", () => {
    expect(confirmWord(ROWS, "18")).toBe("postgresql@18");
    expect(confirmWord(ROWS, "99")).toBe("");
  });
});
