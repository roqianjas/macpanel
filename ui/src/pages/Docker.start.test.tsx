// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const posts: string[] = [];
let postFail: Error | null = null;
let release: (() => void) | null = null;
vi.mock("../api", () => ({
  get: async (u: string) => {
    if (u === "/api/docker") return { status: { installed: true, running: false, version: "", containers: 0, running_containers: 0, images: 0 }, containers: [], images: [], projects: [] };
    if (u === "/api/services") return { services: [{ id: "docker", autostart: false }] };
    return {};
  },
  post: (u: string) => {
    posts.push(u);
    if (postFail) return Promise.reject(postFail);
    return new Promise((r) => { release = () => r({}); });
  },
  errText: (e: unknown) => (e instanceof Error ? e.message : String(e)),
  fmtTime: String,
}));
vi.mock("../jobs", () => ({ trackJob: () => {} }));
vi.mock("../features/docker/AppCatalog", () => ({ AppCatalog: () => null }));

import Docker from "./Docker";

const btn = (re: RegExp) => screen.getAllByRole("button").find((b) => re.test(b.textContent ?? "")) as HTMLButtonElement;

describe("halaman Docker saat Docker mati", () => {
  beforeEach(() => { posts.length = 0; postFail = null; release = null; });
  afterEach(cleanup);

  it("bisa dinyalakan langsung dari halaman ini; tombol terkunci selama berjalan", async () => {
    render(<Docker />);
    await waitFor(() => expect(btn(/Start Docker|Nyalakan Docker/)).toBeTruthy());
    fireEvent.click(btn(/Start Docker|Nyalakan Docker/));
    await waitFor(() => expect(posts).toEqual(["/api/services/docker/start"]));
    await waitFor(() => expect(btn(/Starting|Menyalakan/).disabled).toBe(true));
    expect(btn(/Open the Apps page|Buka halaman Aplikasi/).disabled).toBe(true);
    await act(async () => release!());
  });

  it("gagal menyalakan: pesan galat tampil dan tombol aktif lagi", async () => {
    postFail = new Error("colima gagal start");
    render(<Docker />);
    await waitFor(() => expect(btn(/Start Docker|Nyalakan Docker/)).toBeTruthy());
    fireEvent.click(btn(/Start Docker|Nyalakan Docker/));
    await waitFor(() => expect(document.body.textContent).toContain("colima gagal start"));
    expect(btn(/Start Docker|Nyalakan Docker/).disabled).toBe(false);
  });
});
