#!/bin/bash
MP="${MACPANEL_HOME:-$HOME/MacPanel}"
# Backup staging: ~/MacPanel/wwwroot + DB dumps + dotfiles -> ~/MacPanel/backup/staging/<timestamp>/
# Bukan backup sungguhan sampai disalin ke media lain (disk eksternal / cloud). Lihat DEST di bawah.
# Private key SSH SENGAJA tidak ikut. Kata sandi DB tidak ikut dicetak ke log.
set -euo pipefail
export PATH=/opt/homebrew/bin:$PATH
TS=$(date +%Y%m%d-%H%M%S)
OUT="$MP/backup/staging/$TS"
KEEP=7
CONF="$HOME/.config/macminiops/backup.conf"
if [ -f "$CONF" ]; then K=$(sed -n 's/^KEEP=\([0-9]\{1,3\}\)$/\1/p' "$CONF" | head -1); [ -n "$K" ] && [ "$K" -ge 1 ] && KEEP=$K; fi
# Jadwal otomatis (bukan manual `lab backup run`, yang mengirim BACKUP_FORCE=1): hormati ENABLED dan EVERY_DAYS
if [ -z "${BACKUP_FORCE:-}" ] && [ -f "$CONF" ]; then
  EN=$(sed -n 's/^ENABLED=\([01]\)$/\1/p' "$CONF" | head -1); EV=$(sed -n 's/^EVERY_DAYS=\([0-9]\{1,2\}\)$/\1/p' "$CONF" | head -1)
  [ "${EN:-1}" = 0 ] && { echo "backup otomatis dimatikan; dilewati"; exit 0; }
  if [ "${EV:-1}" -gt 1 ] 2>/dev/null; then
    LAST=$(ls -1d "$MP"/backup/staging/20* 2>/dev/null | tail -1)
    if [ -n "$LAST" ] && [ $(( $(date +%s) - $(stat -f %m "$LAST") )) -lt $(( EV * 86400 - 7200 )) ]; then echo "backup terakhir kurang dari $EV hari; dilewati"; exit 0; fi
  fi
fi
mkdir -p "$OUT"; chmod 700 "$MP/backup" "$MP/backup/staging" "$OUT"

# Tujuan offsite + kunci publik age (lab backup dest set ...). Berkas terpisah dari backup.conf.
DEST_CONF="$HOME/.config/macminiops/backup-dest.conf"
OFFSITE_DIR=""; AGE_RECIPIENT=""
if [ -f "$DEST_CONF" ]; then
  OFFSITE_DIR=$(sed -n 's/^OFFSITE_DIR=\(\/Volumes\/.*\)$/\1/p' "$DEST_CONF" | head -1)
  AGE_RECIPIENT=$(sed -n 's/^AGE_RECIPIENT=\(age1[0-9a-z]*\)$/\1/p' "$DEST_CONF" | head -1)
fi

lab_bin() { "$(dirname "$0")/lab" db active "$1" bin; }
echo "[1/7] PostgreSQL dump"
set -a; . "$HOME/.config/macminiops/db.env"; set +a
PGPASSWORD="$POSTGRES_PASSWORD" "$(lab_bin pgsql)"pg_dumpall --no-role-passwords -h 127.0.0.1 -U dev | gzip > "$OUT/postgres-all.sql.gz"

echo "[2/7] MySQL dump"
MYSQL_PWD="$MYSQL_ROOT_PASSWORD" "$(lab_bin mysql)"mysqldump -h127.0.0.1 -P3307 -uroot --all-databases --single-transaction --no-tablespaces --routines --events | gzip > "$OUT/mysql-all.sql.gz"
if [ -n "${MARIADB_ROOT_PASSWORD:-}" ]; then
  MYSQL_PWD="$MARIADB_ROOT_PASSWORD" "$(lab_bin mariadb)"mariadb-dump -h127.0.0.1 -P3306 -uroot --all-databases --single-transaction --routines --events | gzip > "$OUT/mariadb-all.sql.gz"
fi

echo "[3/7] ~/MacPanel/wwwroot (tanpa node_modules/.venv/build cache, tanpa .env)"
# bagian ini bernama 'developer' demi kompatibilitas arsip lama; isinya MacPanel (situs, server, docs) tanpa folder backup
MPREL="${MP#$HOME/}"
tar -czf "$OUT/developer.tar.gz" -C "$HOME" \
  --exclude='node_modules' --exclude='.venv' --exclude='__pycache__' --exclude='dist' --exclude='.next' \
  --exclude='.env' --exclude='.env.*' --exclude="$MPREL/backup" \
  "$MPREL" Developer 2>/dev/null || [ $? -eq 1 ]

