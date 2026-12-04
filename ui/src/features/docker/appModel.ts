export type AppState = "not_installed" | "stopped" | "running" | "removed";

export interface AppInfo {
  id: string;
  name: string;
  desc: string;
  state: AppState;
  ref: string;
  site: string;
  containers: number;
  running: number;
  data_kept: boolean;
}

export interface AppRef {
  ref: string;
  kind: "tag" | "branch";
}

export interface AppVersions {
  refs: AppRef[];
  current: string;
}

export type Tone = "ok" | "warn" | "mute";

export const stateTone = (s: AppState): Tone => (s === "running" ? "ok" : s === "stopped" ? "warn" : "mute");

/** Versi bawaan: rilis (tag) terbaru; cabang hanya bila tidak ada tag. null bila daftar kosong. */
export function defaultRef(refs: AppRef[]): string | null {
  return refs.find((r) => r.kind === "tag")?.ref ?? refs[0]?.ref ?? null;
}

/** Pasang butuh Docker berjalan, dan aplikasi belum terpasang (atau sudah dihapus dengan data disimpan). */
export function installable(a: AppInfo, dockerRunning: boolean): boolean {
  return dockerRunning && (a.state === "not_installed" || a.state === "removed");
}

/** Hapus pada aplikasi yang masih punya container butuh Docker; yang sudah dihapus (data disimpan) tinggal membersihkan sisa. */
export function removable(a: AppInfo, dockerRunning: boolean): boolean {
  if (a.state === "removed") return true;
  return (a.state === "running" || a.state === "stopped") && dockerRunning;
}

/** Menghapus data tidak bisa dibatalkan: wajib mengetik ulang id aplikasi. Tanpa data, tidak perlu mengetik. */
export function removeReady(deleteData: boolean, typed: string, id: string): boolean {
  return !deleteData || typed === id;
}

export const siteUrl = (site: string): string | null => (/^[a-z0-9][a-z0-9.-]{0,60}$/.test(site) ? `https://${site}` : null);
