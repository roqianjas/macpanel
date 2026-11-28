"""lab php: pasang dan hapus versi PHP beserta pool FPM."""

import os
import time
from pathlib import Path

from labcli.core import BREW, HOME, OPS, PHPS, die, formula, sh, stream
from labcli.phpenv import php_prefix

POOL = """; Pool dev PHP {v}. Dikelola `lab php`. Unix socket 0600, tanpa TCP.
[dev]
user = {user}
group = staff
listen = /opt/homebrew/var/run/php-fpm-dev-{v}.sock
listen.mode = 0600
pm = ondemand
pm.max_children = 8
pm.process_idle_timeout = 30s
security.limit_extensions = .php
php_admin_value[expose_php] = 0
php_admin_value[memory_limit] = 512M
php_admin_value[upload_max_filesize] = 64M
php_admin_value[post_max_size] = 64M
php_admin_value[error_log] = /opt/homebrew/var/log/php-fpm-dev-{v}.log
php_admin_flag[log_errors] = on
"""


ETC = Path("/opt/homebrew/etc/php")


def prepare_fpm(v, etc=None):
    """Siapkan FPM versi v: nonaktifkan www.conf bawaan (membuka TCP 127.0.0.1:9000 dan merebut port dari versi lain),
    pastikan pool dev ada, lalu uji konfigurasi. Aman diulang. Dipanggil setelah install DAN setiap `brew upgrade` PHP,
    karena Homebrew mengembalikan www.conf bawaan saat upgrade. Mengembalikan daftar yang dilakukan."""
    d = Path(etc or ETC) / v / "php-fpm.d"
    done = []
    www = d / "www.conf"
    if www.exists():
        www.rename(d / "www.conf.disabled")
        done.append("www.conf dinonaktifkan")
    if write_pool(d / "dev.conf", v):
        done.append("pool dev ditulis")
    t = sh([php_prefix(v) + "/sbin/php-fpm", "-t"])
    if t.returncode:
        die("php-fpm -t gagal: " + (t.stderr or t.stdout)[-300:])
    return done


def version_of_formula(name):
    """'php@8.3' -> '8.3'; formula tak dikenal -> None."""
    return next((v for v in PHPS if formula(v) == name), None)


def write_pool(path, v):
    """Tulis pool dev bila belum ada. Bila sudah ada dan sah (socket yang benar), BIARKAN: file itu memuat penyetelan
    pengguna (lab ini set / panel) yang tidak boleh hilang saat `php install` dijalankan ulang. Bila ada tetapi tidak
    sah, simpan cadangan berstempel waktu lalu tulis ulang dari templat."""
    want = f"listen = /opt/homebrew/var/run/php-fpm-dev-{v}.sock"
    if path.exists():
        cur = path.read_text()
        if want in cur and "[dev]" in cur:
            return False
        path.rename(path.with_name(f"{path.name}.bak.{time.strftime('%Y%m%d-%H%M%S')}"))
    path.write_text(POOL.format(v=v, user=os.environ.get("USER", HOME.name)))
    return True


def php(a):
    if a.act == "list":
        for v in PHPS:
            ok = Path(php_prefix(v)).exists()
            sock = Path(f"/opt/homebrew/var/run/php-fpm-dev-{v}.sock").exists()
            ver = sh([php_prefix(v) + "/bin/php", "-r", "echo PHP_VERSION;"]).stdout if ok else "-"
            print(f"{v}  terpasang={'ya' if ok else 'tidak':5} versi={ver:8} fpm_socket={'ada' if sock else '-'}")
        return
    v = a.version
    if v not in PHPS:
        die(f"versi didukung: {', '.join(PHPS)} (8.1 dan lebih lama dinyatakan deprecated di Homebrew)")
    f = formula(v)
    if a.act == "install":
        if not Path(php_prefix(v)).exists():
            for i in range(3):
                if stream([BREW, "install", f]) == 0:
                    break
                print("percobaan", i + 1, "gagal, ulangi...")
                time.sleep(8)
            else:
                die("brew install gagal")
        prepare_fpm(v)
        sh([BREW, "services", "restart", f], check=True)
        time.sleep(3)
        if not Path(f"/opt/homebrew/var/run/php-fpm-dev-{v}.sock").exists():
            die("socket FPM tidak muncul")
        print(f"OK: PHP {v} terpasang, FPM socket aktif. Pakai: lab site add <nama> <folder> --php {v}")
    elif a.act == "remove":
        used = [p.name for p in (OPS / "nginx/sites").glob("*.conf") if f"php-fpm-dev-{v}.sock" in p.read_text()]
        if used:
            die(f"masih dipakai situs: {', '.join(used)}")
        sh([BREW, "services", "stop", f])
        sh([BREW, "uninstall", f], check=True)
        print(f"OK: PHP {v} dihapus")
