import { describe, expect, it } from "vitest";
import { TAB_KINDS, bulkLibs, rowsFor, tabCounts, upTarget, type U } from "./model";

const u = (kind: U["kind"], name: string, extra: Partial<U> = {}): U => ({ kind, source: "homebrew", name, from: "1", to: "2", pinned: false, major: false, upgradable: true, target: name, note: "", ...extra });

const ITEMS = [
  u("runtime", "php@8.3"),
  u("service", "nginx", { note: "restart" }),
  u("app", "9router", { source: "npm", target: "npm:9router" }),
  u("tool", "gh"),
  u("lib", "nss", { upgradable: false }),
  u("lib", "zstd", { upgradable: false }),
  u("lib", "libpq", { major: true, upgradable: false }),
  u("panel", "macpanel", { source: "git", target: "panel", upgradable: false, behind: 2 }),
];

describe("tab pembaruan", () => {
  it("semua tidak memuat pustaka, tab pustaka memuat semuanya", () => {
    expect(rowsFor(ITEMS, "all").map((x) => x.name)).toEqual(["php@8.3", "nginx", "9router", "gh", "macpanel"]);
    expect(rowsFor(ITEMS, "lib").map((x) => x.name)).toEqual(["nss", "zstd", "libpq"]);
    expect(rowsFor(ITEMS, "app").map((x) => x.name)).toEqual(["9router"]);
  });
  it("hitungan per tab; semua tidak menghitung pustaka", () => {
    expect(tabCounts(ITEMS)).toEqual({ all: 5, runtime: 1, service: 1, app: 1, tool: 1, lib: 3, panel: 1 });
    expect(tabCounts([])).toEqual({ all: 0, runtime: 0, service: 0, app: 0, tool: 0, lib: 0, panel: 0 });
  });
  it("jumlah semua tab (kecuali Semua) sama dengan seluruh item", () => {
    const c = tabCounts(ITEMS);
    expect(TAB_KINDS.reduce((a, k) => a + c[k], 0)).toBe(ITEMS.length);
  });
  it("perbarui semua pustaka melewati yang mayor atau di-pin", () => {
    const b = bulkLibs([...ITEMS, u("lib", "pinned-lib", { pinned: true })]);
    expect(b.ok.map((x) => x.name)).toEqual(["nss", "zstd"]);
    expect(b.major.map((x) => x.name)).toEqual(["libpq", "pinned-lib"]);
    expect(bulkLibs([u("tool", "gh")])).toEqual({ ok: [], major: [] });
  });
  it("target dikirim apa adanya dari server (bukan dibentuk ulang di UI)", () => {
    expect(upTarget(ITEMS[2]!)).toBe("npm:9router");
    expect(upTarget(u("runtime", "pnpm", { source: "mise", target: "mise:pnpm" }))).toBe("mise:pnpm");
  });
});
