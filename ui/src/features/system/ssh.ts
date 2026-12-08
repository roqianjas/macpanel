import { t } from "../../i18n";

export type SshKind = "password" | "root" | "kbd";
export type SshTone = "ok" | "warn" | "bad";

/** Nilai sshd mentah (no, yes, prohibit-password, ...) -> teks dan nada yang bisa dipahami; nilai tak dikenal tampil apa adanya dengan nada waspada. */
export function sshState(kind: SshKind, raw: string): { text: string; tone: SshTone } {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return { text: t("fmt.na"), tone: "warn" };
  if (v === "no") return { text: kind === "password" ? t("system.sec.pwOff") : t("system.sec.ssh.no"), tone: "ok" };
  if (v === "yes") return { text: t("system.sec.ssh.yes"), tone: kind === "password" || kind === "root" ? "bad" : "warn" };
  if (kind === "root" && (v === "prohibit-password" || v === "without-password")) return { text: t("system.sec.ssh.keyOnly"), tone: "ok" };
  if (kind === "root" && v === "forced-commands-only") return { text: t("system.sec.ssh.forced"), tone: "ok" };
  return { text: raw, tone: "warn" };
}
