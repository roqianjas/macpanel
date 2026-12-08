// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { BackupLoc, LocsResponse } from "./model";

let reply: unknown;
let postErr: Error | null = null;
const posts: { u: string; b: unknown }[] = [];
vi.mock("../../api", () => ({
  get: async () => {
    if (reply instanceof Error) throw reply;
    return reply;
  },
  post: async (u: string, b: unknown) => {
    posts.push({ u, b });
    if (postErr) throw postErr;
    return {};
  },
  errText: (e: unknown) => String(e),
  fmtTime: (n: number) => String(n),
}));

import LocationCard, { useLocations } from "./LocationCard";

const loc = (o: Partial<BackupLoc>): BackupLoc => ({ id: "/Volumes/SSD - Ext", name: "SSD - Ext", kind: "external", mounted: true, active: false, count: 0, fs: "apfs", total: 240e9, free: 200e9, writable: true, weak_perms: false, found: 0, ...o });
const internal = (o: Partial<BackupLoc> = {}) => loc({ id: "internal", name: "", kind: "internal", active: true, count: 1, ...o });
const data = (locations: BackupLoc[]): LocsResponse => ({ active: locations.find((l) => l.active)?.id ?? "internal", locations });
const radios = () => [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")];
const useBtn = () => screen.getAllByRole("button").find((b) => /Use this location|Pakai lokasi ini/.test(b.textContent ?? "")) as HTMLButtonElement;

function Host({ legacy = "", onChanged = () => {} }: { legacy?: string; onChanged?: () => void }) {
  const q = useLocations();
  return <LocationCard q={q} legacyOffsite={legacy} onChanged={onChanged} />;
}
const show = async (locs: BackupLoc[], props: { legacy?: string; onChanged?: () => void } = {}) => {
  reply = data(locs);
  render(<Host {...props} />);
  await waitFor(() => expect(radios().length).toBe(locs.length));
};

describe("kartu Lokasi backup", () => {
  beforeEach(() => { reply = null; postErr = null; posts.length = 0; });
  afterEach(cleanup);

  it("daftar dibaca dari data: internal, disk terpasang dengan format dan sisa ruang, lokasi aktif bertanda", async () => {
    await show([internal(), loc({}), loc({ id: "/Volumes/Seagate", name: "Seagate", fs: "exfat", weak_perms: true })]);
    expect(radios().map((r) => r.checked)).toEqual([true, false, false]);
    const txt = document.querySelector(".loc-list")!.textContent!;
    expect(txt).toMatch(/Internal disk|Disk internal/);
    expect(txt).toContain("SSD - Ext");
    expect(txt).toContain("Seagate");
    expect(txt).toMatch(/APFS/);
    expect(txt).toMatch(/exFAT/);
    expect([...document.querySelectorAll(".loc-opt .fs-tag")].map((e) => e.textContent)).toEqual(["APFS", "APFS", "exFAT"]);
    expect(document.querySelectorAll(".loc-opt .chip").length).toBe(1); // hanya penanda "Dipakai"; format bukan status
    expect(txt).toMatch(/In use|Dipakai/);
  });

  it("lokasi yang sedang dipakai: tombol nonaktif DAN alasan tertulis; tidak ada peringatan disk-internal ganda (banner halaman sudah ada)", async () => {
    await show([internal(), loc({})]);
    expect(useBtn().disabled).toBe(true);
    expect(document.body.textContent).toMatch(/already in use|sudah dipakai/);
    expect(document.querySelectorAll(".alert-warn, .alert.warn").length).toBe(0);
  });

  it("memilih disk internal saat disk eksternal aktif: peringatan internal tampil, alasan 'sudah dipakai' tidak", async () => {
    await show([internal({ active: false }), loc({ active: true })]);
    fireEvent.click(radios()[0]);
    expect(document.body.textContent).toMatch(/not a real backup|bukan backup sungguhan/);
    expect(document.body.textContent).not.toMatch(/already in use|sudah dipakai/);
    expect(useBtn().disabled).toBe(false);
  });

  it("tiap lokasi menampilkan folder backup-nya, dan ringkasan menyebut ke mana backup baru disimpan", async () => {
    await show([
      internal({ path: "~/MacPanel/backup/staging" }),
      loc({ path: "/Volumes/SSD - Ext/macmini-backup" }),
      loc({ id: "/Volumes/Lama", name: "Lama", mounted: false, fs: "", path: "/Volumes/Lama/macmini-backup" }),
    ]);
    expect([...document.querySelectorAll(".loc-opt .row-path")].map((e) => e.textContent!.replace(/^.*?: /, ""))).toEqual(["~/MacPanel/backup/staging", "/Volumes/SSD - Ext/macmini-backup", "/Volumes/Lama/macmini-backup"]);
    const now = document.querySelector(".loc-now")!;
    expect(now.textContent).toMatch(/Internal disk|Disk internal/);
    expect(now.textContent).toContain("~/MacPanel/backup/staging");
    expect(now.textContent).toMatch(/New backups are saved to|Backup baru disimpan di/);
  });

  it("tanpa data path (server lama) kartu tetap tampil tanpa baris path", async () => {
    await show([internal(), loc({})]);
    expect(document.querySelectorAll(".loc-opt .row-path")).toHaveLength(0);
  });

  it("exFAT memperingatkan izin berkas, APFS tidak", async () => {
    await show([internal(), loc({}), loc({ id: "/Volumes/Seagate", name: "Seagate", fs: "exfat", weak_perms: true })]);
    const notes = [...document.querySelectorAll(".loc-note")].map((n) => n.textContent!);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/exFAT/);
    expect(notes[0]).toMatch(/permissions|izin berkas/);
    expect(document.querySelectorAll(".loc-opt")[1].querySelector(".loc-note")).toBeNull();
  });

  it("disk dicabut tetap ada di daftar, tidak bisa dipilih, dengan keterangan dan jumlah yang diingat", async () => {
    await show([internal({ active: false }), loc({ active: true, mounted: false, count: 4, fs: "", total: 0, free: 0 })]);
    const opt = document.querySelectorAll(".loc-opt")[1];
    expect(opt.querySelector("input")!.disabled).toBe(true);
    expect(opt.className).toMatch(/off/);
    expect(opt.textContent).toMatch(/Not found|Tidak ditemukan/);
    expect(opt.textContent).toMatch(/4 backups are remembered|4 backup diingat/);
    expect(document.querySelectorAll(".alert").length).toBe(0); // peringatan lokasi hilang ditampilkan halaman (satu kali), bukan dobel di kartu
  });

  it("disk yang tidak bisa ditulis tidak bisa dipilih dan dijelaskan", async () => {
    await show([internal(), loc({ writable: false })]);
    const opt = document.querySelectorAll(".loc-opt")[1];
    expect(opt.querySelector("input")!.disabled).toBe(true);
    expect(opt.textContent).toMatch(/cannot be written|tidak bisa ditulis/);
  });

  it("disk dengan nama tidak didukung tampil, tidak bisa dipilih, dan dijelaskan", async () => {
    await show([internal(), loc({ id: "/Volumes/Disk (2)", name: "Disk (2)", supported: false })]);
    const opt = document.querySelectorAll(".loc-opt")[1];
    expect(opt.querySelector("input")!.disabled).toBe(true);
    expect(opt.textContent).toMatch(/not supported yet|belum didukung/);
  });

  it("tombol Pakai hanya aktif bila memilih lokasi lain yang bisa dipilih", async () => {
    await show([internal(), loc({})]);
    expect(useBtn().disabled).toBe(true);
    fireEvent.click(radios()[1]);
    expect(useBtn().disabled).toBe(false);
    fireEvent.click(radios()[0]);
    expect(useBtn().disabled).toBe(true);
  });

  it("konfirmasi lalu POST hanya id lokasi, menyegarkan induk, dan menampilkan hasil", async () => {
    const changed = vi.fn();
    await show([internal(), loc({})], { onChanged: changed });
    fireEvent.click(radios()[1]);
    fireEvent.click(useBtn());
    expect(document.querySelector("[role=dialog]")).toBeTruthy();
    expect(posts).toHaveLength(0);
    const dlg = document.querySelector("[role=dialog]")!;
    fireEvent.click([...dlg.querySelectorAll("button")].find((b) => /Use this location|Pakai lokasi ini/.test(b.textContent ?? ""))!);
    await waitFor(() => expect(posts).toEqual([{ u: "/api/backups/location", b: { loc: "/Volumes/SSD - Ext" } }]));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).toMatch(/Backup location is now SSD - Ext|Lokasi backup kini SSD - Ext/);
  });

  it("batal tidak mengirim apa pun", async () => {
    await show([internal(), loc({})]);
    fireEvent.click(radios()[1]);
    fireEvent.click(useBtn());
    fireEvent.click(screen.getByRole("button", { name: /Cancel|Batal/ }));
    expect(posts).toHaveLength(0);
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("galat server ditampilkan di dialog, dialog tetap terbuka, induk tidak disegarkan", async () => {
    const changed = vi.fn();
    await show([internal(), loc({})], { onChanged: changed });
    postErr = new Error("disk tidak bisa ditulis");
    fireEvent.click(radios()[1]);
    fireEvent.click(useBtn());
    const dlg = document.querySelector("[role=dialog]")!;
    fireEvent.click([...dlg.querySelectorAll("button")].find((b) => /Use this location|Pakai lokasi ini/.test(b.textContent ?? ""))!);
    await waitFor(() => expect(dlg.textContent).toMatch(/disk tidak bisa ditulis/));
    expect(document.querySelector("[role=dialog]")).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
  });

  it("memilih disk internal memperingatkan bahwa itu bukan backup sungguhan", async () => {
    await show([internal({ active: false }), loc({ active: true })]);
    expect(document.body.textContent).not.toMatch(/not a real backup|bukan backup sungguhan/);
    fireEvent.click(radios()[0]);
    expect(document.body.textContent).toMatch(/not a real backup|bukan backup sungguhan/);
    fireEvent.click(useBtn());
    // di tengah kalimat memakai bentuk huruf kecil, bukan nama kartu "Disk internal"
    expect(document.querySelector("[role=dialog] p")!.textContent).toMatch(/written to the internal disk|ditulis ke disk internal/);
  });

  it("dialog menyebut salinan offsite lama yang akan dimatikan hanya bila ada", async () => {
    await show([internal(), loc({})], { legacy: "/Volumes/HDD - RA" });
    fireEvent.click(radios()[1]);
    fireEvent.click(useBtn());
    expect(document.querySelector("[role=dialog]")!.textContent).toMatch(/HDD - RA/);
    expect(document.querySelector("[role=dialog]")!.textContent).toMatch(/offsite/);
    cleanup();
    await show([internal(), loc({})]);
    fireEvent.click(radios()[1]);
    fireEvent.click(useBtn());
    expect(document.querySelector("[role=dialog]")!.textContent).not.toMatch(/offsite/);
  });

  const forgetBtns = () => [...document.querySelectorAll<HTMLButtonElement>(".loc-item button")].filter((b) => /Remove from list|Hapus dari daftar/.test(b.textContent ?? ""));
  const gone = () => loc({ id: "/Volumes/HDD - RA", name: "HDD - RA", mounted: false, count: 4, fs: "", total: 0, free: 0, writable: false });

  it("tombol hapus dari daftar hanya untuk disk eksternal yang tidak terpasang dan bukan lokasi aktif", async () => {
    await show([internal({ active: false }), loc({}), gone(), loc({ id: "/Volumes/Aktif", name: "Aktif", active: true, mounted: false })]);
    const items = [...document.querySelectorAll(".loc-item")];
    expect(items.map((i) => !!i.querySelector("button"))).toEqual([false, false, true, false]);
    expect(forgetBtns()).toHaveLength(1);
  });

  it("hapus dari daftar: konfirmasi lalu POST hanya id lokasi, muat ulang induk, dan beri tahu", async () => {
    const changed = vi.fn();
    await show([internal(), gone()], { onChanged: changed });
    fireEvent.click(forgetBtns()[0]);
    const dlg = document.querySelector("[role=dialog]")!;
    expect(dlg.textContent).toMatch(/HDD - RA/);
    expect(dlg.textContent).toMatch(/Nothing on the disk is touched|Isi disk tidak disentuh/);
    expect(posts).toHaveLength(0);
    fireEvent.click([...dlg.querySelectorAll("button")].find((b) => /Remove from list|Hapus dari daftar/.test(b.textContent ?? ""))!);
    await waitFor(() => expect(posts).toEqual([{ u: "/api/backups/location/forget", b: { loc: "/Volumes/HDD - RA" } }]));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).toMatch(/HDD - RA removed from the list|HDD - RA dihapus dari daftar/);
  });

  it("hapus dari daftar: batal tidak mengirim apa pun; galat tampil dan dialog tetap terbuka", async () => {
    const changed = vi.fn();
    await show([internal(), gone()], { onChanged: changed });
    fireEvent.click(forgetBtns()[0]);
    fireEvent.click(screen.getByRole("button", { name: /Cancel|Batal/ }));
    expect(posts).toHaveLength(0);
    postErr = new Error("lokasi aktif tidak bisa dilupakan");
    fireEvent.click(forgetBtns()[0]);
    const dlg = document.querySelector("[role=dialog]")!;
    fireEvent.click([...dlg.querySelectorAll("button")].find((b) => /Remove from list|Hapus dari daftar/.test(b.textContent ?? ""))!);
    await waitFor(() => expect(dlg.textContent).toMatch(/tidak bisa dilupakan/));
    expect(document.querySelector("[role=dialog]")).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
  });

  it("galat memuat ditampilkan, bukan kartu kosong", async () => {
    reply = new Error("jaringan putus");
    render(<Host />);
    await waitFor(() => expect(document.body.textContent).toMatch(/jaringan putus/));
    expect(radios()).toHaveLength(0);
  });

  it("setiap pilihan punya target sentuh dan tiap radio punya nama lewat label", async () => {
    await show([internal(), loc({})]);
    for (const o of document.querySelectorAll(".loc-opt")) expect(o.tagName).toBe("LABEL");
    expect(document.querySelector("legend.sr")).toBeTruthy();
  });
});
