// Model murni (tanpa React) untuk tab Proxy. Diuji di model.test.ts.

export type WarpState = "connected" | "connecting" | "disconnected" | "unavailable";

export interface WarpStatus {
  installed: boolean;
  cli: boolean;
  registered: boolean;
  state: WarpState;
  reason: string;
  mode: string;
  mode_raw: string;
  mode_safe: boolean;
  proxy_port: number;
  proxy_alive: boolean;
  sysproxy: {
    enabled: boolean;
    services: { service: string; enabled: boolean; server: string; port: number; foreign: boolean }[];
    guard: boolean;
    bypass: string[];
    auto_off?: { at: number } | null;
  };
  safe_modes: string[];
  proxy_url: string;
  docker_proxy_url: string;
}

export interface IpSide {
  ip: string;
  colo: string;
  warp: string;
  error: string;
}

export interface IpCheck {
  direct: IpSide;
  proxy: IpSide;
  hidden: boolean;
  at: number;
}

export type Phase = "notinstalled" | "unregistered" | "unsafe" | "off" | "connecting" | "dns" | "ready";

/** Satu kata untuk keadaan WARP. Urutan penting: mode tidak aman lebih penting daripada tersambung atau tidak. */
export function phase(w: WarpStatus): Phase {
  if (!w.installed || !w.cli) return "notinstalled";
  if (!w.registered) return "unregistered";
  if (!w.mode_safe) return "unsafe";
  if (w.state === "connecting") return "connecting";
  if (w.state !== "connected") return "off";
  return w.mode === "proxy" && w.proxy_alive ? "ready" : "dns";
}

/** Proxy sistem hanya masuk akal bila proxy WARP benar-benar melayani. */
export function canSysproxy(w: WarpStatus): boolean {
  return w.state === "connected" && w.mode === "proxy" && w.proxy_alive;
}

export function foreignServices(w: WarpStatus): string[] {
  return w.sysproxy.services.filter((s) => s.foreign).map((s) => s.service);
}

export const PHASE_TONE: Record<Phase, "ok" | "warn" | "bad" | "mute" | "info"> = {
  notinstalled: "mute",
  unregistered: "warn",
  unsafe: "bad",
  off: "mute",
  connecting: "info",
  dns: "warn",
  ready: "ok",
};

/** Waktu uji IP dalam detik lalu; nilai di masa depan dianggap 0. */
export function ageSeconds(at: number, nowMs: number): number {
  return Math.max(0, Math.floor(nowMs / 1000 - at));
}

export interface AppProxy {
  id: string;
  name: string;
  state: string;
  supported: boolean;
  available: boolean;
  reason: string;
  uses_warp: boolean;
  other: boolean;
  value: string;
  login: boolean;
  reachable: boolean | null;
  kind?: "compose";
  external?: boolean;
  services?: string[];
}

export type AppMode = "warp" | "other" | "direct" | "unavailable";

/** Cara aplikasi keluar sekarang. `other` = proxy milik pengguna sendiri (disimpan dan dikembalikan saat WARP dimatikan untuk aplikasi itu). */
export function appMode(a: AppProxy): AppMode {
  if (!a.available) return "unavailable";
  if (a.uses_warp) return "warp";
  return a.other ? "other" : "direct";
}

/** Alasan sakelar tidak bisa dinyalakan, atau "" bila boleh. Mematikan selalu boleh. */
export function appBlockReason(a: AppProxy, w: Pick<WarpStatus, "proxy_alive">): "unavailable" | "nowarp" | "unreachable" | "" {
  if (!a.available) return "unavailable";
  if (a.uses_warp) return "";
  if (!w.proxy_alive) return "nowarp";
  if (a.reachable === false) return "unreachable";
  return "";
}
