/** Lokasi backup tunggal: tipe dari `lab backup loc list` dan aturan pilih/pindah. Daftar disk berasal dari sistem, tidak ada nama yang ditulis tetap. */

export const INTERNAL = "internal";

export interface BackupLoc {
  id: string;
  /** Nama disk (dari /Volumes); kosong untuk disk internal. */
  name: string;
  kind: "internal" | "external";
  mounted: boolean;
  active: boolean;
  /** Jumlah backup tercatat di katalog untuk lokasi ini. */
  count: number;
  fs: string;
  total: number;
  free: number;
  writable: boolean;
  /** Format tanpa izin berkas (exFAT/FAT/NTFS): isi backup bisa dibaca siapa pun yang mencolok disk. */
  weak_perms: boolean;
  /** Backup yang ditemukan langsung di disk ini (mis. dari pemakaian sebelumnya). */
  found: number;
  /** false: nama disk memuat karakter di luar pola aman (mis. tanda kurung), server menolaknya. */
  supported?: boolean;
}

export interface LocsResponse {
  active: string;
  locations: BackupLoc[];
}

export type Pick = "ok" | "unmounted" | "readonly" | "unsupported";

/** Bisa dipilih? Disk yang dicabut atau tidak bisa ditulis tetap tampil (agar daftar tidak menghilang) tetapi tidak bisa dipilih. */
export function pickable(l: BackupLoc): Pick {
  if (!l.mounted) return "unmounted";
  if (!l.writable) return "readonly";
  if (l.supported === false) return "unsupported";
  return "ok";
}

const FS: Record<string, string> = { exfat: "exFAT", apfs: "APFS", msdos: "FAT", ntfs: "NTFS", hfs: "HFS+" };
export const fsLabel = (fs: string): string => FS[fs] ?? (fs ? fs.toUpperCase() : "");

/** Nama tampilan sebuah id lokasi: internal diterjemahkan, disk memakai namanya (tanpa awalan /Volumes/). */
export function locLabel(id: string, internalLabel: string): string {
  return id === INTERNAL ? internalLabel : id.replace(/^\/Volumes\//, "");
}

export interface RowLoc {
  loc: string;
  available: boolean;
}

/** Baris backup yang bisa dipindahkan ke lokasi aktif: terbaca sekarang dan belum di lokasi aktif. */
export const canMove = (r: RowLoc, active: string): boolean => r.available && r.loc !== active;

/** Lokasi aktif dari daftar; null selama belum termuat. */
export const activeOf = (d: LocsResponse | null | undefined): BackupLoc | null => d?.locations.find((l) => l.active) ?? null;
