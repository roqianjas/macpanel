import { describe, expect, it } from "vitest";
import { parseTaskCommand } from "./command";

describe("parseTaskCommand", () => {
  it("path absolut php dipendekkan tetapi argumen utuh", () => {
    expect(parseTaskCommand("/opt/homebrew/opt/php@8.3/bin/php artisan schedule:run")).toEqual({ type: "php", text: "php artisan schedule:run" });
    expect(parseTaskCommand("php artisan queue:work --tries=3")).toEqual({ type: "php", text: "php artisan queue:work --tries=3" });
    expect(parseTaskCommand("/opt/homebrew/bin/composer install").type).toBe("php");
  });
  it("node dan python dikenali lewat nama biner", () => {
    expect(parseTaskCommand("/path/to/mise/shims/node worker.js")).toEqual({ type: "node", text: "node worker.js" });
    expect(parseTaskCommand("/usr/bin/python3 job.py").type).toBe("python");
    expect(parseTaskCommand("npm run start").type).toBe("node");
  });
  it("shell dan url membuang penanda; biner lain tetap utuh", () => {
    expect(parseTaskCommand("[shell] ./backup.sh --full")).toEqual({ type: "shell", text: "./backup.sh --full" });
    expect(parseTaskCommand("[url] https://x.test/cron")).toEqual({ type: "url", text: "https://x.test/cron" });
    expect(parseTaskCommand("/usr/local/bin/mytool --a")).toEqual({ type: "cmd", text: "/usr/local/bin/mytool --a" });
  });
  it("tidak salah menganggap nama mirip: phpunit, nodemon, pythonista", () => {
    for (const c of ["/x/phpunit --filter a", "/x/nodemon app.js", "/x/pythonista run"]) expect(parseTaskCommand(c).type).toBe("cmd");
  });
  it("kosong aman", () => {
    expect(parseTaskCommand("")).toEqual({ type: "cmd", text: "" });
  });
});
