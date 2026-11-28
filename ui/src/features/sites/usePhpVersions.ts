import { useEffect, useState } from "react";
import { get } from "../../api";

/** Versi PHP cadangan bila daftar belum termuat atau gagal dibaca. Daftar nyata datang dari server, jadi 8.6, 8.7, dst. muncul sendiri. */
export const PHP_FALLBACK = ["8.2", "8.3", "8.4", "8.5"];

export const sortVersions = (vs: readonly string[]): string[] => [...new Set(vs)].sort((a, b) => a.split(".").map(Number).reduce((d, x, i) => d || x - Number(b.split(".")[i]), 0));

/** Daftar versi PHP untuk pilihan formulir: yang terpasang di server (terurut menurut angka); cadangan statis sampai termuat. */
export function usePhpVersions(): string[] {
  const [vs, setVs] = useState<string[]>(PHP_FALLBACK);
  useEffect(() => {
    let off = false;
    get<{ php: { version: string; installed: boolean }[] }>("/api/php")
      .then((r) => {
        const got = r.php.filter((p) => p.installed).map((p) => p.version);
        if (!off && got.length > 0) setVs(sortVersions(got));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  return vs;
}

/** a >= b untuk versi "mayor.minor" (angka, bukan teks: 8.10 lebih baru dari 8.5). */
export const phpAtLeast = (a: string, b: string): boolean => {
  const [a1 = 0, a2 = 0] = a.split(".").map(Number);
  const [b1 = 0, b2 = 0] = b.split(".").map(Number);
  return a1 > b1 || (a1 === b1 && a2 >= b2);
};
