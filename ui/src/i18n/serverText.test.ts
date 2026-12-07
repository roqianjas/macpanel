// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { alertDetail, errMsg, svcDesc, OTHER_ERRORS } from "../serverText";
import { setLang } from "./index";

const repo = join(process.cwd(), "..");

describe("teks server di UI dua bahasa", () => {
  it("pesan offsite ada di kode server dan diterjemahkan di en dan id", () => {
    const go = readFileSync(join(repo, "internal/system/backupsched.go"), "utf8");
    const py = readFileSync(join(repo, "cli/labcli/backupdest.py"), "utf8");
    for (const msg of Object.keys(OTHER_ERRORS)) {
      expect(go).toContain(msg);
      expect(py).toContain(msg);
    }
    setLang("en");
    expect(errMsg("disk tujuan tidak terpasang atau salinan hilang")).toMatch(/not mounted/);
    setLang("id");
    expect(errMsg("disk tujuan tidak terpasang atau salinan hilang")).toMatch(/tidak terpasang/);
    expect(errMsg("pesan yang tidak dikenal")).toBe("pesan yang tidak dikenal");
  });

  it("detail peringatan offsite menerjemahkan galat server", () => {
    setLang("en");
    const d = alertDetail({ title: "x", detail: "mentah", code: "backup.offsite", args: { err: "disk tujuan tidak terpasang atau salinan hilang" } });
    expect(d).toMatch(/not mounted/);
    expect(d).not.toMatch(/tidak/);
  });

  it("layanan php versi baru memakai deskripsi terjemahan, bukan teks Indonesia server", () => {
    setLang("en");
    expect(svcDesc("php-8.9", "Pool dev (unix socket); log master FPM")).toMatch(/Dev pool/);
    expect(svcDesc("zz-tak-dikenal", "teks server")).toBe("teks server");
    setLang("id");
    expect(svcDesc("php-8.9", "x")).toMatch(/Pool dev/);
  });
});
