// Logika murni untuk "Ganti versi" database (dites di versionModel.test.ts).
export type DbEngine = "mariadb" | "mysql" | "pgsql";
export interface VerRow {
  version: string;
  installed: boolean;
  active: boolean;
  newer: boolean;
  formula: string;
}
export interface VersionsResp {
  engine: DbEngine;
  label: string;
  active: string;
  versions: VerRow[];
  note: string;
}
export type Mode = "rehearse" | "switch";

/** Status satu baris. Urutan prioritas: aktif, lebih lama (tidak bisa dipilih), terpasang, tersedia. */
export type RowState = "active" | "older" | "installed" | "available";
export const rowState = (r: VerRow): RowState => (r.active ? "active" : !r.newer ? "older" : r.installed ? "installed" : "available");

/** Hanya versi yang lebih baru dari yang aktif boleh dipilih (menurunkan versi ditolak server dan CLI). */
export const selectable = (r: VerRow): boolean => r.newer && !r.active;

/** Versi terbaru yang bisa dipilih, untuk pilihan awal. null bila tidak ada. */
export const defaultPick = (rows: VerRow[]): string | null => {
  const c = rows.filter(selectable);
  return c.length ? c[c.length - 1].version : null;
};

/** Pilihan terpasang lebih dulu (tanpa unduhan): dipakai sebagai petunjuk, bukan pilihan otomatis. */
export const hasInstalledNewer = (rows: VerRow[]): boolean => rows.some((r) => selectable(r) && r.installed);

/** Kata yang harus diketik ulang: nama formula Homebrew tujuan (sama dengan yang dihitung server). */
export const confirmWord = (rows: VerRow[], version: string): string => rows.find((r) => r.version === version)?.formula ?? "";

export const modeText = (m: Mode): "db.ver.modeRehearse" | "db.ver.modeSwitch" => (m === "rehearse" ? "db.ver.modeRehearse" : "db.ver.modeSwitch");
