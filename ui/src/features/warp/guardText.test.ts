// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../../i18n";

afterEach(() => undefined);

describe("penjaga proxy sistem WARP: teks", () => {
  it("kunci autoOff ada di en dan id dan memakai {time}", () => {
    for (const l of ["en", "id"]) {
      const m = LOCALES[l].messages as Record<string, string>;
      expect(m["warp.sys.autoOff"], l).toContain("{time}");
      expect(m["warp.sys.guard"], l).toMatch(/45/);
      expect(m["warp.sys.guard"], l).toMatch(/30/);
    }
  });

  it("kartu menampilkan pemberitahuan hanya bila proxy mati dan penjaga yang mematikannya", () => {
    const src = readFileSync(join(process.cwd(), "src/features/warp/WarpSection.tsx"), "utf8");
    expect(src).toMatch(/!w\.sysproxy\.enabled && w\.sysproxy\.auto_off/);
    expect(src).toContain('t("warp.sys.autoOff"');
  });
});
