"""Lokasi backup tunggal: disk dibaca dari sistem (tanpa nama tertulis), katalog tetap ada saat disk dicabut, pemindahan terverifikasi."""

import hashlib
import json
import os
import plistlib
import re
import subprocess
import types

import pytest
from labcli import backup as B
from labcli import backupdest as bd
from labcli import backuploc as L


class Sys:
    """Sistem tiruan: /Volumes di tmp_path, daftar volume terpasang bisa diubah, launchctl dicatat."""

    def __init__(self, tmp):
        self.vols = tmp / "Volumes"
        self.vols.mkdir()
        self.mounted = set()
        self.calls = []
        self.mount_out = ""
        self.diskutil = {}

    def add_disk(self, name, mounted=True):
        d = self.vols / name
        d.mkdir()
        if mounted:
            self.mounted.add(str(d))
        return d

    def sh(self, cmd, **kw):
        self.calls.append(list(cmd))
        return subprocess.CompletedProcess(cmd, 0, "", "")

    def run(self, argv, timeout=15):
        if argv[0].endswith("mount"):
            return subprocess.CompletedProcess(argv, 0, self.mount_out, "")
        if argv[0].endswith("diskutil"):
            info = self.diskutil.get(argv[-1])
            if info is None:
                return subprocess.CompletedProcess(argv, 1, "", "err")
            return subprocess.CompletedProcess(argv, 0, plistlib.dumps(info).decode("latin-1"), "")
        raise AssertionError(argv)


def make_backup(root, name, files=None, mtime=None):
    d = root / name
    d.mkdir(parents=True)
    files = files or {"a.txt": b"isi-a", "b.txt": b"isi-b"}
    sums = []
    for fn, data in files.items():
        (d / fn).write_bytes(data)
        sums.append(f"{hashlib.sha256(data).hexdigest()}  {fn}")
    (d / "SHA256SUMS").write_text("\n".join(sums) + "\n")
    if mtime:
        os.utime(d, (mtime, mtime))
    return d


@pytest.fixture
def sysx(tmp_path, monkeypatch):
    x = Sys(tmp_path)
    cfg = tmp_path / "cfg"
    cfg.mkdir()
    internal = tmp_path / "mp/backup/staging"
    internal.mkdir(parents=True)
    monkeypatch.setattr(bd, "DEST_CONF", cfg / "backup-dest.conf")
    monkeypatch.setattr(bd, "LAST", cfg / "offsite-last.json")
    monkeypatch.setattr(bd, "DIR_RE", re.compile(r"^" + re.escape(str(x.vols)) + r"/[A-Za-z0-9._ -]+(/[A-Za-z0-9._ -]+){0,3}$"))
    monkeypatch.setattr(bd, "volume_of", lambda p: "/".join(p.split("/")[: len(str(x.vols).split("/")) + 1]))
    monkeypatch.setattr(os.path, "ismount", lambda p: p in x.mounted)
    monkeypatch.setattr(L, "CATALOG", cfg / "backup-catalog.json")
    monkeypatch.setattr(L, "INTERNAL_ROOT", internal)
    monkeypatch.setattr(B, "STAGING", internal)
    monkeypatch.setattr(L, "MOUNT_PLIST", tmp_path / "mount.plist")
    monkeypatch.setattr(L, "MOUNT_RE", re.compile(r"^\S+ on (" + re.escape(str(x.vols)) + r"/[^/]+) \(([^)]*)\)$"))
    monkeypatch.setattr(L, "display_name", lambda loc: "" if loc == L.INTERNAL else loc.rsplit("/", 1)[-1])
    monkeypatch.setattr(L, "sh", x.sh)
    monkeypatch.setattr(L, "HOME", tmp_path)
    x.internal = internal
    return x


def loc_of(disk, sub=""):
    return str(disk) + (("/" + sub) if sub else "")


# ----------------------------------------------------------------- disk dibaca dari sistem


