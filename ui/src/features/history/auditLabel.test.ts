import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../../i18n";
import { auditLabel } from "./auditLabel";

const goFiles = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? goFiles(join(dir, f)) : f.endsWith(".go") && !f.endsWith("_test.go") ? [join(dir, f)] : []));

describe("auditLabel", () => {
  it("kode yang dikenal menjadi kalimat, bukan kode mentah", () => {
    for (const c of ["login_ok", "login_pwd_ok", "login_trusted", "backup_run", "user_add", "update_apply", "clean_run"]) expect(auditLabel(c), c).not.toBe(c);
  });
  it("kode baru tanpa terjemahan tampil sebagai kata biasa dengan huruf awal besar", () => {
    expect(auditLabel("zzz_new_thing")).toBe("Zzz new thing");
    expect(auditLabel("")).toBe("");
  });
  it("setiap kode aksi audit yang ditulis server punya label di kedua bahasa", () => {
    const root = join(__dirname, "../../../../internal");
    const seen = new Set<string>();
    for (const f of goFiles(root)) {
      for (const m of readFileSync(f, "utf8").matchAll(/\.Audit\([^\n"]*"([a-z0-9]+(?:_[a-z0-9]+)+)"/g)) seen.add(m[1]);
    }
    expect(seen.size).toBeGreaterThan(5);
    for (const lang of ["en", "id"] as const) {
      const msgs = LOCALES[lang].messages;
      for (const c of seen) expect(msgs, `${lang}: kode audit tanpa label: ${c}`).toHaveProperty(`audit.act.${c}`);
    }
  });
});
