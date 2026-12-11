import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Regresi: jalur login dulu membaca /api/me sendiri tanpa nama/avatar, jadi profil tampil "?" sampai reload.
// Kedua jalur (buka halaman dan setelah login) wajib lewat applyMe, dan keluar wajib clearMe.
const src = readFileSync(join(__dirname, "App.tsx"), "utf8");

describe("App memakai satu jalur sesi", () => {
  it("buka halaman dan login sama-sama memanggil applyMe", () => {
    expect(src.match(/applyMe\(/g)?.length).toBe(2);
    const login = src.slice(src.indexOf("<Login onDone"));
    expect(login.slice(0, login.indexOf("/>"))).toMatch(/applyMe\(r\)/);
  });
  it("tidak ada lagi pengisian profil di luar applyMe", () => {
    expect(src).not.toMatch(/setLang\(|setTld\(|setRole\(/);
  });
  it("keluar dan sesi habis melupakan profil", () => {
    expect(src.match(/clearMe\(\)/g)?.length).toBe(2);
  });
});
