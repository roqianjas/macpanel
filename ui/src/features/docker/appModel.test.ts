import { describe, expect, it } from "vitest";
import { defaultRef, installable, removable, removeReady, siteUrl, stateTone, type AppInfo } from "./appModel";

const app = (o: Partial<AppInfo> = {}): AppInfo => ({ id: "scopeweaver", name: "ScopeWeaver", desc: "", state: "not_installed", ref: "", site: "", containers: 0, running: 0, data_kept: false, ...o });

describe("katalog aplikasi Docker", () => {
  it("versi bawaan: tag pertama (terbaru), bukan cabang", () => {
    expect(defaultRef([{ ref: "v0.9.6", kind: "tag" }, { ref: "v0.9.2", kind: "tag" }, { ref: "main", kind: "branch" }])).toBe("v0.9.6");
    expect(defaultRef([{ ref: "main", kind: "branch" }])).toBe("main");
    expect(defaultRef([])).toBeNull();
  });
  it("pasang hanya saat Docker jalan dan belum terpasang", () => {
    expect(installable(app(), true)).toBe(true);
    expect(installable(app({ state: "removed" }), true)).toBe(true);
    expect(installable(app(), false)).toBe(false);
    expect(installable(app({ state: "running" }), true)).toBe(false);
    expect(installable(app({ state: "stopped" }), true)).toBe(false);
  });
  it("hapus: butuh Docker bila masih ada container; sisa data bisa dibersihkan tanpa Docker", () => {
    expect(removable(app({ state: "running" }), true)).toBe(true);
    expect(removable(app({ state: "running" }), false)).toBe(false);
    expect(removable(app({ state: "stopped" }), true)).toBe(true);
    expect(removable(app({ state: "removed" }), false)).toBe(true);
    expect(removable(app({ state: "not_installed" }), true)).toBe(false);
  });
  it("hapus data wajib ketik ulang id, tepat sama", () => {
    expect(removeReady(false, "", "scopeweaver")).toBe(true);
    expect(removeReady(true, "", "scopeweaver")).toBe(false);
    expect(removeReady(true, "scopeweave", "scopeweaver")).toBe(false);
    expect(removeReady(true, "ScopeWeaver", "scopeweaver")).toBe(false);
    expect(removeReady(true, "scopeweaver", "scopeweaver")).toBe(true);
  });
  it("nada status tidak hanya warna: running ok, stopped warn, sisanya redup", () => {
    expect([stateTone("running"), stateTone("stopped"), stateTone("removed"), stateTone("not_installed")]).toEqual(["ok", "warn", "mute", "mute"]);
  });
  it("tautan situs hanya untuk nama host yang wajar", () => {
    expect(siteUrl("scopeweaver.lab")).toBe("https://scopeweaver.lab");
    for (const bad of ["", "x;id", "javascript:alert(1)", "a b", "-x", "http://evil"]) expect(siteUrl(bad)).toBeNull();
  });
});
