// Model murni (tanpa React) untuk bagian firewall di menu Sistem > Keamanan. Diuji di model.test.ts.

export type FwMode = "tailnet" | "none";

export interface FwStatus {
  helper: {
    installed: boolean;
    reachable: boolean;
    version: number | null;
    outdated: boolean;
    pf_enabled: boolean | null;
    active: number[];
    pending: { until: number } | null;
    error: string;
  };
  rustdesk_legacy: boolean;
  ports: { port: number; mode: FwMode }[];
  port_tertulis_diblokir: number[];
  install_cmd: string;
  protected_any: number[];
  protected_none: number[];
  max_revert: number;
}

/** Pengembalian otomatis untuk blokir total (bisa mengunci akses); blokir dari LAN tidak mengunci tailnet. */
export const REVERT_FOR_TOTAL = 60;

export type RuleState = "active" | "pending" | "down";

/** Aturan "aktif" hanya bila helper root membuktikannya di kernel; tertulis saja belum cukup. */
export function ruleState(port: number, helperUp: boolean, active: readonly number[]): RuleState {
  if (!helperUp) return "pending";
  return active.includes(port) ? "active" : "down";
}

export function parsePort(s: string): number | null {
  const v = s.trim();
  if (!/^[0-9]{1,5}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= 65535 ? n : null;
}

/** Alasan port tidak boleh dipakai dengan mode itu, atau "" bila boleh. Helper tetap penentu akhir. */
export function protectedReason(port: number, mode: FwMode, fw: Pick<FwStatus, "protected_any" | "protected_none">): "any" | "none" | "" {
  if (fw.protected_any.includes(port)) return "any";
  if (mode === "none" && fw.protected_none.includes(port)) return "none";
  return "";
}

export function secondsLeft(until: number, nowMs: number): number {
  return Math.max(0, Math.ceil(until - nowMs / 1000));
}

/** Helper siap dipakai dari panel: terpasang, menjawab, dan versinya cocok. */
export function helperReady(fw: Pick<FwStatus, "helper">): boolean {
  return fw.helper.reachable && !fw.helper.outdated;
}

export function revertFor(mode: FwMode): number {
  return mode === "none" ? REVERT_FOR_TOTAL : 0;
}
