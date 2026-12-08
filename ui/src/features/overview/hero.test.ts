import { describe, expect, it } from "vitest";
import { heroOf, type HeroSvc } from "./hero";

const s = (label: string, o: Partial<HeroSvc> = {}): HeroSvc => ({ label, installed: true, optional: false, state: "running", ...o });

describe("heroOf", () => {
  it("semua berjalan: all", () => {
    const h = heroOf([s("nginx"), s("php"), s("mailpit", { optional: true })]);
    expect(h).toMatchObject({ kind: "all", running: 3, total: 3 });
  });
  it("opsional sengaja mati: core, bukan all (kasus 17 dari 19 yang bertentangan dengan judul)", () => {
    const h = heroOf([s("nginx"), s("Apache", { optional: true, state: "stopped" }), s("Docker", { optional: true, state: "stopped" })]);
    expect(h.kind).toBe("core");
    expect(h.running).toBe(1);
    expect(h.total).toBe(3);
    expect(h.offOptional.map((x) => x.label)).toEqual(["Apache", "Docker"]);
  });
  it("layanan inti mati: bad, walau opsional juga mati", () => {
    const h = heroOf([s("nginx", { state: "stopped" }), s("Apache", { optional: true, state: "stopped" })]);
    expect(h.kind).toBe("bad");
    expect(h.bad.map((x) => x.label)).toEqual(["nginx"]);
  });
  it("yang tidak terpasang tidak dihitung", () => {
    const h = heroOf([s("nginx"), s("Redis", { installed: false, state: "running" }), s("Memcached", { installed: false, optional: true, state: "stopped" })]);
    expect(h).toMatchObject({ kind: "all", total: 1, running: 1 });
  });
});