def test_volumes_come_from_the_system_and_hide_system_and_network_mounts(sysx):
    ssd = sysx.add_disk("SSD - Ext")
    other = sysx.add_disk("Seagate")
    sysx.add_disk("Recovery")
    sysx.mount_out = "\n".join(
        [
            f"/dev/disk4s3 on {ssd} (exfat, local, nodev, nosuid, noowners)",
            f"/dev/disk5s2 on {other} (apfs, local, journaled)",
            f"/dev/disk3s3 on {sysx.vols}/Recovery (apfs, local, journaled, nobrowse)",
            f"//u@nas on {sysx.vols}/Share (smbfs, nodev, nosuid, mounted by u)",
            "/dev/disk3s1 on / (apfs, local, journaled)",
        ]
    )
    sysx.diskutil = {str(ssd): {"Internal": False}, str(other): {"Internal": False}}
    vs = L.volumes(sysx.run)
    assert [v["name"] for v in vs] == ["Seagate", "SSD - Ext"], "hanya disk yang benar-benar terpasang dan terlihat; tanpa nama yang ditulis tetap"
    ssd_v = next(v for v in vs if v["name"] == "SSD - Ext")
    assert ssd_v["fs"] == "exfat" and ssd_v["weak_perms"] is True and ssd_v["kind"] == "external" and ssd_v["free"] > 0 and ssd_v["writable"] is True
    assert next(v for v in vs if v["name"] == "Seagate")["weak_perms"] is False


def test_volume_with_an_unsupported_name_is_listed_but_flagged(sysx):
    ok, bad = sysx.add_disk("Bagus"), sysx.add_disk("Disk (2)")
    sysx.mount_out = f"/dev/d1 on {ok} (apfs, local)\n/dev/d2 on {bad} (apfs, local)"
    sysx.diskutil = {str(ok): {"Internal": False}, str(bad): {"Internal": False}}
    vs = {v["name"]: v for v in L.volumes(sysx.run)}
    assert vs["Bagus"]["supported"] is True and vs["Disk (2)"]["supported"] is False, "set_location akan menolak nama ini: UI tidak boleh menawarkannya"
    with pytest.raises(SystemExit):
        L.set_location(str(bad))


def test_loc_list_does_not_scan_disks(sysx, capsys, monkeypatch):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    monkeypatch.setattr(L, "scan_root", lambda loc: (_ for _ in ()).throw(AssertionError("loc list tidak boleh memindai disk")))
    L.cmd(types.SimpleNamespace(lact="list", loc=None, names=None))
    assert json.loads(capsys.readouterr().out)["active"] == str(d)


def test_internal_disk_is_labelled_and_unknown_defaults_to_external(sysx):
    a, b = sysx.add_disk("Dua"), sysx.add_disk("Tiga")
    sysx.mount_out = f"/dev/d1 on {a} (apfs, local)\n/dev/d2 on {b} (apfs, local)"
    sysx.diskutil = {str(a): {"Internal": True}}  # b: diskutil gagal
    kinds = {v["name"]: v["kind"] for v in L.volumes(sysx.run)}
    assert kinds == {"Dua": "internal_disk", "Tiga": "external"}, "tidak yakin = anggap eksternal (peringatan lebih hati-hati)"


def test_volumes_reports_existing_backups_found_on_a_disk(sysx):
    d = sysx.add_disk("Lama")
    make_backup(d / L.SUBDIR, "20260101-020000")
    make_backup(d / L.SUBDIR, "20260102-020000")
    sysx.mount_out = f"/dev/d1 on {d} (apfs, local)"
    sysx.diskutil = {str(d): {"Internal": False}}
    assert L.volumes(sysx.run)[0]["found"] == 2


# ----------------------------------------------------------------- memilih lokasi


def test_set_external_location_writes_conf_creates_private_root_and_arms_the_mount_trigger(sysx):
    d = sysx.add_disk("SSD - Ext")
    bd.write_dest({"OFFSITE_DIR": loc_of(sysx.add_disk("Lama")), "AGE_RECIPIENT": ""})
    r = L.set_location(loc_of(d))
    assert r == {"active": str(d), "cleared_offsite": True}
    cfg = bd.read_dest()
    assert cfg["BACKUP_DIR"] == str(d) and cfg["OFFSITE_DIR"] == "", "satu lokasi: offsite lama dimatikan"
    root = d / L.SUBDIR
    assert root.is_dir() and (root.stat().st_mode & 0o777) == 0o700
    assert L.active() == str(d)
    boot = [c for c in sysx.calls if c[:2] == ["/bin/launchctl", "bootstrap"]]
    assert boot, "agen 'saat disk dicolok' harus dipasang untuk lokasi eksternal"
    pl = plistlib.loads(L.MOUNT_PLIST.read_bytes())
    assert pl["StartOnMount"] is True and pl["EnvironmentVariables"]["BACKUP_ON_MOUNT"] == "1" and pl["ProgramArguments"][-1].endswith("scripts/backup.sh")


