# Changelog

## Unreleased

- `lab db rehearse <engine> <version>`: dry run of a major database upgrade (PostgreSQL 17 to 18, MySQL 8.4 to 9.7, MariaDB 11.8 to 12.3, ...). It reads the live data, restores it into a throwaway instance of the target version on a random loopback port, compares every database, table row count and user, then deletes the instance and the dumps (they contain data and password hashes). Live data is never modified. It refuses downgrades (compared numerically, not as text), a missing target formula, too little disk and databases over 8 GB. The migration engine (`labcli/dbswitch.py`) is tested with the real Homebrew binaries for all three engines (15 integration tests, opt in with `MACPANEL_DB_INTEGRATION=1`) and unit tests. The cutover itself (`lab db switch`) and a panel button are NOT built yet.

- Database versions are no longer hardcoded: a single source (`~/.config/macminiops/db-versions.json`, defaults 17 / 8.4 / 11.8 = what runs today) feeds the CLI (`lab db ...`), the service catalog, `backup.sh`, `logrotate.sh` and the Databases page labels (taken from `/api/services`). New `lab db active [engine] [bin|formula|version]`. The "do not clean" list of database data folders now covers every `postgresql@X` folder found on disk, so an old version kept after a switch stays protected. Groundwork for a later `lab db switch`; behaviour is unchanged today.

- Fix: the Applications page listed a fixed PHP-FPM 8.2-8.5 and tied "8.5" to Homebrew's `php` formula (now 8.6), so 8.6 was missing and 8.5 showed the wrong version and could not be controlled. PHP-FPM rows are now generated from the detected series (`php@X.Y`, `php` only for the newest). Homebrew's alias `php@<latest>` -> `php` is no longer mistaken for a versioned formula, and the active keg is used when old kegs linger.

