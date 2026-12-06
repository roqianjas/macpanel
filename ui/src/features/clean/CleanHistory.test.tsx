// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let reply: unknown = null;
vi.mock("../../api", () => ({
  get: async () => {
    if (reply instanceof Error) throw reply;
    return reply;
  },
  errText: (e: unknown) => String(e),
  fmtTime: (n: number) => `T${n}`,
}));

import { CleanHistory, HIST_PAGE } from "./CleanHistory";

const entry = (i: number, over: object = {}) => ({ at: 1000 + i, ids: [`go-build`, `bk:folder-${i}`], bytes: 1000 * (i + 1), items: [{ id: "go-build", bytes: 1000, error: "" }, { id: `bk:folder-${i}`, bytes: 0, error: "izin" }], skipped: [{ id: "x", reason: "r" }], ...over });
const names = () => [...document.querySelectorAll(".crow .clean-name")].map((e) => e.textContent);

describe("CleanHistory", () => {
  beforeEach(() => { reply = null; });
  afterEach(cleanup);

  it("kosong: pesan belum ada pembersihan", async () => {
    reply = { runs: 0, total_freed: 0, entries: [] };
    render(<CleanHistory />);
    await waitFor(() => expect(screen.getByText(/Belum ada pembersihan|No cleanup has been run/)).toBeTruthy());
    expect(document.querySelector(".crow")).toBeNull();
  });

  it("menampilkan total, jumlah, hitungan per baris, dan memotong nama panjang", async () => {
    reply = { runs: 2, total_freed: 5000, entries: [entry(1, { ids: ["a", "b", "c", "d", "e"] }), entry(0)] };
    render(<CleanHistory />);
    await waitFor(() => expect(names().length).toBe(2));
    expect(names()[0]).toMatch(/^a, b, c .*2/);
    expect(document.body.textContent).toMatch(/1 cleaned|1 dibersihkan/);
    expect(document.body.textContent).toMatch(/1 failed|1 gagal/);
    expect(document.body.textContent).toContain("T1001");
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("berhalaman: HIST_PAGE baris per halaman", async () => {
    reply = { runs: 12, total_freed: 1, entries: Array.from({ length: 12 }, (_, i) => entry(i)) };
    render(<CleanHistory />);
    await waitFor(() => expect(names().length).toBe(HIST_PAGE));
    expect(HIST_PAGE).toBe(5);
    fireEvent.click(screen.getByRole("button", { name: /Next|Berikut/ }));
    await waitFor(() => expect(names()[0]).toContain("folder-5"));
  });

  it("bentuk jawaban salah atau galat jaringan: pesan tak terbaca, tanpa undefined", async () => {
    for (const bad of ["bukan objek", { runs: 1 }, new Error("putus")]) {
      reply = bad;
      const { unmount } = render(<CleanHistory />);
      await waitFor(() => expect(screen.getByText(/tidak terbaca|could not be read/)).toBeTruthy());
      expect(document.body.textContent).not.toContain("undefined");
      unmount();
    }
  });
});
