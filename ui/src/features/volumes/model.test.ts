import { describe, expect, it } from "vitest";
import { fullness, usedPct } from "./model";

describe("usedPct", () => {
  it("membulatkan dan membatasi 0-100", () => {
    expect(usedPct({ total: 200, used: 50 })).toBe(25);
    expect(usedPct({ total: 3, used: 1 })).toBe(33);
    expect(usedPct({ total: 10, used: 99 })).toBe(100);
    expect(usedPct({ total: 10, used: -5 })).toBe(0);
  });
  it("ukuran 0 atau tidak diketahui = 0, bukan NaN", () => {
    expect(usedPct({ total: 0, used: 0 })).toBe(0);
    expect(usedPct({ total: Number.NaN, used: 5 })).toBe(0);
  });
});

describe("fullness", () => {
  it("batas 85 dan 95", () => {
    expect(fullness(84)).toBe("ok");
    expect(fullness(85)).toBe("warn");
    expect(fullness(94)).toBe("warn");
    expect(fullness(95)).toBe("bad");
  });
});