- New versions are no longer "updates". A new series (PHP 8.7, Node 28, Python 3.15, Go 1.28, ...) appears in a separate **New versions** tab with an Install button and is installed side by side; older versions and the default are untouched. "Update" only moves within the same series. PHP versions are detected dynamically (Homebrew's `php` formula moves to the newest series, so older ones are released to `php@X.Y` by `lab php rotate`); the panel and CLI accept any well-formed `8.N` >= 8.2 instead of a fixed 8.2-8.5 list, and site/task/installer forms list the installed versions. Single-version tools (e.g. Composer) get a Pin/Unpin button (`lab update pin`, `POST /api/updates/pin`) so a new major does not slip in.

- Fix: upgrading a PHP formula (`php@8.x`) left PHP-FPM down and every PHP site returning 502. Homebrew restores its default `www.conf` (a pool on TCP 127.0.0.1:9000) on upgrade, so FPM versions fought over port 9000. `lab update apply` now disables `www.conf`, keeps the existing `dev` pool (tuning preserved), tests the config and only then restarts; a failing config test stops before the restart. Shared with `lab php install` (`prepare_fpm`).
- Updates: `lab update check --json` groups updates by kind (runtime, service, app, tool, library, panel). npm apps such as 9Router are now detected and can be upgraded with a health check and automatic rollback; dependency libraries are upgraded together (`lib:all`, major bumps skipped); a new PHP/Python/Node series counts as major. The panel itself is only reported (upgrade with `make deploy`). The Updates page now has one tab per kind (empty tabs hidden), search and paging per tab, stacked rows on phones, and "All" leaves libraries out (they have their own tab).
- Fix: `make cli-test` swallowed pytest's exit code (a trailing `find` overwrote it), so failing CLI tests did not fail `make check`. It now fails correctly.
- Disk cleanup: rows whose related app is running (e.g. Chrome) are now marked with a lock and "close it first", their checkbox is disabled and "Select all" skips them; a run that cleans nothing says so in a warning instead of "0 B freed". The npm cache is no longer blocked by unrelated Node processes (only `npm`/`pnpm` count), which previously made it impossible to clean while any always-on Node service ran.
- Disk cleanup now detects other apps' caches dynamically: direct subfolders of `~/Library/Caches` and `~/.cache` are scanned on every analysis, so newly installed apps appear without a code change. A new "Detected automatically" card has filters (Safe / Review / Locked / App removed / Apple system), search, paging, a toggle for items under 50 MB, and "select all results". Classes are recomputed at delete time: Apple system caches, running apps and unreadable folders are Locked and never deleted; caches of removed apps are Safe; the rest is Review and needs an explicit confirmation (`--confirm-review`, `review_ack`). Ids are `lc:<name>` / `xc:<name>`, rebuilt server-side from the name, symlinks are never followed.
- PHP versions made explicit: a "Default PHP version" card on PHP and runtime shows the CLI default and the web version per site. The web side is a compact per-version site count (it stays one short row however many sites exist; per-site detail is on the Websites page). The terminal `php` command now follows a shim (`lab php shims`): `.php-version`, then the MacPanel site for the folder (same as the web), then a global default (`lab php default`, also settable from the panel). `php8.2`-`php8.5` always use that version.
- Sizes now match macOS: storage, network and file sizes use base 1000 (GB, as in Finder and System Settings), memory uses base 1024 labelled GB (as in About This Mac). The Disk card also shows the purgeable space macOS can free by itself, so it lines up with the "available" figure in System Settings.
- Extra domains: a pasted full URL is trimmed to the host name when the field loses focus and on save; pressing Enter now adds a new line (it was removed before); a note explains that Public-tab addresses need no registration.
- Sites whose project folder is outside `~/MacPanel/wwwroot` show a clear "not available through the panel" notice on the Deploy and .env tabs instead of a raw load error.
- Temporary public access per site (Public tab, `lab public`) through Cloudflare Quick Tunnel: one loopback listener per site, explicit confirmation + step-up, time limit with automatic shutdown, Activity log, never restarts after reboot. Listener files live in `nginx/public/`, outside `sites/`, so they never appear as sites. Cloudflare Tunnel is an optional app (install/stop/remove from Apps). The Apps page can now install and remove Apache too.
- Extra domains accept any host name (e.g. a Tailscale Funnel name) with an explicit public-exposure confirmation; only `.lab` names get an mkcert certificate.

## 0.1.0 (first public release, macOS only)

MacPanel is a self-hosted web control panel for a Mac (Apple Silicon) used as a development server: the aaPanel/cPanel experience, native, reachable only over a private network such as Tailscale.

**Sites and runtimes:** nginx sites (PHP, static, reverse proxy), per-site PHP 8.2-8.5 with PECL extensions, local HTTPS (mkcert), rewrite rules, config history with automatic rollback, optional Apache (`.htaccess`) behind nginx, Go/Python/Next.js projects, Composer, deploy and GitHub webhook.

**Data:** MariaDB, MySQL and PostgreSQL (create, dump, restore, extra users with privileges, root password rotation), Redis with required password, Adminer.

**Operations:** services and optional apps, workers and cron on launchd (Shell, PHP, Node, Python and URL task types, full cron schedules, `@reboot`), scheduled local backups, disk and memory cleanup (`lab clean`, `lab mem`), staged uninstall (`lab uninstall`), Tailscale status, exposure checker, `pf` firewall helper (prints the `sudo` commands for you), optional Docker via Colima.

**Monitoring:** CPU, memory, disk, bandwidth and hardware health with history, alerts (in panel and optional ntfy push).

**Security:** loopback bind, password + TOTP (per account), step-up for destructive actions, hash-chained audit log, admin/viewer roles, scoped API tokens with `panelctl`, strict CSP, no web shell, no `sudo` from the web.

**Interface:** four styles (Kertas Teknis, Bengkel, Ruang Mesin, Kaca Dingin) with light/dark and accent colour, global search (Ctrl K), profile menu with avatar or photo, per-account language (Indonesian and English, more can be added with one file), skeleton loading, responsive down to 320 px, accessible (keyboard, 44 px targets, reduced motion), configurable panel logo and favicon.

**Install:** `./install.sh` (never uses `sudo`; `--dry-run` shows the plan), with a guided finish for the admin account.

### Known limits
- macOS on Apple Silicon with Homebrew only. No Linux support yet.
- The interface is fully Indonesian/English, but the in-panel user guide, hardware/network/disk-forecast alert texts, the disk-cleanup catalog descriptions and server error messages are Indonesian only.
- Backups are local only (no offsite upload). No ACME/Let's Encrypt (local mkcert only), no email/Telegram/webhook notifications (ntfy push exists).
- The installer's system steps were verified on the author's machine, not on a freshly provisioned Mac.
