export type Kind = "newver" | "runtime" | "service" | "app" | "tool" | "lib" | "panel";
export type Tab = "all" | Kind;

export interface U {
  kind: Kind;
  source: "homebrew" | "mise" | "npm" | "git";
  name: string;
  from: string;
  to: string;
  pinned: boolean;
  major: boolean;
  upgradable: boolean;
  /** Nilai yang dikirim ke /api/updates/apply (mis. "nginx", "mise:pnpm", "npm:9router"). */
  target: string;
  note: string;
  behind?: number;
}

/** Urutan tab setelah "Semua". Pustaka dan MacPanel di belakang karena paling jarang disentuh. */
export const TAB_KINDS: readonly Kind[] = ["newver", "runtime", "service", "app", "tool", "lib", "panel"];

export const upTarget = (u: U): string => u.target;

/** Aplikasi npm berganti versi mayor: boleh di-upgrade dengan peringatan dan allow_major; CLI mencadangkan data lalu rollback bila tidak sehat. */
export const majorApp = (u: U): boolean => u.source === "npm" && u.major && u.upgradable;

/** Isi tab. "Semua" tidak memuat pustaka dependensi (terlalu banyak dan tidak berdiri sendiri); isinya ada di tab Pustaka. */
export function rowsFor(items: readonly U[], tab: Tab): U[] {
  return tab === "all" ? items.filter((u) => u.kind !== "lib") : items.filter((u) => u.kind === tab);
}

export function tabCounts(items: readonly U[]): Record<Tab, number> {
  const c: Record<Tab, number> = { all: 0, newver: 0, runtime: 0, service: 0, app: 0, tool: 0, lib: 0, panel: 0 };
  for (const u of items) {
    c[u.kind] += 1;
    if (u.kind !== "lib") c.all += 1;
  }
  return c;
}

/** Pustaka yang ikut "perbarui semua" (ok) dan yang dilewati karena berganti versi mayor atau di-pin (major). */
export function bulkLibs(items: readonly U[]): { ok: U[]; major: U[] } {
  const libs = items.filter((u) => u.kind === "lib");
  return { ok: libs.filter((u) => !u.major && !u.pinned), major: libs.filter((u) => u.major || u.pinned) };
}

/** Baris yang boleh di-pin/lepas pin: alat dan layanan Homebrew (satu versi per formula). Bukan seri baru, aplikasi npm, atau MacPanel. */
export const canPin = (u: U): boolean => u.source === "homebrew" && (u.kind === "tool" || u.kind === "service" || u.kind === "runtime");
