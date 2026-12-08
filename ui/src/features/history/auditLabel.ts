import { LOCALES, currentLang, t } from "../../i18n";

/** Kode aksi audit dari server (login_ok, backup_run, ...) -> kalimat yang bisa dibaca. Kode baru tanpa terjemahan ditampilkan sebagai kata biasa (garis bawah jadi spasi), bukan kode mentah. */
export function auditLabel(action: string): string {
  const key = `audit.act.${action}`;
  if (key in (LOCALES[currentLang()]?.messages ?? {})) return t(key);
  const words = action.replace(/_+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}
