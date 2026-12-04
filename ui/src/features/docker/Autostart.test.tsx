// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Autostart } from "./Autostart";

afterEach(cleanup);

const box = () => screen.getByRole("checkbox") as HTMLInputElement;

describe("sakelar nyala otomatis Docker", () => {
  it("menampilkan status teks dan tidak hanya warna", () => {
    const { rerender } = render(<Autostart on={false} busy={false} onChange={() => {}} />);
    expect(box().checked).toBe(false);
    expect(screen.getByText(/^(Nonaktif|Off)$/)).toBeTruthy();
    rerender(<Autostart on={true} busy={false} onChange={() => {}} />);
    expect(box().checked).toBe(true);
  });
  it("mengirim nilai baru saat diklik", () => {
    const fn = vi.fn();
    render(<Autostart on={false} busy={false} onChange={fn} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(fn).toHaveBeenCalledWith(true);
  });
  it("terkunci saat status belum terbaca atau sedang bekerja", () => {
    const { rerender } = render(<Autostart on={null} busy={false} onChange={() => {}} />);
    expect(box().disabled).toBe(true);
    rerender(<Autostart on={true} busy={true} onChange={() => {}} />);
    expect(box().disabled).toBe(true);
  });
  it("punya label yang terhubung ke kotak centang", () => {
    render(<Autostart on={false} busy={false} onChange={() => {}} />);
    expect(screen.getByLabelText(/otomatis|automatically/i)).toBeTruthy();
  });
});
