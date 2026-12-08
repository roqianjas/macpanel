export interface HeroSvc { installed: boolean; optional: boolean; state: string; label: string }

/** Ringkasan kesehatan layanan untuk judul Ringkasan. "all" hanya bila SEMUA layanan terpasang berjalan; layanan opsional yang sengaja mati menghasilkan "core" (judul dan hitungan tidak boleh saling bertentangan). */
export function heroOf(services: HeroSvc[]) {
  const installed = services.filter((s) => s.installed);
  const bad = installed.filter((s) => !s.optional && s.state !== "running");
  const offOptional = installed.filter((s) => s.optional && s.state !== "running");
  const running = installed.filter((s) => s.state === "running").length;
  const kind: "bad" | "core" | "all" = bad.length ? "bad" : offOptional.length ? "core" : "all";
  return { kind, bad, offOptional, running, total: installed.length };
}
