// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";

let payload: { docs: { name: string; title: string; content: string }[]; lang?: string };
vi.mock("../api", async (orig) => ({ ...(await orig<typeof import("../api")>()), get: vi.fn(async () => payload) }));

import Docs from "./Docs";

const D = (name: string, title: string, content: string) => ({ name, title, content });

describe("Docs", () => {
  beforeEach(() => {
    payload = {
      lang: "id",
      docs: [
        D("01-pengenalan", "Pengenalan", "# Pengenalan\nIsi awal.\n## Cara mengakses\nBuka panel.\n```\nlab status\n```\n## Peta menu\nDaftar.\n"),
        D("02-website", "Website", "# Website\nTambah situs docker.\n## Tambah\nx\n### Detail\ny\n"),
        D("03-database", "Database", "# Database\nIsi database.\n"),
      ],
    };
  });
  afterEach(cleanup);

  const wait = () => waitFor(() => expect(document.querySelector(".docs-index")).toBeTruthy());

  it("daftar bab punya ikon di setiap baris dan menandai bab aktif", async () => {
    render(<Docs sub="02-website" />);
    await wait();
    const links = [...document.querySelectorAll(".docs-index a")];
    expect(links).toHaveLength(3);
    expect(links.every((a) => a.querySelector("svg"))).toBe(true);
    expect(links.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual(["Website"]);
  });

  it("sub tidak dikenal jatuh ke bab pertama; judul h1 dibuang dari isi dan ditampilkan di kepala", async () => {
    render(<Docs sub="tidak-ada" />);
    await wait();
    expect(document.querySelector(".docs-title")?.textContent).toBe("Pengenalan");
    expect(document.querySelector(".docs-body h1")).toBeNull();
  });

  it("daftar isi memuat judul level 2/3 dengan id yang ada di isi, dan blok kode punya tombol salin", async () => {
    render(<Docs sub="01-pengenalan" />);
    await wait();
    const btns = [...document.querySelectorAll(".docs-toc button")];
    expect(btns.map((b) => b.textContent)).toEqual(["Cara mengakses", "Peta menu"]);
    expect(document.getElementById("cara-mengakses")).toBeTruthy();
    expect(document.getElementById("peta-menu")?.textContent).toBe("Peta menu");
    expect(document.querySelectorAll(".docs-copy")).toHaveLength(1);
  });

  it("pager menunjuk bab sebelumnya dan berikutnya; bab pertama tanpa Sebelumnya", async () => {
    render(<Docs sub="02-website" />);
    await wait();
    expect([...document.querySelectorAll(".docs-pg")].map((a) => a.getAttribute("href"))).toEqual(["#/dokumen/01-pengenalan", "#/dokumen/03-database"]);
    cleanup();
    render(<Docs sub="01-pengenalan" />);
    await wait();
    expect([...document.querySelectorAll(".docs-pg")].map((a) => a.getAttribute("href"))).toEqual(["#/dokumen/02-website"]);
  });

  it("pencarian menyaring, menampilkan jumlah dan cuplikan bertanda, dan tanpa hasil memberi pesan", async () => {
    render(<Docs sub="01-pengenalan" />);
    await wait();
    const input = document.querySelector(".docs-search input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "docker" } });
    expect(document.querySelectorAll(".docs-index a")).toHaveLength(1);
    expect(document.querySelector(".docs-snip mark")?.textContent).toBe("docker");
    expect(document.querySelector(".docs-count")?.textContent).toBe("1");
    fireEvent.change(input, { target: { value: "zzzz" } });
    expect(document.querySelectorAll(".docs-index a")).toHaveLength(0);
    expect(document.querySelector(".docs-none")).toBeTruthy();
  });

  it("memberi tahu bila bahasa yang disajikan berbeda dari bahasa antarmuka", async () => {
    payload.lang = "xx";
    render(<Docs sub="01-pengenalan" />);
    await wait();
    expect(document.querySelector(".docs-note")).toBeTruthy();
    cleanup();
    payload.lang = "id";
    render(<Docs sub="01-pengenalan" />);
    await wait();
    expect(document.querySelector(".docs-note")).toBeNull();
  });
});
