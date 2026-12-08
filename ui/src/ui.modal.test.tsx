// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { Modal } from "./ui";

afterEach(cleanup);

function Host({ rerenderTick = false }: { rerenderTick?: boolean }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  return (
    <div>
      <button id="opener" onClick={() => setOpen(true)}>buka</button>
      {rerenderTick && <button id="tick" onClick={() => setN(n + 1)}>tick {n}</button>}
      {open && (
        <Modal title="T" onClose={() => setOpen(false)}>
          <input id="first" placeholder="a" />
          <input id="second" placeholder="b" />
        </Modal>
      )}
    </div>
  );
}

describe("Modal", () => {
  it("render ulang induk (onClose baru) tidak mencuri fokus dari kolom yang sedang diisi", () => {
    const { container } = render(<Host rerenderTick />);
    (container.querySelector("#opener") as HTMLElement).focus();
    fireEvent.click(container.querySelector("#opener")!);
    const second = document.getElementById("second") as HTMLInputElement;
    second.focus();
    expect(document.activeElement).toBe(second);
    fireEvent.click(container.querySelector("#tick")!); // induk render ulang -> onClose baru
    expect(document.activeElement).toBe(second);
  });

  it("menutup lewat Esc mengembalikan fokus ke tombol pembuka", () => {
    const { container } = render(<Host />);
    const opener = container.querySelector("#opener") as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    expect(document.querySelector("[role=dialog]")).toBeTruthy();
    fireEvent.keyDown(document.querySelector("[role=dialog]")!, { key: "Escape" });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("pembuka yang sudah tidak ada di DOM tidak membuat galat", () => {
    const { container, unmount } = render(<Host />);
    const opener = container.querySelector("#opener") as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    expect(() => unmount()).not.toThrow();
  });
});
