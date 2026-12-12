"""lab update: periksa dan terapkan pembaruan (Homebrew, mise, aplikasi npm, pustaka; MacPanel hanya diberitahukan)."""

import json
import re
import shutil
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from types import SimpleNamespace

from labcli import php as phpmod
from labcli import updatecheck as uc
from labcli.core import BREW, MISE, OPS, ROOT, UID, die, sh, stream
from labcli.runtime import TOOLS
from labcli.services import NR_NPM

# Aplikasi npm yang boleh di-upgrade dari panel: nama paket -> (folder di server/apps, label launchd, port untuk uji sehat).
NPM_APPS = {"9router": ("9router", "com.macminiops.9router", 20128)}
# Folder data aplikasi npm: dicadangkan sebelum upgrade dan dipulihkan saat rollback (versi baru bisa memigrasi data saat start).
HOME = Path.home()
NPM_DATA = {"9router": HOME / ".9router"}
DATA_SKIP = ("runtime", "logs")


def collect_brew():
    """(item_homebrew, pins). Keluaran brew bisa diawali baris '==> ...', jadi JSON diambil mulai kurung kurawal pertama."""
    pins = set(sh([BREW, "list", "--pinned"]).stdout.split())
    out = uc.json_from(sh([BREW, "outdated", "--json=v2"]).stdout)
    leaves = set(sh([BREW, "leaves"]).stdout.split())
    svc = {ln.split()[0] for ln in sh([BREW, "services", "list"]).stdout.splitlines()[1:] if ln.split()}
    return uc.brew_items(out, pins, svc, leaves), pins


def collect(with_net=True):
    items, pins = collect_brew()
    errors = []
    try:
        o = json.loads(sh([MISE, "outdated", "--json"]).stdout or "{}")
        b = json.loads(sh([MISE, "outdated", "--bump", "--json"]).stdout or "{}")
        ls = json.loads(sh([MISE, "ls", "--json"]).stdout or "{}")
        inst = {k: {uc.series_of(k, v.get("version", "")) for v in vs} for k, vs in ls.items()}
        items += uc.mise_items(o, set(TOOLS), installed=inst, bump=b)
    except (ValueError, AttributeError):
        errors.append("mise")
    if with_net:
        for folder in uc.read_npm_apps(OPS / "apps"):
            res = uc.read_npm_outdated(NR_NPM, folder)
            if res is None:
                errors.append(f"npm:{folder.name}")
            else:
                items += uc.npm_items(folder.name, res, set(NPM_APPS))
        p = uc.fetch_panel(OPS / "panel")
        if p is None:
            if (OPS / "panel/.git").exists():
                errors.append("panel")
        else:
            items += uc.panel_item(*p)
    return items, sorted(pins), errors


def check(a):
    items, pins, errors = collect()
    if getattr(a, "json", False):
        print(json.dumps(dict(checked=int(time.time()), pins=pins, items=items, errors=errors, counts=uc.summarize(items))))
        return
    brew = [i for i in items if i["source"] == "homebrew"]
    print("Homebrew:" if brew else "Homebrew: semua terbaru")
    for i in brew:
        tag = "PIN" if i["pinned"] else ""
        print(f"  {i['name']:18} {i['from']} -> {i['to']}  {tag} {'(MAYOR: butuh dump/restore)' if i['major'] else ''}  [{i['kind']}]")
    mise = [i for i in items if i["source"] == "mise"]
    print("mise:" if mise else "mise: semua terbaru")
    for i in mise:
        print(f"  {i['name']:10} {i['from']} -> {i['to']}")
    npm = [i for i in items if i["source"] == "npm"]
    print("npm:" if npm else "npm: semua terbaru")
    for i in npm:
        print(f"  {i['name']:18} {i['from']} -> {i['to']}  {'(MAYOR)' if i['major'] else ''}")
    pn = [i for i in items if i["kind"] == "panel"]
    print(f"MacPanel: {pn[0]['behind']} commit baru di origin/main ({pn[0]['from']} -> {pn[0]['to']}); upgrade lewat make deploy" if pn else "MacPanel: terbaru")
    if errors:
        print("Gagal diperiksa:", ", ".join(errors))
    print("Pin aktif:", ", ".join(pins) or "-")
    print("Catatan: PostgreSQL/MySQL di-pin. Update patch: lab update apply <formula> --allow-pinned. Mayor: manual lewat dump.")


