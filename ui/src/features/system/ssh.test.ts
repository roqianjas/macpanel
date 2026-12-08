import { describe, expect, it } from "vitest";
import { sshState } from "./ssh";

describe("sshState", () => {
  it("nilai mentah sshd tidak pernah tampil apa adanya untuk nilai yang dikenal", () => {
    for (const [kind, v] of [["root", "no"], ["kbd", "no"], ["root", "yes"], ["kbd", "yes"], ["root", "prohibit-password"], ["root", "without-password"], ["root", "forced-commands-only"], ["password", "no"], ["password", "yes"]] as const) {
      expect(sshState(kind, v).text, `${kind}=${v}`).not.toBe(v);
    }
  });
  it("nada: aman = ok, login root atau sandi aktif = bad, kbd aktif = warn", () => {
    expect(sshState("root", "no").tone).toBe("ok");
    expect(sshState("root", "prohibit-password").tone).toBe("ok");
    expect(sshState("root", "yes").tone).toBe("bad");
    expect(sshState("password", "yes").tone).toBe("bad");
    expect(sshState("password", "no").tone).toBe("ok");
    expect(sshState("kbd", "no").tone).toBe("ok");
    expect(sshState("kbd", "yes").tone).toBe("warn");
  });
  it("kosong dan tak dikenal: tidak bohong bahwa aman", () => {
    expect(sshState("root", "").tone).toBe("warn");
    expect(sshState("root", "").text).not.toBe("");
    expect(sshState("kbd", "banana")).toEqual({ text: "banana", tone: "warn" });
  });
});
