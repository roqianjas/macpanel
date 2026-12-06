import { useSyncExternalStore } from "react";
import idBase from "./locales/id";
import enBase from "./locales/en";

// Kamus dibagi: berkas dasar (locales/id.ts, en.ts) + potongan per area (locales/parts/<area>.id.ts, <area>.en.ts) yang dimuat otomatis.
// Satu area = satu berkas sehingga banyak orang bisa menerjemahkan bersamaan tanpa konflik. Kunci dijaga tes (i18n.test.ts), bukan tipe.
const gather = (mods: Record<string, { default: Record<string, string> }>) => Object.assign({}, ...Object.values(mods).map((m) => m.default)) as Record<string, string>;
const id: Record<string, string> = { ...idBase, ...gather(import.meta.glob("./locales/parts/*.id.ts", { eager: true })) };
const en: Record<string, string> = { ...enBase, ...gather(import.meta.glob("./locales/parts/*.en.ts", { eager: true })) };

// Menambah bahasa: salin locales/id.ts menjadi locales/<kode>.ts, terjemahkan nilainya, lalu daftarkan satu baris di LOCALES.
// Tes i18n.test.ts menjaga setiap bahasa punya kunci yang sama dengan id (bahasa dasar) dan placeholder {x} yang sama.
export type Messages = Record<string, string>;
export const LOCALES: Record<string, { label: string; native: string; messages: Messages }> = {
  id: { label: "Indonesian", native: "Bahasa Indonesia", messages: id },
  en: { label: "English", native: "English", messages: en },
};
export const DEFAULT_LANG = "id";
const KEY = "panel-lang";
export type Key = string;

let mem: string | null = null; // cadangan bila penyimpanan terblokir
const subs = new Set<() => void>();
export const isLang = (v: unknown): v is string => typeof v === "string" && Object.prototype.hasOwnProperty.call(LOCALES, v);

/** Urutan: pilihan tersimpan di browser (diselaraskan dengan akun saat masuk) > bahasa browser > bawaan. */
export function currentLang(): string {
  let s: string | null = null;
  try {
    s = localStorage.getItem(KEY);
  } catch {
    /* penyimpanan terblokir (mode privat) */
  }
  if (!s) s = mem;
  if (isLang(s)) return s;
  const nav = (typeof navigator === "undefined" ? "" : navigator.language || "").slice(0, 2).toLowerCase();
  return isLang(nav) ? nav : DEFAULT_LANG;
}

export function setLang(l: string) {
  if (!isLang(l)) return;
  mem = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* tetap berlaku untuk sesi ini */
  }
  if (typeof document !== "undefined") document.documentElement.lang = l;
  subs.forEach((f) => f());
}

// Akhiran domain lokal global (.lab, .test, ...). Sumbernya server (/api/me); sebelum masuk ditebak dari alamat panel.<akhiran>.
let tldMem = "";
const TLD_OK = /^[a-z]([a-z0-9-]{0,18}[a-z0-9])?(\.[a-z]([a-z0-9-]{0,18}[a-z0-9])?){0,2}$/;
const guessTld = () => {
  const m = typeof location === "undefined" ? null : /^panel\.(.+)$/.exec(location.hostname);
  return m && TLD_OK.test(m[1]) ? m[1] : "lab";
};
export const currentTld = () => tldMem || guessTld();
export function setTld(v: string | undefined | null) {
  if (v && TLD_OK.test(v) && v !== tldMem) {
    tldMem = v;
    subs.forEach((f) => f());
  }
}

/** Ganti {nama} dari vars; {tld} terisi otomatis dengan akhiran domain lokal yang berlaku bila tidak diberikan. */
export function format(msg: string, vars?: Record<string, string | number>): string {
  return msg.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : k === "tld" ? currentTld() : m));
}

/** Jamak: bila vars.n angka dan ada kunci "<key>.one", bentuk itu dipakai saat Intl.PluralRules(bahasa) menyebut "one". Bahasa lain boleh menambah ".few"/".many". */
export function translate(lang: string, key: Key, vars?: Record<string, string | number>): string {
  const msgs = LOCALES[lang]?.messages ?? LOCALES[DEFAULT_LANG].messages;
  let k: string = key;
  const n = vars?.n;
  if (typeof n === "number") {
    try {
      const form = new Intl.PluralRules(lang).select(n);
      if (form !== "other" && `${key}.${form}` in msgs) k = `${key}.${form}`;
    } catch {
      /* kode bahasa tak dikenal Intl: pakai bentuk dasar */
    }
  }
  const m = (msgs as Record<string, string>)[k] ?? (LOCALES[DEFAULT_LANG].messages as Record<string, string>)[k] ?? key;
  return format(m, vars);
}

export const t = (key: Key, vars?: Record<string, string | number>) => translate(currentLang(), key, vars);

/** Hook: komponen dirender ulang saat bahasa berganti. */
export function useT() {
  const lang = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), currentLang);
  return (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);
}
export const useLang = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), currentLang);

/** Tag locale untuk Intl/tanggal. id->id-ID, en->en-US; bahasa lain memakai kodenya sendiri. */
export const localeTag = () => ({ id: "id-ID", en: "en-US" } as Record<string, string>)[currentLang()] ?? currentLang();
/** Pemisah desimal bahasa saat ini (koma untuk id, titik untuk en). */
export const decimalSep = () => (1.5).toLocaleString(localeTag()).charAt(1);
