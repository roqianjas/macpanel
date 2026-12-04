"""lab docker app: katalog aplikasi Docker berbasis manifest (pasang, hapus, pilih versi).

Manifest ada di labcli/dockerapps/*.json. Alur pasang: pilih versi (daftar tertutup dari git ls-remote) -> clone -> tambal -> .env
(tidak pernah menimpa yang sudah ada) -> compose up (dengan kebijakan keamanan panel dan percobaan ulang) -> situs nginx -> uji.
Hapus: container dan situs dihapus, data disimpan; --delete-data juga menghapus volume, image, dan folder.
"""

import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path

from labcli import docker as dkr
from labcli.core import OPS, ROOT, die

MANIFESTS = Path(__file__).parent / "dockerapps"
GIT = "/usr/bin/git"
MARKER = ".macpanel-app.json"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,29}$")
REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,60}$")
RETRIES = 5


def www():
    return (ROOT / "wwwroot").resolve()


def manifests():
    out = {}
    for f in sorted(MANIFESTS.glob("*.json")):
        m = json.loads(f.read_text())
        if ID_RE.match(m["id"]) and m["id"] == f.stem:
            out[m["id"]] = m
    return out


def manifest(app_id):
    m = manifests().get(app_id or "")
    if not m:
        die(f"aplikasi '{app_id}' tidak ada di katalog")
        raise SystemExit(1)
    return m


def app_dir(m):
    d = www() / m["dir"]
    if d.parent != www() or d.is_symlink():
        die("folder aplikasi tidak valid")
    return d


def git(*args, cwd=None, timeout=120):
    return subprocess.run([GIT, *args], cwd=cwd, text=True, capture_output=True, timeout=timeout, env=dict(os.environ, GIT_TERMINAL_PROMPT="0"))


def marker(d):
    try:
        return json.loads((d / MARKER).read_text())
    except (OSError, ValueError):
        return {}


def write_marker(d, **kw):
    cur = marker(d)
    cur.update(kw)
    (d / MARKER).write_text(json.dumps(cur))


def remote_ok(d, m):
    r = git("-C", str(d), "remote", "get-url", "origin", timeout=20)
    return r.returncode == 0 and r.stdout.strip().rstrip("/").removesuffix(".git") == m["repo"].rstrip("/").removesuffix(".git")


def current_ref(d):
    r = git("-C", str(d), "describe", "--tags", "--always", timeout=20)
    return r.stdout.strip() if r.returncode == 0 else ""


def site_exists(m):
    return (OPS / "nginx/sites" / f"{m['site']}.conf").exists()


def containers(m):
    """(total, berjalan) container proyek compose."""
    if not dkr.running():
        return 0, 0
    r = dkr.dk("ps", "-a", "--filter", f"label=com.docker.compose.project={m['dir']}", "--format", "{{.State}}")
    if isinstance(r, int):
        return 0, 0
    st = [x for x in r.stdout.split() if x]
    return len(st), sum(1 for x in st if x == "running")


def status(m):
    d = app_dir(m)
    mk = marker(d) if d.is_dir() else {}
    total, up = (0, 0)
    has = d.is_dir() and dkr.compose_file(d) is not None and remote_ok(d, m)
    if not has:
        state = "not_installed"
    elif mk.get("state") == "removed":
        state = "removed"
    else:
        total, up = containers(m)
        state = "running" if up else "stopped"
    if state == "removed":
        total, up = (0, 0)
    return dict(
        id=m["id"],
        name=m["name"],
        desc=m["desc"],
        state=state,
        ref=(mk.get("ref") or current_ref(d)) if has else "",
        site=f"{m['site']}.lab" if has and site_exists(m) else "",
        containers=total,
        running=up,
        data_kept=state == "removed",
    )