echo "[4/7] Dotfiles"
cd "$HOME"
FILES=""
for f in .zshrc .zprofile .gitconfig .gitignore_global .ssh/config .config/mise/config.toml; do [ -e "$f" ] && FILES="$FILES $f"; done
tar -czf "$OUT/dotfiles.tar.gz" $FILES
ls "$HOME"/.ssh/*.pub >/dev/null 2>&1 && tar -czf "$OUT/ssh-public-keys.tar.gz" .ssh/*.pub .ssh/authorized_keys 2>/dev/null || true

echo "[5/7] DB panel (snapshot konsisten; kunci enkripsi TOTP ada di Keychain dan SENGAJA tidak ikut)"
PANEL_DB="$HOME/.config/macminiops/panel/panel.db"
if [ -f "$PANEL_DB" ]; then
  sqlite3 "$PANEL_DB" ".backup '$OUT/panel.db'" && chmod 600 "$OUT/panel.db"
  [ "$(sqlite3 "$OUT/panel.db" 'PRAGMA integrity_check;')" = "ok" ] || { echo "snapshot DB panel rusak"; exit 1; }
  sqlite3 "$OUT/panel.db" 'PRAGMA journal_mode=DELETE;' >/dev/null; rm -f "$OUT/panel.db-shm" "$OUT/panel.db-wal"   # snapshot satu berkas, tanpa berkas samping WAL
fi

echo "[6/7] Database aplikasi Docker (postgres dalam container; dilewati bila Docker mati)"
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  for c in $(docker ps --format '{{.Names}}' 2>/dev/null | grep -E -- '-postgres-[0-9]+$' || true); do
    if docker exec "$c" sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' 2>/dev/null | gzip > "$OUT/docker-$c.sql.gz" && [ "$(gzip -dc "$OUT/docker-$c.sql.gz" | wc -c)" -gt 1000 ]; then
      echo "  dump $c OK"
    else
      rm -f "$OUT/docker-$c.sql.gz"; echo "peringatan: dump $c gagal atau kosong"
    fi
  done
else
  echo "  Docker tidak berjalan: database aplikasi Docker TIDAK ikut backup ini"
fi

echo "[7/7] Rahasia terenkripsi (.env situs, data 9Router, db.env) dengan kunci publik age"
if [ -n "$AGE_RECIPIENT" ] && command -v age >/dev/null 2>&1; then
  LIST=$(mktemp "${TMPDIR:-/tmp}/bk-secrets.XXXXXX")
  ( cd "$HOME"
    find "$MPREL/wwwroot" -maxdepth 3 \( -name node_modules -o -name vendor -o -name .git \) -prune -o -type f \( -name '.env' -o -name '.env.*' \) ! -name '*.example' ! -name '*.bak*' -print
    for f in .config/macminiops/db.env .config/macminiops/redis.env; do [ -f "$f" ] && echo "$f"; done
    [ -d .9router ] && find .9router -type f ! -path '.9router/logs/*' ! -path '.9router/runtime/*' ! -path '.9router/backups/*' -print
  ) > "$LIST" 2>/dev/null || true
  if [ -s "$LIST" ]; then
    tar -czf - -C "$HOME" -T "$LIST" 2>/dev/null | age -r "$AGE_RECIPIENT" > "$OUT/secrets.tar.gz.age" && chmod 600 "$OUT/secrets.tar.gz.age" \
      && echo "  secrets.tar.gz.age OK ($(wc -l < "$LIST" | tr -d ' ') berkas; hanya pemegang kunci privat age yang bisa membuka)" \
      || { rm -f "$OUT/secrets.tar.gz.age"; echo "peringatan: enkripsi rahasia gagal"; }
  fi
  rm -f "$LIST"
else
  echo "  DILEWATI: kunci publik age belum diatur (lab backup dest set --age-recipient age1...). Rahasia tidak ikut backup."
fi

# Checksum + validasi arsip
( cd "$OUT" && shasum -a 256 * > SHA256SUMS && for f in *.gz; do gzip -t "$f"; done )
echo "OK: $OUT"; du -sh "$OUT"

# Retensi lokal
"$MP/server/scripts/lab" backup prune --auto || echo "peringatan: pembersihan otomatis gagal"

# Offsite: salin ke disk eksternal lalu verifikasi checksum. Gagal = peringatan keras, bukan diam-diam.
LAST="$HOME/.config/macminiops/offsite-last.json"
if [ -n "$OFFSITE_DIR" ]; then
  VOL="/Volumes/$(echo "${OFFSITE_DIR#/Volumes/}" | cut -d/ -f1)"
  fail_off() { printf '{"ok":false,"dir":"%s","at":%s,"error":"%s"}\n' "$OFFSITE_DIR" "$(date +%s)" "$1" > "$LAST"; echo "PERINGATAN OFFSITE: $1"; }
  if ! mount | grep -q " on $VOL "; then fail_off "disk $VOL tidak terpasang"
  elif ! mkdir -p "$OFFSITE_DIR/macmini-backup/$TS" 2>/dev/null; then fail_off "tidak bisa menulis ke $OFFSITE_DIR"
  elif ! rsync -rt "$OUT/" "$OFFSITE_DIR/macmini-backup/$TS/" 2>/dev/null; then fail_off "rsync gagal"
  elif ! ( cd "$OFFSITE_DIR/macmini-backup/$TS" && shasum -a 256 -c SHA256SUMS >/dev/null 2>&1 ); then fail_off "verifikasi checksum salinan offsite gagal"
  else
    printf '{"ok":true,"name":"%s","dir":"%s","at":%s}\n' "$TS" "$OFFSITE_DIR" "$(date +%s)" > "$LAST"; chmod 600 "$LAST"
    echo "OK offsite: $OFFSITE_DIR/macmini-backup/$TS (checksum terverifikasi)"
    # retensi offsite: sama dengan KEEP lokal
    ls -1d "$OFFSITE_DIR"/macmini-backup/20??????-?????? 2>/dev/null | sort -r | awk -v k="$KEEP" 'NR>k' | while read -r old; do rm -rf -- "$old"; done
  fi
else
  echo "offsite belum diatur (lab backup dest set --dir /Volumes/<disk>/...); salinan hanya di disk ini."
fi

# DEST (isi nanti, jangan simpan kredensial di skrip):
#   disk eksternal : rsync -a "$OUT/" /Volumes/<NAMA>/macmini-backup/$TS/
#   cloud (restic) : restic -r <repo> backup "$OUT"
