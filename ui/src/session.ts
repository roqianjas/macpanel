import { setCsrf, setRole } from "./api";
import { isLang, setLang, setTld } from "./i18n";
import { setMe } from "./features/profile/avatar";

/** Jawaban GET /api/me. */
export interface MeResp { user: string; csrf?: string; role?: string; must_change?: boolean; display_name?: string; avatar?: string; lang?: string; tld?: string }

/** Menerapkan /api/me ke semua penyimpan global: dipakai saat halaman dibuka DAN setelah login,
 *  supaya keduanya tidak pernah berbeda (dulu jalur login lupa nama/avatar, sehingga profil tampil "?" sampai reload). */
export function applyMe(r: MeResp): { role: string; mustChange: boolean } {
  if (r.lang && isLang(r.lang)) setLang(r.lang);
  setTld(r.tld);
  setMe({ user: r.user, display_name: r.display_name ?? "", avatar: r.avatar ?? "" });
  if (r.csrf) setCsrf(r.csrf);
  const role = r.role ?? "admin";
  setRole(role);
  return { role, mustChange: !!r.must_change };
}

/** Setelah keluar: lupakan profil akun sebelumnya, supaya akun berikutnya tidak sempat melihat nama yang lama. */
export function clearMe() {
  setMe({ user: "", display_name: "", avatar: "" });
}
