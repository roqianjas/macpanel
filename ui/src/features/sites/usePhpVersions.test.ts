import { describe, expect, it } from "vitest";
import { phpAtLeast, sortVersions } from "./usePhpVersions";

describe("versi PHP", () => {
  it("terurut menurut angka dan tanpa duplikat (8.10 setelah 8.5)", () => {
    expect(sortVersions(["8.5", "8.10", "8.2", "8.6", "8.5"])).toEqual(["8.2", "8.5", "8.6", "8.10"]);
  });
  it("perbandingan numerik", () => {
    expect(phpAtLeast("8.10", "8.3")).toBe(true);
    expect(phpAtLeast("8.2", "8.3")).toBe(false);
    expect(phpAtLeast("8.3", "8.3")).toBe(true);
    expect(phpAtLeast("9.0", "8.9")).toBe(true);
  });
});
