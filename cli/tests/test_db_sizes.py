"""lab db sizes: ukuran database per mesin (byte), tahan mesin mati dan keluaran aneh."""

import json
import subprocess

from labcli import db as D


def cp(out="", rc=0):
    return subprocess.CompletedProcess([], rc, out, "")


def test_sizes_collects_each_engine_and_skips_unreachable_ones(monkeypatch):
    def my(sql=None, args=(), stdin=None, binary="cli", eng="mysql"):
        return cp("urusin_demo\t2048\nurusin_landlord\t4096\n") if eng == "mysql" else cp("", 1)

    monkeypatch.setattr(D, "my_run", my)
    monkeypatch.setattr(D, "pg_run", lambda *a, **k: cp("dev\t7000000\nproj\t123\n"))
    assert D.db_sizes() == {"mariadb": {}, "mysql": {"urusin_demo": 2048, "urusin_landlord": 4096}, "pgsql": {"dev": 7000000, "proj": 123}}


def test_sizes_ignores_malformed_lines_and_null_sums(monkeypatch):
    monkeypatch.setattr(D, "my_run", lambda *a, **k: cp("ok\t10\nnosize\nbad\tabc\n\t5\nneg\t-3\nnull\tNULL\n"))
    monkeypatch.setattr(D, "pg_run", lambda *a, **k: cp("", 1))
    r = D.db_sizes()
    assert r["mysql"] == {"ok": 10} and r["mariadb"] == {"ok": 10} and r["pgsql"] == {}


def test_cmd_sizes_prints_one_json_document(monkeypatch, capsys):
    monkeypatch.setattr(D, "my_run", lambda *a, **k: cp("a\t1\n"))
    monkeypatch.setattr(D, "pg_run", lambda *a, **k: cp("b\t2\n"))
    D.cmd_sizes(None)
    assert json.loads(capsys.readouterr().out) == {"mariadb": {"a": 1}, "mysql": {"a": 1}, "pgsql": {"b": 2}}


def test_sizes_queries_exclude_system_schemas(monkeypatch):
    seen = []
    monkeypatch.setattr(D, "my_run", lambda sql=None, *a, **k: seen.append(sql) or cp(""))
    monkeypatch.setattr(D, "pg_run", lambda sql=None, *a, **k: seen.append(sql) or cp(""))
    D.db_sizes()
    assert all("information_schema" in s and "performance_schema" in s for s in seen[:2])
    assert "datistemplate" in seen[-1] and "postgres" in seen[-1]
