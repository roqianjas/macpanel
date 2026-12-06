// Penyimpanan riwayat panel: tipe, validasi masukan, dan pembacaan jawaban server. Batas sebenarnya dijaga server; ini hanya cermin untuk umpan balik cepat.

export interface HistTable {
  id: string;
  rows: number;
  oldest: number;
  keep_days: number;
  min_days: number;
  keep_min: number;
  editable: boolean;
}

export interface HistInfo {
  db_bytes: number;
  wal_bytes: number;
  tables: HistTable[];
  max_days: number;
  audit_days: number;
  jobs_days: number;
}

/** Nama tabel yang punya terjemahan (dijaga tes terhadap internal/store/histstats.go). */
export const HIST_TABLES = ["audit", "jobs", "metrics", "netm", "netq", "hw"] as const;

export const MIN_AUDIT_DAYS = 90;
export const MIN_JOBS_DAYS = 7;

/** Jawaban dengan bentuk salah dianggap tidak terbaca (null), jangan menebak. */
export function parseHistInfo(v: unknown): HistInfo | null {
  const d = v as HistInfo | null;
  if (!d || !Array.isArray(d.tables) || ![d.db_bytes, d.wal_bytes, d.max_days, d.audit_days, d.jobs_days].every(Number.isFinite)) return null;
  const ok = d.tables.every((t) => t && typeof t.id === "string" && [t.rows, t.oldest, t.keep_days, t.min_days, t.keep_min].every(Number.isFinite) && typeof t.editable === "boolean");
  return ok ? d : null;
}

/** Bilangan bulat positif di dalam batas; selain itu null. Tanpa spasi, desimal, atau notasi ilmiah. */
export function parseDays(raw: string, min: number, max: number): number | null {
  if (!/^\d{1,5}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}
