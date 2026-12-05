export type SchedState = "present" | "recommended" | "unused";
export type QueueState = "present" | "recommended" | "sync" | "unused" | "check";

export interface LaravelProject {
  site: string;
  root: string;
  php: string;
  laravel: string;
  schedule: { count: number; task: string; state: SchedState; name: string; cmd: string; every: string };
  queue: { connection: string; users: number; horizon: boolean; workers: string[]; state: QueueState; name: string; cmd: string };
}

/** Perlu perhatian: ada saran yang belum dilaksanakan. Dipakai untuk mengurutkan dan memberi penanda. */
export const needsAttention = (p: LaravelProject): boolean => p.schedule.state === "recommended" || p.queue.state === "recommended" || p.queue.state === "check";

/** Proyek dengan saran di depan, lalu menurut nama; urutan stabil. */
export const sortProjects = (ps: readonly LaravelProject[]): LaravelProject[] =>
  [...ps].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) || a.site.localeCompare(b.site));

export type Make = "scheduler" | "worker";

/** Jenis (job/worker) dan badan permintaan POST /api/tasks/{kind}; null bila nama tidak sah (UI tidak menawarkan pembuatan). */
export function createRequest(make: Make, p: LaravelProject): { kind: "job" | "worker"; body: Record<string, unknown> } | null {
  const part = make === "scheduler" ? p.schedule : p.queue;
  if (!part.name) return null;
  const body: Record<string, unknown> = { name: part.name, dir: p.root, type: "php", cmd: part.cmd };
  if (p.php) body.php = p.php;
  if (make === "scheduler") {
    body.every = p.schedule.every;
    return { kind: "job", body };
  }
  body.procs = 1;
  return { kind: "worker", body };
}