def refs(m):
    """Daftar versi yang boleh dipilih: tag sesuai pola (terbaru dulu) + cabang utama. Tertutup: tidak menerima ref bebas."""
    r = git("ls-remote", "--tags", "--refs", m["repo"], timeout=90)
    if r.returncode:
        die("tidak bisa membaca daftar versi dari GitHub: " + (r.stderr or r.stdout).strip()[-200:])
    tags = []
    for ln in r.stdout.splitlines():
        name = ln.split("refs/tags/")[-1].strip()
        if re.match(m["tag_re"], name):
            tags.append(name)
    tags.sort(key=lambda t: [int(x) for x in re.findall(r"\d+", t)], reverse=True)
    return [dict(ref=t, kind="tag") for t in tags] + [dict(ref=m["branch"], kind="branch")]


def apply_patches(d, m):
    done, skipped = [], []
    for p in m.get("patches", []):
        f = (d / p["file"]).resolve()
        if d.resolve() not in f.parents or not f.is_file():
            skipped.append(p["file"])
            continue
        s = f.read_text()
        if p["to"] in s:
            done.append(p["file"])
        elif p["from"] in s:
            f.write_text(s.replace(p["from"], p["to"], 1))
            done.append(p["file"])
        else:
            skipped.append(p["file"])
    return done, skipped


def write_env(d, m):
    f = d / ".env"
    if f.exists():
        return False
    body = "\n".join(ln.replace("{random}", secrets.token_hex(24)) for ln in m["env"]) + "\n"
    fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as h:
        h.write(body)
    return True


def compose_base(d, f):
    return ["compose", "-f", str(f), "--project-directory", str(d), "-p", d.name]


def compose_up(d, log=print):
    f = dkr.compose_file(d)
    errs = dkr.policy_errors(dkr.compose_cfg(d, f))
    if errs:
        die("ditolak oleh kebijakan keamanan: " + "; ".join(errs))
    for i in range(1, RETRIES + 1):
        # --build wajib: tanpa ini compose memakai ulang image lama walau kode sudah berganti versi, sehingga versi yang
        # tercatat tidak sama dengan yang berjalan. Bila kode tidak berubah, lapisan cache membuatnya cepat.
        if dkr.dk(*compose_base(d, f), "up", "-d", "--build", "--remove-orphans", stream=True) == 0:
            return
        log(f"percobaan {i}/{RETRIES} gagal (biasanya jaringan memutus unduhan); lapisan yang sudah jadi tersimpan")
        time.sleep(5)
    die("pembangunan gagal setelah beberapa percobaan; jalankan lagi, kemajuan tersimpan")


def wait_http(port, tries=40):
    import urllib.request

    for _ in range(tries):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=5) as r:
                if r.status < 500:
                    return True
        except Exception:
            pass
        time.sleep(3)
    return False


def site_add(m):
    if not site_exists(m):
        r = subprocess.run([str(OPS / "scripts/lab"), "site", "add", m["site"], str(m["port"])], text=True, capture_output=True, timeout=120)
        if r.returncode:
            die("situs nginx gagal dibuat: " + (r.stderr or r.stdout).strip()[-200:])


def site_remove(m):
    if site_exists(m):
        r = subprocess.run([str(OPS / "scripts/lab"), "site", "remove", m["site"]], text=True, capture_output=True, timeout=120)
        if r.returncode:
            die("situs nginx gagal dihapus: " + (r.stderr or r.stdout).strip()[-200:])


def free_gb(path):
    return shutil.disk_usage(path).free / 1e9


