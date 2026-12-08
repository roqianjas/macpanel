// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { alertDetail, errMsg, svcDesc, OTHER_ERRORS } from "../serverText";
import { setLang } from "./index";

const repo = join(process.cwd(), "..");

describe("teks server di UI dua bahasa", () => {
  it("pesan offsite ada di kode server dan diterjemahkan di en dan id", () => {
    const go = ["internal/system/backupsched.go", "internal/backup/backup.go"].map((f) => readFileSync(join(repo, f), "utf8")).join("\n");
    const py = readFileSync(join(repo, "cli/labcli/backupdest.py"), "utf8");
    for (const msg of Object.keys(OTHER_ERRORS)) expect(go, `pesan hilang dari kode server: ${msg}`).toContain(msg);
    expect(py).toContain("disk tujuan tidak terpasang atau salinan hilang");
    setLang("en");
    expect(errMsg("disk tujuan tidak terpasang atau salinan hilang")).toMatch(/not mounted/);
    setLang("id");
    expect(errMsg("disk tujuan tidak terpasang atau salinan hilang")).toMatch(/tidak terpasang/);
    expect(errMsg("pesan yang tidak dikenal")).toBe("pesan yang tidak dikenal");
    setLang("en");
    expect(errMsg("arsip tidak ada (disk lokasinya mungkin sedang tidak terpasang)")).toMatch(/not available.*unplugged/);
    expect(errMsg("gagal membaca isi arsip")).toMatch(/Could not read/);
    setLang("id");
    expect(errMsg("arsip tidak ada (disk lokasinya mungkin sedang tidak terpasang)")).toMatch(/tidak tersedia.*dicabut/);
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
