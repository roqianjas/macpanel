import { describe, expect, it } from "vitest";
import { activeOf, canMove, fsLabel, INTERNAL, locLabel, pickable, type BackupLoc } from "./model";

const loc = (o: Partial<BackupLoc> = {}): BackupLoc => ({ id: "/Volumes/X", name: "X", kind: "external", mounted: true, active: false, count: 0, fs: "apfs", total: 100, free: 50, writable: true, weak_perms: false, found: 0, ...o });

describe("model lokasi backup", () => {
  it("pickable: dicabut dan tidak bisa ditulis tidak bisa dipilih, sisanya bisa", () => {
    expect(pickable(loc())).toBe("ok");
    expect(pickable(loc({ mounted: false }))).toBe("unmounted");
    expect(pickable(loc({ writable: false }))).toBe("readonly");
    expect(pickable(loc({ mounted: false, writable: false }))).toBe("unmounted");
    expect(pickable(loc({ supported: false }))).toBe("unsupported");
    expect(pickable(loc({ supported: true }))).toBe("ok");
    expect(pickable(loc({ supported: undefined }))).toBe("ok");
  });
  it("fsLabel: nama format yang dikenal, sisanya huruf besar, kosong tetap kosong", () => {
    expect([fsLabel("exfat"), fsLabel("apfs"), fsLabel("msdos"), fsLabel("ntfs"), fsLabel("hfs")]).toEqual(["exFAT", "APFS", "FAT", "NTFS", "HFS+"]);
    expect(fsLabel("ufs")).toBe("UFS");
    expect(fsLabel("")).toBe("");
  });
  it("locLabel: internal memakai teks terjemahan, disk memakai namanya tanpa /Volumes/", () => {
    expect(locLabel(INTERNAL, "Disk internal")).toBe("Disk internal");
    expect(locLabel("/Volumes/SSD - Ext", "x")).toBe("SSD - Ext");
    expect(locLabel("/Volumes/Seagate/macpanel", "x")).toBe("Seagate/macpanel");
  });
  it("canMove: hanya yang terbaca sekarang dan belum di lokasi aktif", () => {
    expect(canMove({ loc: INTERNAL, available: true }, "/Volumes/X")).toBe(true);
    expect(canMove({ loc: "/Volumes/X", available: true }, "/Volumes/X")).toBe(false);
    expect(canMove({ loc: "/Volumes/Y", available: false }, "/Volumes/X")).toBe(false);
  });
  it("activeOf: null selama belum termuat atau tidak ada yang aktif", () => {
    expect(activeOf(null)).toBeNull();
    expect(activeOf(undefined)).toBeNull();
    expect(activeOf({ active: INTERNAL, locations: [loc()] })).toBeNull();
    expect(activeOf({ active: "/Volumes/X", locations: [loc({ active: true })] })?.id).toBe("/Volumes/X");
  });
});
