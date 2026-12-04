import { describe, expect, it } from "vitest";
import { ageSeconds, appBlockReason, appMode, canSysproxy, foreignServices, phase, type AppProxy, type WarpStatus } from "./model";

const base: WarpStatus = {
  installed: true, cli: true, registered: true, state: "connected", reason: "", mode: "proxy", mode_raw: "WarpProxy on port 40000", mode_safe: true,
  proxy_port: 40000, proxy_alive: true,
  sysproxy: { enabled: false, services: [{ service: "Wi-Fi", enabled: false, server: "", port: 0, foreign: false }], guard: false, bypass: ["*.lab"] },
  safe_modes: ["proxy", "doh", "dot"], proxy_url: "socks5://127.0.0.1:40000", docker_proxy_url: "socks5://host.docker.internal:40000",
};
const w = (o: Partial<WarpStatus>): WarpStatus => ({ ...base, ...o });

describe("phase", () => {
  it("siap hanya bila tersambung, mode proxy, dan proxy melayani", () => {
    expect(phase(base)).toBe("ready");
    expect(phase(w({ proxy_alive: false }))).toBe("dns");
    expect(phase(w({ mode: "doh" }))).toBe("dns");
  });
  it("mode tidak aman mengalahkan status tersambung", () => {
    expect(phase(w({ mode: "warp", mode_safe: false }))).toBe("unsafe");
    expect(phase(w({ mode: "warp", mode_safe: false, state: "disconnected" }))).toBe("unsafe");
  });
  it("belum terpasang atau belum terdaftar", () => {
    expect(phase(w({ installed: false }))).toBe("notinstalled");
    expect(phase(w({ cli: false }))).toBe("notinstalled");
    expect(phase(w({ registered: false }))).toBe("unregistered");
  });
  it("terputus dan menyambung", () => {
    expect(phase(w({ state: "disconnected" }))).toBe("off");
    expect(phase(w({ state: "unavailable" }))).toBe("off");
    expect(phase(w({ state: "connecting" }))).toBe("connecting");
  });
});

describe("canSysproxy", () => {
  it("butuh tersambung, mode proxy, dan proxy hidup sekaligus", () => {
    expect(canSysproxy(base)).toBe(true);
    expect(canSysproxy(w({ state: "disconnected" }))).toBe(false);
    expect(canSysproxy(w({ mode: "doh" }))).toBe(false);
    expect(canSysproxy(w({ proxy_alive: false }))).toBe(false);
  });
});

describe("foreignServices", () => {
  it("mendaftar layanan yang sudah memakai proxy milik orang lain", () => {
    const x = w({ sysproxy: { ...base.sysproxy, services: [{ service: "Wi-Fi", enabled: false, server: "p", port: 1, foreign: true }, { service: "Ethernet", enabled: false, server: "", port: 0, foreign: false }] } });
    expect(foreignServices(x)).toEqual(["Wi-Fi"]);
    expect(foreignServices(base)).toEqual([]);
  });
});

describe("ageSeconds", () => {
  it("tidak negatif", () => {
    expect(ageSeconds(100, 160_000)).toBe(60);
    expect(ageSeconds(200, 100_000)).toBe(0);
  });
});

const app = (o: Partial<AppProxy>): AppProxy => ({ id: "scopeweaver", name: "ScopeWeaver", state: "running", supported: true, available: true, reason: "", uses_warp: false, other: false, value: "", login: false, reachable: true, ...o });

describe("appMode", () => {
  it("membedakan WARP, proxy lain, langsung, dan tidak tersedia", () => {
    expect(appMode(app({}))).toBe("direct");
    expect(appMode(app({ uses_warp: true }))).toBe("warp");
    expect(appMode(app({ other: true, value: "http://p:1" }))).toBe("other");
    expect(appMode(app({ available: false }))).toBe("unavailable");
  });
});

describe("appBlockReason", () => {
  it("menyalakan butuh proxy WARP hidup dan container yang bisa menjangkaunya", () => {
    expect(appBlockReason(app({}), { proxy_alive: true })).toBe("");
    expect(appBlockReason(app({}), { proxy_alive: false })).toBe("nowarp");
    expect(appBlockReason(app({ reachable: false }), { proxy_alive: true })).toBe("unreachable");
    expect(appBlockReason(app({ available: false }), { proxy_alive: true })).toBe("unavailable");
  });
  it("mematikan tidak pernah diblokir oleh keadaan WARP", () => {
    expect(appBlockReason(app({ uses_warp: true }), { proxy_alive: false })).toBe("");
    expect(appBlockReason(app({ uses_warp: true, reachable: false }), { proxy_alive: false })).toBe("");
  });
});