def services_of(name):
    out = sh([BREW, "services", "list"]).stdout.splitlines()
    return [ln.split()[0] for ln in out if ln.split() and ln.split()[0] == name and "started" in ln]


def _backup_or_die():
    if stream(["/bin/bash", str(OPS / "scripts/backup.sh")]) != 0:
        die("backup gagal, update dibatalkan")


def _log(line):
    log = ROOT / "backup/update-log.txt"
    log.parent.mkdir(exist_ok=True)
    with open(log, "a") as fh:
        fh.write(f"{time.strftime('%F %T')} {line}\n")


def _alive(port, wait=45):
    """True bila server menjawab HTTP (status apa pun di bawah 500) dalam `wait` detik."""
    end = time.time() + wait
    while time.time() < end:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3)
            return True
        except urllib.error.HTTPError as e:
            if e.code < 500:
                return True
        except OSError:
            pass
        time.sleep(2)
    return False


def apply_npm(a, name):
    if not uc.NPM_NAME.match(name) or name not in NPM_APPS:
        die(f"aplikasi npm {name!r} tidak dikenal atau tidak boleh di-upgrade dari sini")
    folder_name, label, port = NPM_APPS[name]
    folder = OPS / "apps" / folder_name
    res = uc.read_npm_outdated(NR_NPM, folder)
    if res is None:
        die("npm outdated gagal (jaringan atau npm); tidak ada yang diubah")
    row = res.get(name)
    if not row or not row.get("current") or row.get("current") == row.get("latest"):
        die(f"{name} tidak usang")
    cur, new = row["current"], row["latest"]
    major = uc.is_major(cur, new)
    if major and not getattr(a, "allow_major", False):
        die(f"{cur} -> {new} berganti versi mayor (atau minor di seri 0.x): baca catatan rilis, lalu ulangi dengan --allow-major")
    data = NPM_DATA.get(name)
    plan = "simpan package*.json" + (f" dan data {data}" if data else "")
    print(f"rencana: {plan} -> npm install {name}@{new} (tanpa skrip) -> restart {label} -> uji sehat -> rollback bila gagal")
    if major:
        print("PERINGATAN: versi mayor. Rollback memulihkan paket dan data bila tidak sehat, tetapi masalah yang tidak terlihat dari uji sehat tetap mungkin.")
    if a.dry_run:
        return
    bk = ROOT / "backup" / f"update-npm-{name}-{time.strftime('%Y%m%d-%H%M%S')}"
    bk.mkdir(parents=True, exist_ok=True)
    bk.chmod(0o700)
    keep = [f for f in ("package.json", "package-lock.json") if (folder / f).exists()]
    for f in keep:
        shutil.copy2(folder / f, bk / f)
    if data:
        snapshot_data(data, bk / "data")
    _log(f"npm:{name} {cur} -> {new}{' (mayor)' if major else ''} (cadangan {bk.name})")

    def install(ver):
        return stream([str(NR_NPM), "install", "--prefix", str(folder), f"{name}@{ver}", "--ignore-scripts", "--no-audit", "--no-fund"])

    def restore():
        for f in keep:
            shutil.copy2(bk / f, folder / f)

    if install(new):
        restore()
        die("npm install gagal; package.json dikembalikan. Versi lama masih terpasang.")
    sh(["/bin/launchctl", "kickstart", "-k", f"gui/{UID}/{label}"])
    if not _alive(port):
        print(f"{name} tidak menjawab setelah upgrade; mengembalikan {cur} ...")
        install(cur)
        restore()
        if data:
            # Versi baru bisa sudah memigrasi data saat start; hentikan layanan dulu supaya data lama tidak ditimpa lagi.
            plist = HOME / "Library/LaunchAgents" / f"{label}.plist"
            sh(["/bin/launchctl", "bootout", f"gui/{UID}/{label}"])
            restore_data(bk / "data", data)
            sh(["/bin/launchctl", "bootstrap", f"gui/{UID}", str(plist)])
        else:
            sh(["/bin/launchctl", "kickstart", "-k", f"gui/{UID}/{label}"])
        what = "paket dan data" if data else "paket"
        die(f"upgrade {name} dibatalkan: tidak sehat setelah restart. {what.capitalize()} dikembalikan ke {cur} ({'sehat' if _alive(port, 30) else 'CEK MANUAL: belum menjawab'}). Cadangan: {bk}")
    print(f"OK: {name} {cur} -> {new} | restart {label} | menjawab di :{port} | cadangan {bk.name}")