def test_set_internal_removes_backup_dir_and_the_mount_trigger(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    r = L.set_location(L.INTERNAL)
    assert r["active"] == L.INTERNAL and bd.read_dest()["BACKUP_DIR"] == "" and L.active() == L.INTERNAL
    assert not L.MOUNT_PLIST.exists()


def test_set_location_rejects_bad_targets(sysx, tmp_path):
    ok = sysx.add_disk("Ok")
    off = sysx.add_disk("Off", mounted=False)
    for bad in ("/tmp/x", "/Users/x", "/Volumes/../etc", "", "internal; rm -rf /", loc_of(off), str(ok / "tidak-ada")):
        with pytest.raises(SystemExit):
            L.set_location(bad)
    link = ok / "ln"
    link.symlink_to(tmp_path)
    with pytest.raises(SystemExit):
        L.set_location(str(link))
    ro = sysx.add_disk("RO")
    ro.chmod(0o500)
    try:
        with pytest.raises(SystemExit):
            L.set_location(str(ro))
    finally:
        ro.chmod(0o700)
    assert bd.read_dest()["BACKUP_DIR"] == "", "penolakan tidak boleh mengubah konfigurasi"


def test_garbage_backup_dir_in_config_falls_back_to_internal(sysx):
    bd.write_dest({"BACKUP_DIR": "/etc/passwd"})
    assert L.active() == L.INTERNAL


# ----------------------------------------------------------------- katalog: disk dicabut, daftar tetap


def test_catalog_keeps_rows_of_an_ejected_disk_and_marks_them_unavailable(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(d / L.SUBDIR, "20260105-020000")
    make_backup(sysx.internal, "20260101-020000")
    rows = {r["name"]: r for r in L.listing()}
    assert rows["20260105-020000"]["available"] and rows["20260101-020000"]["loc"] == L.INTERNAL
    hidden = d.parent / ".dicabut"
    d.rename(hidden)  # dicabut sungguhan: /Volumes/<disk> hilang beserta isinya
    sysx.mounted.discard(str(d))
    rows = {r["name"]: r for r in L.listing()}
    assert rows["20260105-020000"]["available"] is False, "baris tetap ada, ditandai tidak ditemukan"
    assert rows["20260101-020000"]["available"] is True
    assert json.loads(L.CATALOG.read_text())["items"], "katalog di disk internal tidak boleh ikut kosong"
    hidden.rename(d)  # dicolok lagi
    sysx.mounted.add(str(d))
    assert {r["name"]: r["available"] for r in L.listing()}["20260105-020000"] is True


def test_catalog_drops_rows_deleted_while_the_disk_is_mounted(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(d / L.SUBDIR, "20260105-020000")
    assert len(L.listing()) == 1
    import shutil

    shutil.rmtree(d / L.SUBDIR / "20260105-020000")
    assert L.listing() == [], "disk terpasang dan folder memang tidak ada: itu hilang, bukan tidak ditemukan"


def test_corrupt_catalog_is_rebuilt_not_fatal(sysx):
    L.CATALOG.write_text("{rusak")
    make_backup(sysx.internal, "20260101-020000")
    assert [r["name"] for r in L.listing()] == ["20260101-020000"]
    L.CATALOG.write_text(json.dumps({"items": [{"loc": "/etc", "name": "20260101-020000", "at": 1, "size": 1}, {"loc": "internal", "name": "../../x", "at": 1, "size": 1}]}))
    assert L.load_catalog()["items"] == [], "entri katalog dengan lokasi/nama tidak valid dibuang"


def test_catalog_file_is_private(sysx):
    L.refresh()
    assert (L.CATALOG.stat().st_mode & 0o777) == 0o600


def test_locations_lists_internal_mounted_disks_and_remembered_unmounted_ones(sysx):
    d = sysx.add_disk("SSD - Ext")
    sysx.mount_out = f"/dev/d1 on {d} (exfat, local)"
    sysx.diskutil = {str(d): {"Internal": False}}
    gone = sysx.add_disk("Dicabut", mounted=False)
    make_backup(gone / L.SUBDIR, "20260103-020000")
    L.save_catalog({"items": [{"loc": str(gone), "name": "20260103-020000", "at": 5, "size": 9, "files": []}]})
    rows = {r["id"]: r for r in L.locations(sysx.run)}
    assert rows[L.INTERNAL]["active"] and rows[L.INTERNAL]["mounted"] and rows[L.INTERNAL]["kind"] == "internal"
    assert rows[str(d)]["mounted"] and rows[str(d)]["fs"] == "exfat" and rows[str(d)]["weak_perms"] and not rows[str(d)]["active"]
    assert rows[str(gone)]["mounted"] is False and rows[str(gone)]["count"] == 1, "lokasi yang dicabut tetap ada di daftar"


# ----------------------------------------------------------------- retensi, hapus, arsip lintas lokasi


def test_retention_only_touches_the_active_location(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    for n in ("20260101-020000", "20260102-020000", "20260103-020000"):
        make_backup(d / L.SUBDIR, n)
    make_backup(sysx.internal, "20251201-020000")  # lokasi lama: tidak boleh ikut dipangkas
    assert B.bk_names() == ["20260103-020000", "20260102-020000", "20260101-020000"]
    assert [n for n, _ in B.bk_plan(1, 0)] == ["20260102-020000", "20260101-020000"]


def test_retention_does_nothing_while_the_active_disk_is_unplugged(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(d / L.SUBDIR, "20260101-020000")
    sysx.mounted.discard(str(d))
    assert B.bk_names() == [] and B.bk_plan(1, 0) == [], "tidak ada yang boleh dipangkas bila lokasi aktif tidak terbaca"


def test_delete_works_across_locations_but_protects_the_newest_and_refuses_unplugged(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(d / L.SUBDIR, "20260105-020000")
    old = make_backup(sysx.internal, "20260101-020000")
    gone = sysx.add_disk("Dicabut", mounted=False)
    make_backup(gone / L.SUBDIR, "20251201-020000")
    L.save_catalog({"items": [{"loc": str(gone), "name": "20251201-020000", "at": 1, "size": 1, "files": []}]})
    ns = lambda *n: types.SimpleNamespace(names=list(n))  # noqa: E731
    with pytest.raises(SystemExit):
        B.bk_delete(ns("20260105-020000"))  # terbaru
    with pytest.raises(SystemExit):
        B.bk_delete(ns("20251201-020000"))  # disk tidak terpasang
    assert (gone / L.SUBDIR / "20251201-020000").exists()
    B.bk_delete(ns("20260101-020000"))
    assert not old.exists()


def test_archive_lookup_finds_other_locations_and_explains_missing_disks(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    old = make_backup(sysx.internal, "20260101-020000", {"developer.tar.gz": b"x"})
    assert B.bk_archive("20260101-020000", "developer") == old / "developer.tar.gz"
    with pytest.raises(SystemExit):
        B.bk_archive("20260909-020000", "developer")


def test_find_prefers_the_active_location(sysx):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(sysx.internal, "20260101-020000")
    new = make_backup(d / L.SUBDIR, "20260101-020000")
    assert L.find("20260101-020000") == (str(d), new)


# ----------------------------------------------------------------- pindahkan


def test_move_copies_verifies_then_removes_the_source(sysx):
    d = sysx.add_disk("SSD - Ext")
    src = make_backup(sysx.internal, "20260101-020000")
    L.set_location(loc_of(d))
    L.move(["20260101-020000"])
    dst = d / L.SUBDIR / "20260101-020000"
    assert dst.is_dir() and (dst / "a.txt").read_bytes() == b"isi-a" and not src.exists()
    assert not list((d / L.SUBDIR).glob(".moving-*"))
    assert {r["name"]: r["loc"] for r in L.listing()} == {"20260101-020000": str(d)}


def test_move_keeps_the_source_when_checksums_do_not_match(sysx):
    d = sysx.add_disk("SSD - Ext")
    src = make_backup(sysx.internal, "20260101-020000")
    (src / "a.txt").write_bytes(b"RUSAK")  # SHA256SUMS tidak lagi cocok
    L.set_location(loc_of(d))
    with pytest.raises(SystemExit):
        L.move(["20260101-020000"])
    assert src.exists() and not (d / L.SUBDIR / "20260101-020000").exists() and not list((d / L.SUBDIR).glob(".moving-*"))


def test_move_refuses_bad_requests(sysx, monkeypatch):
    d = sysx.add_disk("SSD - Ext")
    src = make_backup(sysx.internal, "20260101-020000")
    with pytest.raises(SystemExit):
        L.move(["20260101-020000"])  # sudah di lokasi aktif (internal)
    L.set_location(loc_of(d))
    for bad in ([], ["../../x"], ["20269999-000000"], [f"20260101-0200{i:02d}" for i in range(11)]):
        with pytest.raises(SystemExit):
            L.move(bad)
    monkeypatch.setattr(L.shutil, "disk_usage", lambda p: types.SimpleNamespace(total=100, used=99, free=1))
    with pytest.raises(SystemExit):
        L.move(["20260101-020000"])
    assert src.exists()
    sysx.mounted.discard(str(d))
    with pytest.raises(SystemExit):
        L.move(["20260101-020000"])


def test_move_refuses_when_already_present_at_destination(sysx):
    d = sysx.add_disk("SSD - Ext")
    make_backup(sysx.internal, "20260101-020000")
    L.set_location(loc_of(d))
    make_backup(d / L.SUBDIR, "20260101-020000")
    with pytest.raises(SystemExit):
        L.move(["20260101-020000"])


# ----------------------------------------------------------------- CLI


def test_backup_list_reports_locations_active_and_availability(sysx, capsys):
    d = sysx.add_disk("SSD - Ext")
    L.set_location(loc_of(d))
    make_backup(sysx.internal, "20260101-020000")
    B.backup(types.SimpleNamespace(act="list"))
    out = json.loads(capsys.readouterr().out)
    assert out["active"] == str(d)
    assert {r["name"]: r["available"] for r in out["backups"]} == {"20260101-020000": True}
    assert {x["id"] for x in out["locations"]} >= {L.INTERNAL, str(d)}
    assert "offsite_info" in out, "bidang lama tetap ada agar klien lama tidak patah"


def test_cli_set_reports_the_offsite_switch_off(sysx, capsys):
    d = sysx.add_disk("SSD - Ext")
    bd.write_dest({"OFFSITE_DIR": str(sysx.add_disk("Lama"))})
    L.cmd(types.SimpleNamespace(lact="set", loc=str(d), names=None))
    assert "offsite lama dimatikan" in capsys.readouterr().out


def test_valid_loc_rejects_parent_traversal_inside_a_volume(sysx):
    disk = sysx.add_disk("Ok")
    assert L.valid_loc(str(disk)) and L.valid_loc(L.INTERNAL)
    for bad in (f"{disk}/..", f"{disk}/a/../b", f"{sysx.vols}/..", "internal/x", "Internal"):
        assert not L.valid_loc(bad), bad


def test_set_location_proves_the_root_is_writable_not_just_creatable(sysx):
    d = sysx.add_disk("SSD - Ext")
    root = d / L.SUBDIR
    root.mkdir()
    root.chmod(0o500)  # folder ada tetapi tidak bisa ditulis: mkdir(exist_ok) lolos, uji tulis harus menolak
    try:
        with pytest.raises(SystemExit):
            L.set_location(str(d))
    finally:
        root.chmod(0o700)
    assert bd.read_dest()["BACKUP_DIR"] == ""


def test_set_location_rejects_a_symlinked_root(sysx, tmp_path):
    d = sysx.add_disk("SSD - Ext")
    target = tmp_path / "di-tempat-lain"
    target.mkdir()
    (d / L.SUBDIR).symlink_to(target)
    with pytest.raises(SystemExit):
        L.set_location(str(d))
    assert not list(target.iterdir()), "tidak boleh menulis lewat symlink"


# ----------------------------------------------------------------- lupakan lokasi


def test_forget_removes_an_unplugged_location_from_the_catalog_only(sysx):
    gone = sysx.add_disk("Dicabut", mounted=False)
    folder = make_backup(gone / L.SUBDIR, "20260103-020000")
    make_backup(sysx.internal, "20260101-020000")
    L.save_catalog({"items": [{"loc": str(gone), "name": "20260103-020000", "at": 5, "size": 9, "files": []}, {"loc": L.INTERNAL, "name": "20260101-020000", "at": 1, "size": 1, "files": []}]})
    assert L.forget(str(gone)) == 1
    assert [i["loc"] for i in L.load_catalog()["items"]] == [L.INTERNAL]
    assert folder.exists(), "isi disk tidak boleh disentuh"
    assert str(gone) not in {r["id"] for r in L.locations(sysx.run)}


def test_forget_refuses_internal_active_mounted_unknown_and_bad_input(sysx):
    d = sysx.add_disk("SSD - Ext")
    make_backup(d / L.SUBDIR, "20260105-020000")
    L.set_location(str(d))
    L.refresh()
    for bad in (L.INTERNAL, str(d), "/etc", "", f"{sysx.vols}/../x", str(sysx.vols / "tidak-ada")):
        with pytest.raises(SystemExit):
            L.forget(bad)
    L.set_location(L.INTERNAL)
    with pytest.raises(SystemExit):
        L.forget(str(d))  # terpasang
    assert any(i["loc"] == str(d) for i in L.load_catalog()["items"])


def test_cli_forget_prints_result(sysx, capsys):
    gone = sysx.add_disk("Dicabut", mounted=False)
    L.save_catalog({"items": [{"loc": str(gone), "name": "20260103-020000", "at": 5, "size": 9, "files": []}]})
    L.cmd(types.SimpleNamespace(lact="forget", loc=str(gone), names=None))
    assert "1 backup dilupakan" in capsys.readouterr().out and L.load_catalog()["items"] == []
