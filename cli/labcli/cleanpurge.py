"""lab clean purge: hapus node_modules / vendor proyek yang TIDAK aktif (bisa dipasang ulang dari lockfile).

Prinsip keamanan (fail-closed: tidak yakin = tidak ditawarkan):
- Kandidat hanya folder bernama persis `node_modules` (induknya punya package.json) atau `vendor` (induknya punya composer.json),
  dan induknya punya lockfile (supaya bisa dipasang ulang sama persis). Tanpa lockfile: terlihat, tetapi tidak bisa dihapus.
- Proyek yang DILAYANI nginx tidak pernah bisa dihapus: root/alias di konfigurasi nginx (termasuk yang dimatikan), seluruh
  ~/MacPanel, dan bila konfigurasi tidak terbaca semua dianggap dilayani.
- Proyek yang sedang dipakai proses (cwd proses di dalamnya) tidak bisa dihapus; bila daftar proses tak bisa dibaca, semua dianggap dipakai.
- "Tidak aktif": tidak ada perubahan (folder proyek, isi tingkat atas, lockfile, .git) selama INACTIVE_DAYS hari.
- Klien hanya mengirim id (`pg:<12 hex>`, hash dari jalur relatif), TIDAK jalur. `run` memindai ulang dan hanya bertindak pada id
  yang di hasil segar berstatus ok, lalu mengecek ulang tepat sebelum menghapus (bukan symlink, di bawah rumah, nama dan manifest benar).
- Penghapusan permanen (bukan Tempat Sampah) karena isinya bisa dibuat ulang; tidak mengikuti symlink.
- Folder yang tidak terbaca dilaporkan; batas waktu pemindaian menandai hasil tidak lengkap.
"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from labcli import clean
from labcli.core import HOME, ROOT

PURGE_FILE = HOME / ".config/macminiops/clean-purge.json"
INACTIVE_DAYS = 30
MAX_DEPTH = 6
MAX_ROWS = 100
TIME_LIMIT = 60.0
SKIP_TOP = ("Library", "Applications", "Movies", "Music", "Pictures", "Public")
KINDS = {
    "node_modules": ("node", "package.json", ("package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock")),
    "vendor": ("php", "composer.json", ("composer.lock",)),
}
# Status "tidak layak" sekaligus kode alasan-dilewati di UI (dijaga tes terhadap SKIP_CODES).
INELIGIBLE = ("served", "running", "procs", "nolock", "recent")
ID_RE = re.compile(r"^pg:[0-9a-f]{12}\Z")
ROOT_RE = re.compile(r"(?<![\w$])(?:root|alias)\s+([^;{}]+);")
COMMENT_RE = re.compile(r"#[^\n]*")


def _id(rel):
    return "pg:" + hashlib.sha1(rel.encode()).hexdigest()[:12]


def _clean_name(s):
    return "".join(c if c.isprintable() else "?" for c in s)


def served_roots(nginx_dir=None, root=None):
    """(daftar jalur nyata, terbaca). Konfigurasi yang tak terbaca = tidak terbaca (pemanggil menganggap semua dilayani)."""
    root = Path(root or ROOT)
    d = Path(nginx_dir) if nginx_dir else root / "server/nginx"
    out = [os.path.realpath(root)]
    if not d.exists():
        return out, True
    try:
        files = [p for p in d.rglob("*") if p.is_file() and (".conf" in p.name)]
        for f in files:
            for m in ROOT_RE.finditer(COMMENT_RE.sub("", f.read_text(errors="replace"))):
                v = m.group(1).strip().strip("\"'")
                if v.startswith("/"):
                    out.append(os.path.realpath(v))
    except OSError:
        return out, False
    return out, True


def running_cwds():
    """(set jalur nyata cwd proses, ok). Satu panggilan lsof; gagal = tidak ok."""
    try:
        r = subprocess.run(["/usr/sbin/lsof", "-nP", "-d", "cwd", "-Fn"], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return set(), False
    if r.returncode not in (0, 1) or not r.stdout:
        return set(), False
    return {os.path.realpath(line[1:]) for line in r.stdout.splitlines() if line.startswith("n/")}, True


def _inside(child, parent):
    """child sama dengan / di bawah parent."""
    return child == parent or child.startswith(parent + os.sep)


def _related(a, b):
    """Satu jalur sama dengan / di bawah / di atas jalur lain."""
    return a == b or a.startswith(b + os.sep) or b.startswith(a + os.sep)


def _idle(d, lockfile, now):
    """Hari sejak perubahan terakhir proyek (folder, isi tingkat atas, lockfile, .git)."""
    newest = 0.0
    paths = [d, d / lockfile, d / ".git/HEAD", d / ".git/index", d / ".git/logs/HEAD"]
    try:
        paths += [Path(e.path) for e in os.scandir(d) if e.name not in KINDS and e.name != ".git"]
    except OSError:
        return 0
    for p in paths:
        try:
            newest = max(newest, os.lstat(p).st_mtime)
        except OSError:
            continue
    return max(0, int((now - newest) // 86400)) if newest else 0


def scan(*a, **kw):
    """Hasil: dict(at, rows, total, ok_total, dirs, unreadable, complete, truncated, procs_ok, nginx_ok, days). Hanya membaca."""
    return _scan(*a, **kw)[0]


def _scan(home=None, now=None, limit=TIME_LIMIT, clock=time.monotonic, served_fn=served_roots, procs_fn=running_cwds, size_fn=None):
    """(hasil, {id: jalur asli}). Jalur asli hanya dipakai di dalam proses; tidak pernah dikirim ke klien."""
    home = Path(os.path.realpath(home or HOME))
    now = now if now is not None else time.time()
    size_fn = size_fn or (lambda p: clean.du_bytes(p, timeout=60)[0])
    served, nginx_ok = served_fn()
    cwds, procs_ok = procs_fn()
    t0 = clock()
    found, unreadable, dirs, complete = [], [], 0, True
    try:
        dev = os.stat(home).st_dev
    except OSError:
        return dict(at=int(now), rows=[], total=0, ok_total=0, dirs=0, unreadable=[home.name], complete=False, truncated=False, procs_ok=procs_ok, nginx_ok=nginx_ok, days=INACTIVE_DAYS), {}
    stack = [(home, 0)]
    skip_real = {os.path.realpath(ROOT)}
    while stack:
        if clock() - t0 > limit:
            complete = False
            break
        d, depth = stack.pop()
        try:
            entries = list(os.scandir(d))
        except OSError:
            unreadable.append(_clean_name(str(d.relative_to(home)).split(os.sep)[0]) if d != home else home.name)
            continue
        dirs += 1
        for e in entries:
            try:
                if e.is_symlink() or not e.is_dir(follow_symlinks=False):
                    continue
                if e.name in KINDS:
                    kind, manifest, locks = KINDS[e.name]
                    if (d / manifest).is_file() and not (d / manifest).is_symlink():
                        found.append((Path(e.path), d, kind, locks))
                    continue
                if e.name.startswith(".") or e.name == ".git":
                    continue
                if d == home and e.name in SKIP_TOP:
                    continue
                if os.path.realpath(e.path) in skip_real or e.stat(follow_symlinks=False).st_dev != dev:
                    continue
                if depth + 1 <= MAX_DEPTH:
                    stack.append((Path(e.path), depth + 1))
            except OSError:
                continue
    rows, paths = [], {}
    for dep, proj, kind, locks in found:
        lock = next((n for n in locks if (proj / n).is_file()), None)
        preal = os.path.realpath(proj)
        if not nginx_ok or any(_related(preal, s) for s in served):
            state = "served"
        elif not procs_ok or any(_inside(c, preal) for c in cwds):
            state = "procs" if not procs_ok else "running"
        elif lock is None:
            state = "nolock"
        else:
            idle = _idle(proj, lock, now)
            state = "ok" if idle >= INACTIVE_DAYS else "recent"
        idle_days = _idle(proj, lock or "", now)
        rel = str(dep.relative_to(home))
        paths[_id(rel)] = dep
        rows.append(dict(id=_id(rel), project="~/" + _clean_name(str(proj.relative_to(home))), kind=kind, bytes=size_fn(dep), idle_days=idle_days, state=state))
    rows.sort(key=lambda r: -r["bytes"])
    kept = rows[:MAX_ROWS]
    res = dict(
        at=int(now),
        rows=kept,
        total=sum(r["bytes"] for r in kept),
        ok_total=sum(r["bytes"] for r in kept if r["state"] == "ok"),
        dirs=dirs,
        unreadable=sorted(set(unreadable)),
        complete=complete,
        truncated=len(rows) > MAX_ROWS,
        procs_ok=procs_ok,
        nginx_ok=nginx_ok,
        days=INACTIVE_DAYS,
    )
    return res, {r["id"]: paths[r["id"]] for r in kept}


def _rmtree(p):
    errs = []

    def onexc(fn, path, exc):
        try:  # folder tanpa izin tulis: coba sekali setelah memberi izin pemilik
            os.chmod(os.path.dirname(path), 0o700)
            fn(path)
        except OSError:
            errs.append((exc.strerror or str(exc))[:120])

    shutil.rmtree(p, onexc=onexc)
    return errs[0] if errs else None


def purge(ids, apply, home=None, now=None, history_path=None, purge_path=None, **scan_kw):
    """Pratinjau bila apply=False. Bentuk jawaban sama dengan `lab clean run`."""
    home = Path(os.path.realpath(home or HOME))
    if not ids:
        raise clean.CleanError("sebutkan id (lihat: lab clean purge scan)")
    result, paths = _scan(home, now, **scan_kw)
    fresh = {r["id"]: r for r in result["rows"]}
    items, skipped, total = [], [], 0
    for i in ids:
        if not ID_RE.match(i or ""):
            skipped.append(clean.skip(i, "id tidak sah", "bad_id"))
            continue
        r = fresh.get(i)
        if r is None:
            skipped.append(clean.skip(i, "folder sudah tidak ada atau berubah; cari ulang", "gone"))
            continue
        if r["state"] != "ok":
            code = r["state"] if r["state"] in INELIGIBLE else "changed"
            skipped.append(clean.skip(i, "proyek tidak memenuhi syarat (" + r["state"] + ")", code))
            continue
        p = paths[i]
        if p.is_symlink() or not os.path.isdir(p) or p.name not in KINDS or os.path.realpath(p) != str(p) or not str(p).startswith(str(home) + os.sep):
            skipped.append(clean.skip(i, "folder berubah sejak dicari; cari ulang", "changed"))
            continue
        kind, manifest, locks = KINDS[p.name]
        if not (p.parent / manifest).is_file() or not any((p.parent / n).is_file() for n in locks):
            skipped.append(clean.skip(i, "manifest atau lockfile hilang; cari ulang", "changed"))
            continue
        err = _rmtree(p) if apply else None
        items.append(dict(id=i, label=r["project"] + "/" + p.name, tier="review", bytes=r["bytes"], error=err))
        if not err:
            total += r["bytes"]
    res = dict(dry_run=not apply, items=items, skipped=skipped, bytes=total)
    if apply:
        clean.record_history(res, ids, path=history_path)
        forget([i["id"] for i in items if not i["error"]], path=purge_path)
    return res


def forget(ids, path=None):
    """Coret id yang sudah terhapus dari hasil pencarian tersimpan, supaya daftar di panel tidak menampilkan folder yang sudah tidak ada."""
    p = Path(path or PURGE_FILE)
    d = load(p)
    if d is None or not ids:
        return
    gone = set(ids)
    d["rows"] = [r for r in d["rows"] if r["id"] not in gone]
    d["total"] = sum(r["bytes"] for r in d["rows"])
    d["ok_total"] = sum(r["bytes"] for r in d["rows"] if r["state"] == "ok")
    try:
        save(d, p)
    except OSError:
        pass  # daftar basi tidak berbahaya: run selalu memindai ulang


def save(data, path=None):
    p = Path(path or PURGE_FILE)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data))
    os.chmod(tmp, 0o600)
    os.replace(tmp, p)


def load(path=None):
    try:
        d = json.loads(Path(path or PURGE_FILE).read_text())
    except (OSError, ValueError):
        return None
    ok = (
        isinstance(d, dict)
        and isinstance(d.get("rows"), list)
        and all(isinstance(r, dict) and isinstance(r.get("id"), str) and isinstance(r.get("project"), str) and isinstance(r.get("bytes"), int) and isinstance(r.get("state"), str) for r in d["rows"])
    )
    return d if ok else None