def snapshot_data(src, dst):
    """Salin folder data aplikasi. Basis data SQLite disalin lewat API backup (konsisten walau aplikasi sedang menulis, WAL ikut);
    folder yang bisa dibangun ulang (runtime, logs) dilewati."""
    skip = shutil.ignore_patterns(*DATA_SKIP, "*.sqlite", "*.sqlite-wal", "*.sqlite-shm", "*.db", "*.db-wal", "*.db-shm")
    shutil.copytree(src, dst, ignore=skip, symlinks=True)
    for db in [*src.rglob("*.sqlite"), *src.rglob("*.db")]:
        if any(p in DATA_SKIP for p in db.relative_to(src).parts):
            continue
        out = dst / db.relative_to(src)
        out.parent.mkdir(parents=True, exist_ok=True)
        s = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
        d = sqlite3.connect(out)
        try:
            s.backup(d)
        finally:
            d.close()
            s.close()
    dst.chmod(0o700)


def restore_data(bk, dst):
    """Kembalikan salinan data. Berkas -wal/-shm milik versi baru dibuang supaya tidak diputar ulang ke basis data lama."""
    for db in [*bk.rglob("*.sqlite"), *bk.rglob("*.db")]:
        live = dst / db.relative_to(bk)
        for extra in (live.with_name(live.name + "-wal"), live.with_name(live.name + "-shm")):
            extra.unlink(missing_ok=True)
    shutil.copytree(bk, dst, dirs_exist_ok=True, symlinks=True)


def apply_libs(a):
    items, _ = collect_brew()
    libs = [i for i in items if i["kind"] == "lib"]
    ok = [i for i in libs if not i["major"] and not i["pinned"]]
    skip = len(libs) - len(ok)
    if not ok:
        die("tidak ada pustaka usang yang aman diperbarui" + (f" ({skip} berganti mayor, dilewati)" if skip else ""))
    names = [i["name"] for i in ok]
    print(f"rencana: backup -> brew upgrade {len(names)} pustaka: {', '.join(names)}" + (f" (dilewati {skip} mayor)" if skip else ""))
    if a.dry_run:
        return
    _backup_or_die()
    _log(f"lib:all {len(names)} pustaka: {' '.join(names)}")
    if stream([BREW, "upgrade", *names]):
        die("brew upgrade pustaka gagal. Cek: brew doctor. Backup ada di ~/MacPanel/backup/staging")
    print(f"OK: {len(names)} pustaka diperbarui")


def apply_newver(a, t):
    """Pasang seri baru BERDAMPINGAN. Tidak pernah mengganti versi yang sudah ada dan tidak mengubah default."""
    parts = t.split(":", 2)
    if len(parts) != 3:
        die("target versi baru tidak valid")
    src, spec = parts[1], parts[2]
    if src == "mise":
        tool, _, ns = spec.partition("@")
        if tool not in TOOLS or not uc.MISE_SERIES.match(ns):
            die("tool atau seri mise tidak valid")
        if a.dry_run:
            print(f"rencana: mise install {tool}@{ns} (berdampingan; default tidak diubah)")
            return
        _log(f"newver:{tool}@{ns}")
        rc = stream([MISE, "install", f"{tool}@{ns}"])
        if rc:
            die(f"mise install {tool}@{ns} gagal; versi yang ada tidak berubah")
        print(f"OK: {tool} {ns} terpasang berdampingan. Default tidak diubah (lab runtime use {tool} {ns} untuk memakainya).")
        return
    if src == "php":
        items, _ = collect_brew()
        row = next((i for i in items if i["target"] == f"newver:php:{spec}"), None)
        if not row:
            die(f"PHP {spec} bukan seri baru yang tersedia")
        print(f"rencana: backup -> brew upgrade php ({row['from']} -> {row['to']}) -> seri lama dilepas ke php@X.Y -> semua FPM berjalan berdampingan")
        if a.dry_run:
            return
        _backup_or_die()
        _log(f"newver:php:{spec} {row['from']} -> {row['to']}")
        if stream([BREW, "upgrade", "php"]):
            die("brew upgrade php gagal. Versi lama masih di Cellar: brew info php")
        phpmod.rotate(SimpleNamespace(dry_run=False))
        return
    die("sumber versi baru tidak dikenal")


