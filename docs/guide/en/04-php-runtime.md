# Runtimes

## PHP
Several PHP versions (8.2 to 8.5) can be installed side by side. Each site chooses its own version, and each version has its own PHP-FPM pool.

### PHP version for web and terminal
- **Web**: set per site (the FPM socket in its configuration). A summary appears on the **Default PHP version** card.
- **Terminal (CLI)**: the `php` command picks a version through a shim, in this order: a `.php-version` file in that folder or above it, then the MacPanel site whose folder contains that folder (so it matches the web), then the **global default** set on that card.
- Several versions stay installed side by side; only the `php` command picks one. The `php8.2`, `php8.3`, `php8.4`, `php8.5` commands always use that version.
- Enable it once in Terminal: `lab php shims` (adds one PATH block to `~/.zshrc` with a backup; undo with `lab php shims --remove`). Then open a new terminal. Check with `lab php which`.
- Only interactive zsh terminals use the shim. Background processes (cron, workers) use the version you choose explicitly, and non-interactive scripts use Homebrew's default `php`.

The **Runtimes** menu provides:
- Install or remove PHP versions.
- **Extensions**: toggles for PECL extensions (redis, apcu, xdebug, imagick, and others). Extensions bundled with Homebrew PHP are already compiled in and cannot be turned off.
- **php.ini**: change common values such as `memory_limit`, `upload_max_filesize`, `max_execution_time`.
- **CLI php.ini**: `lab ini` only changes the FPM pool. For CLI limits (e.g. `memory_limit` for a large test suite), create an `.ini` file in `/opt/homebrew/etc/php/<version>/conf.d/` (e.g. `zz-lab-memory.ini`). `php_admin_value` settings on the FPM pool still override it.
- **FPM pool**: process mode and `pm.max_children` with consistency validation.
- **Composer**: view and update.

## Runtimes
Node, pnpm, Go, and Python are managed by `mise`. This menu shows the installed versions and lets you install other versions or change the default. Installation runs in the background; progress appears in the bottom-right corner.

## Workers and cron
The **Workers and cron** menu replaces Supervisor and crontab, and runs on top of launchd.
- **Workers**: always-on processes that are restarted automatically (Laravel queues, bots, and the like). Set the folder, command, PHP version, and number of processes.
- **Cron**: scheduled tasks, either at an interval (for example every 1 minute) or at specific times.
- The log for each worker and cron job can be viewed from the same page (the **Log** button).
- The **Type and command** column shows the task type (icon) and its short command, for example `php artisan schedule:run`; hover to see the full path.

### Suggestions for Laravel projects

The **Laravel projects** card below the list inspects your Laravel sites and gives suggestions. Nothing is created automatically.
- A project is recognized from an nginx site whose folder contains `artisan`. What is read: whether the code has scheduled tasks, the value of `QUEUE_CONNECTION` (only that value is read from `.env`), and whether any code dispatches jobs to a queue.
- A **Scheduler (cron)** is needed only if the code has scheduled tasks. The **Suggested** status means there are tasks but no `schedule:run` cron every minute yet; the primary button creates it.
- A **Queue worker** is needed only if `QUEUE_CONNECTION` is not `sync` and some code dispatches jobs. With `sync` or without jobs, the status is **Not needed**.
- For items marked **Not needed**, a subtle **Create manually** button is available if you still want to create one. **Exists** means a similar task is already registered.
- Each button opens a confirmation dialog showing the name, folder, command, and schedule; creating requires re-verification. Tasks run through launchd after you log in on the Mac mini.