def install(a, log=print):
    m = manifest(a.id)
    dkr.need_running()
    if not REF_RE.match(a.ref or ""):
        die("versi tidak valid")
    allowed = {r["ref"] for r in refs(m)}
    if a.ref not in allowed:
        die(f"versi '{a.ref}' tidak ada di daftar (tag atau {m['branch']})")
    d = app_dir(m)
    if status(m)["state"] in ("running", "stopped"):
        die(f"{m['name']} sudah terpasang; hapus dulu bila ingin memasang versi lain")
    if d.exists() and not (dkr.compose_file(d) and remote_ok(d, m)):
        die(f"folder {d.name} sudah ada tetapi bukan {m['name']}; tidak ditimpa")
    need = m.get("min_free_gb", 5)
    if free_gb(www()) < need:
        die(f"ruang disk kurang dari {need} GB")
    log(f"[1/5] mengambil {m['name']} {a.ref}")
    if not d.exists():
        r = git("clone", "--depth", "1", "--branch", a.ref, m["repo"], str(d), timeout=600)
        if r.returncode:
            shutil.rmtree(d, ignore_errors=True)
            die("clone gagal: " + (r.stderr or r.stdout).strip()[-200:])
    else:
        git("-C", str(d), "checkout", "-q", "--", ".", timeout=60)  # buang tambalan lama; .env dan data (ter-ignore) tidak tersentuh
        r = git("-C", str(d), "fetch", "--depth", "1", "origin", a.ref, timeout=600)
        if r.returncode:
            die("fetch gagal: " + (r.stderr or r.stdout).strip()[-200:])
        r = git("-C", str(d), "checkout", "-q", "-f", "FETCH_HEAD", timeout=60)
        if r.returncode:
            die("checkout gagal: " + (r.stderr or r.stdout).strip()[-200:])
    log("[2/5] menerapkan tambalan keamanan")
    done, skipped = apply_patches(d, m)
    for s in skipped:
        log(f"  tambalan dilewati (pola tidak ditemukan di versi ini): {s}")
    log("[3/5] menyiapkan .env" + (" (baru, kunci LLM kosong)" if write_env(d, m) else " (yang ada dipakai, tidak diubah)"))
    log("[4/5] membangun dan menyalakan container (bisa 10-20 menit pertama kali)")
    compose_up(d, log)
    log("[5/5] membuat situs nginx dan menguji")
    site_add(m)
    write_marker(d, id=m["id"], ref=a.ref, state="installed")
    if not wait_http(m["port"]):
        die(f"container jalan tetapi 127.0.0.1:{m['port']} belum menjawab; lihat log proyek")
    print(f"OK: {m['name']} {a.ref} terpasang di https://{m['site']}.lab")


def remove(a, log=print):
    m = manifest(a.id)
    if a.delete_data and not a.yes:
        die("menghapus data butuh --yes")
    d = app_dir(m)
    st = status(m)
    if st["state"] == "not_installed":
        die(f"{m['name']} belum terpasang")
    if st["state"] != "removed":
        dkr.need_running()
        f = dkr.compose_file(d)
        base = compose_base(d, f)
        log("menghentikan dan menghapus container" + (" beserta volume data" if a.delete_data else " (data disimpan)"))
        if dkr.dk(*base, "down", *(["-v"] if a.delete_data else []), stream=True) != 0:
            die("compose down gagal")
        site_remove(m)
        write_marker(d, state="removed")
    if a.delete_data:
        if dkr.running():
            dkr.dk("image", "rm", "-f", f"{m['id']}:local")
        if d.resolve().parent != www() or d.is_symlink() or d.name != m["dir"]:
            die("folder aplikasi tidak aman untuk dihapus")
        shutil.rmtree(d)
        print(f"OK: {m['name']} dihapus beserta data, volume, image, dan folder")
        return
    print(f"OK: {m['name']} dihapus; data, .env, volume, dan image disimpan (pasang lagi memakainya)")


def cmd_app(a):
    if a.act == "list":
        print(json.dumps(dict(apps=[status(m) for m in manifests().values()])))
    elif a.act == "versions":
        m = manifest(a.id)
        d = app_dir(m)
        cur = marker(d).get("ref") or (current_ref(d) if d.is_dir() else "")
        print(json.dumps(dict(refs=refs(m), current=cur)))
    elif a.act == "install":
        install(a)
    elif a.act == "remove":
        remove(a)
    sys.stdout.flush()
