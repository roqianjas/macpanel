"""Versi aktif tiap mesin database: satu sumber kebenaran.

Berkas ~/.config/macminiops/db-versions.json menyimpan {"mariadb": "11.8", "mysql": "8.4", "pgsql": "17"}. Bila tidak ada,
dipakai nilai bawaan (yang berjalan saat fitur ini dibuat). Semua kode yang butuh nama formula, folder bin, atau label
membaca dari sini, supaya `lab db switch` cukup mengubah satu nilai.
"""

import json
import os
import re
from pathlib import Path

BREW_OPT = "/opt/homebrew/opt"
VAR = "/opt/homebrew/var"

DEFAULTS = {"mariadb": "11.8", "mysql": "8.4", "pgsql": "17"}
FORMULA = {"mariadb": "mariadb", "mysql": "mysql", "pgsql": "postgresql"}
LABEL = {"mariadb": "MariaDB", "mysql": "MySQL", "pgsql": "PostgreSQL"}
VER_RE = re.compile(r"^[0-9]{1,2}(\.[0-9]{1,2})?$")  # PG: 17, 18. MySQL/MariaDB: 8.4, 11.8, 10.11


def conf_path():
    return Path(os.environ.get("MACPANEL_DB_VERSIONS") or (Path.home() / ".config/macminiops/db-versions.json"))


def load(path=None):
    p = Path(path) if path else conf_path()
    try:
        d = json.loads(p.read_text())
    except (OSError, ValueError):
        d = {}
    out = dict(DEFAULTS)
    for k, v in (d if isinstance(d, dict) else {}).items():
        if k in DEFAULTS and isinstance(v, str) and VER_RE.match(v):
            out[k] = v
    return out


def save(eng, ver, path=None):
    if eng not in DEFAULTS or not VER_RE.match(ver):
        raise ValueError("mesin atau versi tidak valid")
    p = Path(path) if path else conf_path()
    cur = load(p)
    cur[eng] = ver
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(cur, indent=2) + "\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, p)


def active(eng):
    return load()[eng]


def formula(eng, ver=None):
    return f"{FORMULA[eng]}@{ver or active(eng)}"


def bindir(eng, ver=None):
    return f"{BREW_OPT}/{formula(eng, ver)}/bin/"


def label(eng, ver=None):
    return f"{LABEL[eng]} {ver or active(eng)}"


def datadir(eng, ver=None):
    """Folder data bawaan Homebrew. PostgreSQL per versi; MySQL dan MariaDB berbagi folder tetap."""
    return f"{VAR}/{FORMULA[eng]}@{ver or active(eng)}" if eng == "pgsql" else f"{VAR}/{'mysql' if eng == 'mysql' else 'mariadb'}"
