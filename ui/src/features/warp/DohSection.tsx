import { useState } from "react";
import { FlaskConical, ShieldCheck, ShieldOff } from "lucide-react";
import { errText, get, post } from "../../api";
import { useT } from "../../i18n";
import { Alert, Card, Chip, Field, State, usePoll } from "../../ui";
import { defaultProvider, dohPhase, servicesLabel, testVerdict, type DohStatus, type DohTest } from "./dohModel";

type Note = { tone: "ok" | "bad"; text: string } | null;

// Ikon: ShieldCheck = DNS terenkripsi menyala, ShieldOff = mematikan, FlaskConical = uji pencegatan.

const PHASE_TONE = { off: "mute", on: "ok", broken: "bad" } as const;

export default function DohSection() {
  const t = useT();
  const q = usePoll(() => get<DohStatus>("/api/doh"), 15000);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState("");
  const [pw, setPw] = useState("");
  const [prov, setProv] = useState("");
  const [test, setTest] = useState<DohTest | null>(null);
  const d = q.data;

  const run = async (key: string, call: () => Promise<unknown>, okText: string) => {
    setBusy(key);
    setNote(null);
    try {
      await call();
      await q.reload();
      setNote({ tone: "ok", text: okText });
    } catch (e) {
      setNote({ tone: "bad", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  /** Password dibuang dari state segera setelah dikirim; tidak disimpan di sisi browser. */
  const turnOn = () => {
    const secret = pw;
    setPw("");
    return run("on", () => post("/api/doh/on", { password: secret, provider: prov || (d ? defaultProvider(d) : "cloudflare") }), t("doh.enabled"));
  };

  const runTest = async () => {
    setBusy("test");
    setNote(null);
    try {
      setTest(await post<DohTest>("/api/doh/test", {}));
    } catch (e) {
      setNote({ tone: "bad", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const phase = d ? dohPhase(d) : "off";
  const verdict = test ? testVerdict(test) : null;

  return (
    <Card title={<span className="with-icon"><ShieldCheck size={18} aria-hidden="true" /> {t("doh.title")}</span>}>
      <State loading={q.loading && !d} error={q.error} onRetry={q.reload} skeleton="cards">
        {d && (
          <div className="stack">
            <p className="small muted">{t("doh.intro")}</p>
            {note && <Alert tone={note.tone}>{note.text}</Alert>}
            <div className="row">
              <Chip tone={PHASE_TONE[phase]}>{t(`doh.phase.${phase}`)}</Chip>
              {d.enabled && <span className="small muted">{t("doh.provider", { name: d.provider })}</span>}
            </div>
            {phase === "broken" && <Alert tone="warn">{t("doh.broken")}</Alert>}

            <ul className="list">
              {d.services.map((s) => (
                <li key={s.name} className="list-row">
                  <span className="stack">
                    <strong>{s.name}</strong>
                    <span className="small muted">{s.dns.length ? s.dns.join(", ") : t("doh.dns.auto")}</span>
                  </span>
                  <Chip tone={servicesLabel(s) === "ours" ? "ok" : "mute"}>{t(`doh.svc.${servicesLabel(s)}`)}</Chip>
                </li>
              ))}
            </ul>

            {!d.enabled && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pw && !busy) void turnOn();
                }}
              >
                <Field label={t("doh.provider.label")} hint={t("doh.provider.hint")}>
                  {(id, h) => (
                    <select id={id} aria-describedby={h} value={prov || defaultProvider(d)} disabled={!!busy} onChange={(e) => setProv(e.target.value)}>
                      {d.providers.map((p) => (
                        <option key={p} value={p}>{t(`doh.prov.${p}`)}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t("fw.install.pw")} hint={t("doh.pwHint")}>
                  {(id, h) => <input id={id} aria-describedby={h} type="password" autoComplete="new-password" placeholder={t("fw.install.pwPh")} value={pw} disabled={!!busy} onChange={(e) => setPw(e.target.value)} />}
                </Field>
                <div className="row">
                  <button className="btn btn-primary" disabled={!!busy || !pw}>
                    <ShieldCheck size={18} aria-hidden="true" />
                    {busy === "on" ? t("doh.enabling") : t("doh.enable")}
                  </button>
                </div>
              </form>
            )}

            <div className="row">
              <button className="btn" disabled={!!busy} onClick={() => void runTest()}>
                <FlaskConical size={18} aria-hidden="true" />
                {busy === "test" ? t("doh.testing") : t("doh.test")}
              </button>
              {d.enabled && (
                <button className="btn" disabled={!!busy} onClick={() => void run("off", () => post("/api/doh/off", {}), t("doh.disabled"))}>
                  <ShieldOff size={18} aria-hidden="true" />
                  {busy === "off" ? t("doh.disabling") : t("doh.disable")}
                </button>
              )}
            </div>

            {test && verdict && (
              <div className="stack">
                <Alert tone={verdict === "intercepted" ? "warn" : verdict === "clean" ? "ok" : "bad"}>{t(`doh.verdict.${verdict}`)}</Alert>
                <ul className="list">
                  <li className="list-row"><span>{t("doh.seen.plain")}</span><strong>{test.plain || t("doh.seen.none")}</strong></li>
                  <li className="list-row"><span>{t("doh.seen.doh")}</span><strong>{test.doh || t("doh.seen.none")}</strong></li>
                  {d.enabled && <li className="list-row"><span>{t("doh.seen.system")}</span><strong>{test.system || t("doh.seen.none")}</strong></li>}
                </ul>
              </div>
            )}
            <p className="small muted">{t("doh.limits")}</p>
          </div>
        )}
      </State>
    </Card>
  );
}
