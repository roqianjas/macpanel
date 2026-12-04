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
