import { t } from "./i18n";
import { LOCALES, currentLang } from "./i18n";

/** Teks yang dibuat server: terjemahkan lewat kunci stabil (id layanan, kode peringatan); bila belum ada terjemahannya pakai teks server apa adanya. */
const has = (k: string) => k in (LOCALES[currentLang()]?.messages ?? {});

export const svcDesc = (id: string, fallback: string) => (has(`svc.desc.${id}`) ? t(`svc.desc.${id}`) : fallback);

export interface AlertLike { title: string; detail: string; code?: string; args?: Record<string, string | number> }
export const alertTitle = (a: AlertLike) => (a.code && has(`alert.${a.code}.t`) ? t(`alert.${a.code}.t`, a.args) : a.title);
export const alertDetail = (a: AlertLike) => (a.code && has(`alert.${a.code}.d`) ? t(`alert.${a.code}.d`, a.args) : a.detail);

export interface CleanRow { id: string; label: string; why?: string; cost?: string }
const ck = (id: string, s: "l" | "w" | "c") => `clean.cat.${id.replace(/:/g, "-")}.${s}`;
/** Katalog pembersihan: nama, alasan, dan akibat diterjemahkan lewat id entri; entri terdeteksi (tanpa kunci) memakai teks server. */
export const cleanLabel = (r: CleanRow) => (has(ck(r.id, "l")) ? t(ck(r.id, "l")) : r.label);
export const cleanWhy = (r: CleanRow) => (has(ck(r.id, "w")) ? t(ck(r.id, "w")) : (r.why ?? ""));
export const cleanCost = (r: CleanRow) => (has(ck(r.id, "c")) ? t(ck(r.id, "c")) : (r.cost ?? ""));
