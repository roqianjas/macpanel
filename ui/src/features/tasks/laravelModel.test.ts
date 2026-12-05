import { describe, expect, it } from "vitest";
import { createRequest, needsAttention, sortProjects, type LaravelProject } from "./laravelModel";

const mk = (o: Partial<LaravelProject> = {}): LaravelProject => ({
  site: "demo",
  root: "/opt/keys/www/demo",
  php: "8.3",
  laravel: "^11.0",
  schedule: { count: 0, task: "", state: "unused", name: "demo-scheduler", cmd: "php artisan schedule:run", every: "1m" },
  queue: { connection: "sync", users: 0, horizon: false, workers: [], state: "sync", name: "demo-queue", cmd: "php artisan queue:work --tries=3" },
  ...o,
});

describe("saran Laravel", () => {
  it("needsAttention hanya untuk saran yang belum dilaksanakan", () => {
    expect(needsAttention(mk())).toBe(false);
    expect(needsAttention(mk({ schedule: { ...mk().schedule, state: "recommended" } }))).toBe(true);
    expect(needsAttention(mk({ queue: { ...mk().queue, state: "recommended" } }))).toBe(true);
    expect(needsAttention(mk({ queue: { ...mk().queue, state: "check" } }))).toBe(true);
    expect(needsAttention(mk({ schedule: { ...mk().schedule, state: "present" }, queue: { ...mk().queue, state: "present" } }))).toBe(false);
  });
  it("urutan: yang punya saran dulu, lalu nama, tanpa mengubah masukan", () => {
    const a = mk({ site: "a" });
    const b = mk({ site: "b", schedule: { ...mk().schedule, state: "recommended" } });
    const c = mk({ site: "c" });
    const input = [c, a, b];
    expect(sortProjects(input).map((p) => p.site)).toEqual(["b", "a", "c"]);
    expect(input.map((p) => p.site)).toEqual(["c", "a", "b"]);
  });
  it("permintaan scheduler: job php tiap 1m di folder proyek", () => {
    const r = createRequest("scheduler", mk())!;
    expect(r.kind).toBe("job");
    expect(r.body).toEqual({ name: "demo-scheduler", dir: "/opt/keys/www/demo", type: "php", cmd: "php artisan schedule:run", php: "8.3", every: "1m" });
  });
  it("permintaan worker: worker php satu proses", () => {
    const r = createRequest("worker", mk())!;
    expect(r.kind).toBe("worker");
    expect(r.body).toEqual({ name: "demo-queue", dir: "/opt/keys/www/demo", type: "php", cmd: "php artisan queue:work --tries=3", php: "8.3", procs: 1 });
    expect(r.body).not.toHaveProperty("every");
  });
  it("tanpa versi PHP terdeteksi: php tidak dikirim; nama kosong: tidak ada permintaan", () => {
    expect(createRequest("scheduler", mk({ php: "" }))!.body).not.toHaveProperty("php");
    expect(createRequest("worker", mk({ queue: { ...mk().queue, name: "" } }))).toBeNull();
    expect(createRequest("scheduler", mk({ schedule: { ...mk().schedule, name: "" } }))).toBeNull();
  });
});
