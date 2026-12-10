export interface Volume {
  name: string;
  mount: string;
  device: string;
  fs: string;
  kind: "internal" | "external" | "network" | "image";
  bus: string;
  ssd: boolean | null;
  removable: boolean;
  readonly: boolean;
  smart?: string;
  total: number;
  free: number;
  used: number;
}

/** Persen terpakai 0-100, dibulatkan; 0 bila ukuran tidak diketahui. */
export function usedPct(v: Pick<Volume, "total" | "used">): number {
  if (!(v.total > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((v.used / v.total) * 100)));
}

/** Nada status: tidak hanya warna, kartu juga menulis teksnya. */
export function fullness(pct: number): "ok" | "warn" | "bad" {
  return pct >= 95 ? "bad" : pct >= 85 ? "warn" : "ok";
}

export const KIND_KEY: Record<Volume["kind"], string> = {
  internal: "vol.kind.internal",
  external: "vol.kind.external",
  network: "vol.kind.network",
  image: "vol.kind.image",
};

/** Riwayat satu disk tambahan dari /api/metrics (`vols`). `mounted` false = disk dicabut tetapi riwayatnya masih ada. */
export interface VolHistory {
  mount: string;
  name: string;
  kind: string;
  points: [number, number][];
  last_t: number;
  total: number;
  used: number;
  mounted: boolean;
}

/** Kunci teks untuk status SMART sebuah disk. Disk USB umumnya "Not Supported": macOS tidak meneruskan SMART (termasuk suhu) lewat USB. */
export function smartKey(smart: string | null | undefined): "vol.smart.ok" | "vol.smart.bad" | "vol.smart.none" | "vol.smart.unknown" {
  if (smart === "Verified") return "vol.smart.ok";
  if (smart === "Failing") return "vol.smart.bad";
  if (smart === "Not Supported") return "vol.smart.none";
  return "vol.smart.unknown";
}

/** Perubahan pemakaian sepanjang rentang, dalam poin persen (akhir - awal); null bila kurang dari 2 titik. */
export function usageDelta(points: readonly [number, number][]): number | null {
  if (points.length < 2) return null;
  return Math.round((points[points.length - 1][1] - points[0][1]) * 10) / 10;
}