def apply_pin(a):
    name, on = a.target, not a.off
    if not re.fullmatch(r"[a-z0-9][a-z0-9@._+-]{0,59}", name):
        die("nama formula tidak valid")
    if name not in set(sh([BREW, "list", "--formula", "-1"]).stdout.split()):
        die(f"{name} tidak terpasang")
    sh([BREW, "pin" if on else "unpin", name], check=True)
    _log(f"{'pin' if on else 'unpin'} {name}")
    print(f"OK: {name} {'di-pin: tidak ikut brew upgrade' if on else 'tidak lagi di-pin'}")


def apply(a):
    t = a.target
    if t.startswith("newver:"):
        return apply_newver(a, t)
    if t == "panel":
        die("MacPanel diperbarui lewat make deploy di repo panel, bukan dari sini")
    if t == "lib:all":
        return apply_libs(a)
    if t.startswith("npm:"):
        return apply_npm(a, t[4:])
    if t.startswith("mise:"):
        tool = t[5:]
        if tool not in TOOLS:
            die("tool mise tidak dikenal")
        if a.dry_run:
            print("dry-run:", MISE, "upgrade", tool)
            return
        sys.exit(stream([MISE, "upgrade", tool]))
    if not re.fullmatch(r"[a-z0-9@._+-]+", t):
        die("nama formula tidak valid")
    items, _ = collect_brew()
    row = next((i for i in items if i["name"] == t), None)
    if not row:
        die(f"{t} tidak usang (atau tidak terpasang)")
    if row["kind"] == "lib":
        die(f"{t} adalah pustaka dependensi: perbarui bersama lewat 'lab update apply lib:all'")
    cur, new = row["from"], row["to"]
    if row["major"]:
        die(f"{cur} -> {new} berganti versi mayor: tidak otomatis (dump, pasang, restore)")
    pinned = row["pinned"]
    if pinned and not a.allow_pinned:
        die(f"{t} di-pin; tambahkan --allow-pinned bila yakin (hanya patch/minor)")
    svc = services_of(t)
    print(f"rencana: backup -> {'unpin -> ' if pinned else ''}upgrade {t} {cur} -> {new}{' -> pin' if pinned else ''}{' -> restart service' if svc else ''}")
    if a.dry_run:
        return
    _backup_or_die()
    _log(f"{t} {cur} -> {new}")
    if pinned:
        sh([BREW, "unpin", t], check=True)
    try:
        rc = stream([BREW, "upgrade", t])
    finally:
        if pinned:
            sh([BREW, "pin", t])
    if rc:
        die("brew upgrade gagal (pin dikembalikan). Versi lama masih di Cellar bila tersisa: brew info " + t)
    pv = phpmod.version_of_formula(t)
    if pv:
        # Homebrew mengembalikan www.conf bawaan (TCP 127.0.0.1:9000) saat upgrade PHP; tanpa ini FPM berebut port dan situs 502.
        for step in phpmod.prepare_fpm(pv):
            print(f"  FPM {pv}: {step}")
    if svc:
        sh([BREW, "services", "restart", t])
        time.sleep(5)
        if not services_of(t):
            die(f"{t} tidak berjalan setelah update! Cek log. Backup ada di ~/MacPanel/backup/staging")
    now = sh([BREW, "list", "--versions", t]).stdout.strip()
    print(f"OK: {now}" + (" | service jalan" if svc else ""))
