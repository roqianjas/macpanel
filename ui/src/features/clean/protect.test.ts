import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OLD_DAYS, SKIP_CODES, installerBytes, olderThan, isMasked, parseHistory, parseLarge, skipList, skipReason, tierBytes, type Scan } from "./model";
import en from "../../i18n/locales/parts/system.en";
import id from "../../i18n/locales/parts/system.id";

const row = (rid: string, tier: "safe" | "careful", bytes: number) => ({ id: rid, label: rid, tier, bytes, complete: true, why: "", cost: "", paths: [] });
const scan: Scan = { at: 1, safe_bytes: 0, careful_bytes: 0, disk_free: 1, rows: [row("a", "safe", 100), row("b", "safe", 40), row("bk:x", "careful", 7)] };

describe("alasan dilewati berkode", () => {
  it("memakai terjemahan untuk kode dikenal dan cadangan teks CLI untuk yang tidak", () => {
    expect(skipReason({ id: "a", reason: "teks cli", code: "protected" })).not.toBe("teks cli");
    expect(skipReason({ id: "a", reason: "teks cli", code: "busy", args: { procs: "node" } })).toContain("node");
    expect(skipReason({ id: "a", reason: "teks cli", code: "refused" })).toBe("teks cli");
    expect(skipReason({ id: "a", reason: "teks cli", code: "kode-baru" })).toBe("teks cli");
    expect(skipReason({ id: "a", reason: "teks cli" })).toBe("teks cli");
    expect(skipList([{ id: "a", reason: "x", code: "protected" }, { id: "b", reason: "y" }])).toMatch(/^a \(.+\); b \(y\)$/);
  });
  it("SKIP_CODES sama persis dengan kode di cli/labcli/clean.py dan punya terjemahan en + id", () => {
    const py = ["clean.py", "cleaninst.py"].map((f) => readFileSync(new URL(`../../../../cli/labcli/${f}`, import.meta.url), "utf8")).join("\n");
    const used = new Set<string>();
    for (const m of py.matchAll(/skip\(\w+, [^\n]*?"([a-z_]+)"(?:\)|,)/g)) used.add(m[1]);
    for (const m of py.matchAll(/CleanError\([^\n]*?, "([a-z_]+)"/g)) used.add(m[1]);
    used.add("refused");
    expect([...used].filter((c) => c !== "refused").sort()).toEqual([...SKIP_CODES].sort());
    for (const c of SKIP_CODES) {
      expect(Object.keys(en)).toContain(`system.cl.skip.${c}`);
      expect(Object.keys(id)).toContain(`system.cl.skip.${c}`);
    }
  });
});

describe("tierBytes dan riwayat", () => {
  it("tidak menghitung yang dilindungi", () => {
    expect(tierBytes(scan, "safe", new Set())).toBe(140);
    expect(tierBytes(scan, "safe", new Set(["a"]))).toBe(40);
    expect(tierBytes(scan, "careful", new Set(["bk:x"]))).toBe(0);
    expect(tierBytes(null, "safe", new Set())).toBe(0);
  });
  it("parseHistory menolak bentuk salah, bukan menebak", () => {
    const ok = { runs: 1, total_freed: 5, entries: [] };
    expect(parseHistory(ok)).toEqual(ok);
    for (const bad of [null, undefined, "x", 1, {}, { runs: 1, total_freed: 5 }, { runs: "1", total_freed: 5, entries: [] }, { runs: 1, total_freed: NaN, entries: [] }, { runs: 1, total_freed: 5, entries: {} }]) {
      expect(parseHistory(bad)).toBeNull();
    }
  });
});

describe("model installer", () => {
  const rows = [{ id: "in:a", name: "a", where: "Downloads", bytes: 100, age_days: 30 }, { id: "in:b", name: "b", where: "Downloads", bytes: 7, age_days: 29 }];
  it("olderThan memakai batas >= dan ukuran mengabaikan id asing", () => {
    expect(OLD_DAYS).toBe(30);
    expect(olderThan(rows, 30)).toEqual(["in:a"]);
    expect(olderThan(rows, 0)).toEqual(["in:a", "in:b"]);
    expect(olderThan([], 30)).toEqual([]);
    expect(installerBytes(rows, ["in:a", "in:b"])).toBe(107);
    expect(installerBytes(rows, ["in:zzz"])).toBe(0);
    expect(installerBytes(rows, [])).toBe(0);
  });
});

describe("parseLarge", () => {
  const ok = { at: 1, rows: [{ path: "~/a", bytes: 5, age_days: 1 }], total: 5, dirs: 1, unreadable: [], complete: true, truncated: false };
  it("menerima bentuk benar dan menolak yang salah tanpa menebak", () => {
    expect(parseLarge(ok)).toEqual(ok);
    expect(parseLarge({ ...ok, rows: [] })).toEqual({ ...ok, rows: [] });
    for (const bad of [null, undefined, "x", 1, {}, { ...ok, rows: {} }, { ...ok, unreadable: "Desktop" }, { ...ok, unreadable: undefined }, { ...ok, complete: "ya" }, { ...ok, at: "1" }, { ...ok, total: NaN }, { ...ok, dirs: undefined }, { ...ok, rows: [{ path: 1, bytes: 5, age_days: 1 }] }, { ...ok, rows: [{ path: "~/a", bytes: "5", age_days: 1 }] }, { ...ok, rows: [{ path: "~/a", bytes: 5 }] }, { ...ok, rows: [null] }]) {
      expect(parseLarge(bad)).toBeNull();
    }
  });
});

describe("isMasked", () => {
  it("mengenali penanda penyamaran server di mana pun dalam jalur", () => {
    expect(isMasked("~/a/[disamarkan].gguf")).toBe(true);
    expect(isMasked("~/[disamarkan]")).toBe(true);
    expect(isMasked("~/Movies/film.mov")).toBe(false);
    expect(isMasked("")).toBe(false);
  });
});

