import { useEffect, useState } from "react";
import { Boxes, Check, Copy, Download, EyeOff, Globe, Laptop, Plug, Trash2, Unplug } from "lucide-react";
import { errText, fmtTime, get, post } from "../../api";
import { useT } from "../../i18n";
import { Alert, Card, Chip, ConfirmDialog, Field, State, usePoll } from "../../ui";
import AppProxyList from "./AppProxyList";
import { ageSeconds, appBlockReason, ipVerdict, IP_VERDICT_TONE, appMode, canSysproxy, recentOutage, foreignServices, phase, PHASE_TONE, type AppProxy, type IpCheck, type WarpStatus } from "./model";

type Note = { tone: "ok" | "bad"; text: string } | null;

// Ikon: Globe = WARP (jaringan luar), Download = pasang, Trash2 = hapus, Plug/Unplug = sambung/putus, Laptop = proxy sistem macOS, EyeOff = IP yang disembunyikan, Copy/Check = salin alamat.

function Switch({ on, disabled, label, onChange }: { on: boolean; disabled?: boolean; label: string; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`switch ${on ? "on" : ""}`} onClick={onChange}>
      <span className="switch-knob" />
    </button>
  );
}

export default function WarpSection() {
  const t = useT();
  const q = usePoll(() => get<WarpStatus>("/api/warp"), 20000);
  const w = q.data;
  const apps = usePoll(() => get<{ apps: AppProxy[]; docker?: boolean }>("/api/warp/apps"), 60000);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState("");
  const [mode, setMode] = useState("proxy");
  const [ip, setIp] = useState<IpCheck | null>(null);
  const [copied, setCopied] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [pw, setPw] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const [confirmApp, setConfirmApp] = useState<AppProxy | null>(null);

  useEffect(() => {
    if (w) setMode(w.safe_modes.includes(w.mode) ? w.mode : "proxy");
  }, [w?.mode]);

  useEffect(() => {
    if (!ip) return undefined;
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 5000);
    return () => {
      window.clearInterval(id);
    };
  }, [ip]);

  const act = async (key: string, run: () => Promise<unknown>, okText: string) => {
    setBusy(key);
    setNote(null);
    try {
      await run();
      await q.reload();
      setNote({ tone: "ok", text: okText });
    } catch (e) {
      setNote({ tone: "bad", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const copy = async (v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(v);
    } catch {
      setNote({ tone: "bad", text: t("system.clipFail") });
    }
  };

  const toggleApp = (a: AppProxy, mode: string) =>
    act(`app-${a.id}`, async () => { await post("/api/warp/apps", { id: a.id, enabled: mode !== "warp" }); await apps.reload(); }, mode === "warp" ? t("warp.apps.turnedOff", { name: a.name }) : t("warp.apps.turnedOn", { name: a.name }));

  /** Password dibuang dari state segera setelah dikirim; tidak disimpan di sisi browser. */
  const sudoCall = async (key: "install" | "uninstall", okText: string) => {
    const secret = pw;
    setPw("");
    await act(key, () => post(`/api/warp/${key}`, { password: secret }), okText);
  };

  const checkIp = async () => {
    setBusy("ip");
    setNote(null);
    try {
      setIp(await post<IpCheck>("/api/warp/ip", {}));
      setNow(Date.now());
    } catch (e) {
      setNote({ tone: "bad", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const ph = w ? phase(w) : null;
  const connected = w?.state === "connected";
  const foreign = w ? foreignServices(w) : [];
  const back = w ? recentOutage(w.sysproxy, Date.now() / 1000) : null;

  return (
    <div className="stack">
      {note && <Alert tone={note.tone}>{note.text}</Alert>}

      <Card title={<span className="with-icon"><Globe size={18} aria-hidden="true" /> {t("warp.title")}</span>}>
        <State loading={q.loading && !w} error={q.error} onRetry={q.reload} skeleton="cards">
          {w && ph && (
            <div className="stack">
              <p className="small muted">{t("warp.intro")}</p>
              <ul className="list">
                <li className="list-row">
                  <span>{t("apps.col.status")}</span>
                  <Chip tone={PHASE_TONE[ph]} busy={ph === "connecting"}>{t(`warp.phase.${ph}`)}</Chip>
                </li>
                <li className="list-row">
                  <span>{t("warp.mode")}</span>
                  <span className="mono">{w.mode_raw || w.mode}</span>
                </li>
                <li className="list-row">
                  <span>{t("warp.proxyAddr")}</span>
                  <span className="row">
                    <code className="mono">{w.proxy_url}</code>
                    <button type="button" className="btn btn-sm" onClick={() => void copy(w.proxy_url)}>
                      {copied === w.proxy_url ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                      {copied === w.proxy_url ? t("fw.copied") : t("fw.copy")}
                    </button>
                  </span>
                </li>
              </ul>

              {ph === "unsafe" && <Alert tone="bad">{t("warp.unsafe", { mode: w.mode_raw || w.mode })}</Alert>}
              {ph === "dns" && <Alert tone="warn">{t("warp.dnsOnly")}</Alert>}
              {ph === "notinstalled" && (
                <form
                  className="stack"
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (pw && !busy) void sudoCall("install", t("warp.installed"));
                  }}
                >
                  <Alert tone="warn">{t("warp.notInstalled")}</Alert>
                  <p className="small muted">{t("warp.install.how")}</p>
                  <Field label={t("fw.install.pw")} hint={t("fw.install.pwHint")}>
                    {(id, d) => <input id={id} aria-describedby={d} type="password" autoComplete="new-password" placeholder={t("fw.install.pwPh")} value={pw} disabled={!!busy} onChange={(e) => setPw(e.target.value)} />}
                  </Field>
                  <div className="row">
                    <button className="btn btn-primary" disabled={!!busy || !pw}>
                      <Download size={18} aria-hidden="true" />
                      {busy === "install" ? t("warp.installing") : t("warp.install.go")}
                    </button>
                  </div>
                  <p className="small muted">{t("warp.install.manual")}</p>
                </form>
              )}
              {ph === "unregistered" && <Alert tone="warn">{t("warp.unregistered")}</Alert>}

              {ph !== "notinstalled" && ph !== "unregistered" && (
                <>
                  <div className="row">
                    {connected ? (
                      <button type="button" className="btn" disabled={!!busy} onClick={() => void act("disconnect", () => post("/api/warp/disconnect", {}), t("warp.disconnected"))}>
                        <Unplug size={18} aria-hidden="true" />
                        {t("warp.disconnect")}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary" disabled={!!busy || ph === "unsafe"} onClick={() => void act("connect", () => post("/api/warp/connect", {}), t("warp.connected"))}>
                        <Plug size={18} aria-hidden="true" />
                        {t("warp.connect")}
                      </button>
                    )}
                  </div>
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (mode !== w.mode) void act("mode", () => post("/api/warp/mode", { mode }), t("warp.modeSet", { mode }));
                    }}
                  >
                    <Field label={t("warp.modeLabel")} hint={t(`warp.modeHint.${mode}`)}>
                      {(id, d) => (
                        <select id={id} aria-describedby={d} value={mode} disabled={!!busy} onChange={(e) => setMode(e.target.value)}>
                          {w.safe_modes.map((m) => (
                            <option key={m} value={m}>{t(`warp.modeName.${m}`)}</option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <p className="small muted">{t("warp.fullTunnelRefused")}</p>
                    <div className="row">
                      <button className="btn" disabled={!!busy || mode === w.mode}>{t("warp.applyMode")}</button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}
        </State>
      </Card>

      {w && ph !== "notinstalled" && (
        <div className="row">
          <button type="button" className="btn btn-danger-ghost" disabled={!!busy} onClick={() => setDelOpen(true)}>
            <Trash2 size={18} aria-hidden="true" />
            {t("warp.uninstall")}
          </button>
        </div>
      )}

      {confirmApp && (
        <ConfirmDialog
          title={t("warp.apps.confirm.title", { name: confirmApp.name })}
          body={<p>{t("warp.apps.confirm.body", { services: (confirmApp.services ?? []).join(", ") })}</p>}
          word={confirmApp.id}
          verb={t("warp.apps.confirm.go")}
          onClose={() => setConfirmApp(null)}
          onConfirm={async () => {
            const a = confirmApp;
            setConfirmApp(null);
            await toggleApp(a, "direct");
          }}
        />
      )}

      {delOpen && (
        <ConfirmDialog
          title={t("warp.uninstall.title")}
          body={
            <div className="stack">
              <p>{t("warp.uninstall.body")}</p>
              <Field label={t("fw.install.pw")} hint={t("fw.install.pwHint")}>
                {(id, d) => <input id={id} aria-describedby={d} type="password" autoComplete="new-password" placeholder={t("fw.install.pwPh")} value={pw} onChange={(e) => setPw(e.target.value)} />}
              </Field>
            </div>
          }
          word="warp"
          verb={t("warp.uninstall")}
          onClose={() => {
            setDelOpen(false);
            setPw("");
          }}
          onConfirm={async () => {
            setDelOpen(false);
            await sudoCall("uninstall", t("warp.uninstalled"));
          }}
        />
      )}

      {w && ph !== "notinstalled" && ph !== "unregistered" && (
        <Card title={<span className="with-icon"><Laptop size={18} aria-hidden="true" /> {t("warp.sys.title")}</span>}>
          <div className="stack">
            <p className="small muted">{t("warp.sys.intro")}</p>
            <ul className="list">
              <li className="list-row">
                <span>{t("warp.sys.toggle")}</span>
                <span className="row">
                  <Chip tone={w.sysproxy.enabled ? "ok" : "mute"}>{w.sysproxy.enabled ? t("warp.sys.on") : t("warp.sys.off")}</Chip>
                  <Switch
                    on={w.sysproxy.enabled}
                    label={t("warp.sys.toggle")}
                    disabled={!!busy || (!w.sysproxy.enabled && !canSysproxy(w))}
                    onChange={() => void act("sys", () => post("/api/warp/sysproxy", { enabled: !w.sysproxy.enabled }), w.sysproxy.enabled ? t("warp.sys.turnedOff") : t("warp.sys.turnedOn"))}
                  />
                </span>
              </li>
              {w.sysproxy.services.map((s) => (
                <li key={s.service} className="list-row">
                  <span className="small">{s.service}</span>
                  <span className="small muted mono">{s.enabled ? `${s.server}:${s.port}` : s.foreign ? t("warp.sys.foreign", { addr: `${s.server}:${s.port}` }) : t("warp.sys.noProxy")}</span>
                </li>
              ))}
            </ul>
            {!w.sysproxy.enabled && !canSysproxy(w) && <p className="small muted">{t("warp.sys.needsWarp")}</p>}
            {foreign.length > 0 && <Alert tone="warn">{t("warp.sys.foreignNote", { names: foreign.join(", ") })}</Alert>}
            {back && <Alert tone="warn">{t("warp.sys.backOn", { from: fmtTime(back.from), to: fmtTime(back.to) })}</Alert>}
            {!w.sysproxy.enabled && w.sysproxy.auto_off && <Alert tone="warn">{t("warp.sys.autoOff", { time: fmtTime(w.sysproxy.auto_off.at) })}</Alert>}
            <p className="small muted">{t("warp.sys.guard")}</p>
            <p className="small muted">{t("warp.sys.bypass")} <span className="mono">{w.sysproxy.bypass.join(", ")}</span></p>
            <p className="small muted">{t("warp.sys.safari")}</p>
            <Alert tone="warn">{t("warp.sys.limits")}</Alert>
          </div>
        </Card>
      )}

      {w && ph !== "notinstalled" && ph !== "unregistered" && (
        <Card title={<span className="with-icon"><Boxes size={18} aria-hidden="true" /> {t("warp.apps.title")}</span>}>
          <State loading={apps.loading && !apps.data} error={apps.error} onRetry={apps.reload} skeleton="cards">
            <div className="stack">
              <p className="small muted">{t("warp.apps.intro")}</p>
              <AppProxyList
                apps={apps.data?.apps ?? []}
                docker={apps.data?.docker}
                row={(a) => {
                  const mode = appMode(a);
                  const block = appBlockReason(a, w);
                  return (
                    <li key={a.id} className="list-row">
                      <span className="stack">
                        <strong>{a.name}</strong>
                        {a.external && <span className="small muted">{t("warp.apps.external")}</span>}
                        <span className="small muted">{mode === "unavailable" ? a.reason || t("warp.apps.unavailable") : mode === "other" ? (a.value ? t("warp.apps.other", { addr: a.value }) : t("warp.apps.otherOwn")) : mode === "warp" ? t("warp.apps.viaWarp") : t("warp.apps.direct")}</span>
                        {mode !== "unavailable" && a.reachable !== null && <span className="small muted">{a.reachable ? t("warp.apps.reachOk") : t("warp.apps.reachNo")}</span>}
                      </span>
                      <span className="row">
                        <Chip tone={mode === "warp" ? "ok" : mode === "other" ? "warn" : "mute"}>{mode === "warp" ? t("warp.apps.on") : mode === "other" ? t("warp.apps.otherChip") : mode === "unavailable" ? t("warp.apps.unavailable") : t("warp.apps.off")}</Chip>
                        <Switch
                          on={mode === "warp"}
                          label={t("warp.apps.toggle", { name: a.name })}
                          disabled={!!busy || (mode !== "warp" && block !== "")}
                          onChange={() => (a.kind === "compose" && mode !== "warp" ? setConfirmApp(a) : void toggleApp(a, mode))}
                        />
                      </span>
                      {mode !== "warp" && block !== "" && block !== "unavailable" && <span className="small muted">{t(`warp.apps.block.${block}`)}</span>}
                    </li>
                  );
                }}
              />
              <p className="small muted">{t("warp.apps.scope")}</p>
            </div>
          </State>
        </Card>
      )}

      {w && ph !== "notinstalled" && ph !== "unregistered" && (
        <Card title={<span className="with-icon"><EyeOff size={18} aria-hidden="true" /> {t("warp.ip.title")}</span>}>
          <div className="stack">
            <p className="small muted">{t("warp.ip.intro")}</p>
            <div className="row">
              <button type="button" className="btn" disabled={!!busy} onClick={() => void checkIp()}>{busy === "ip" ? t("warp.ip.checking") : t("warp.ip.check")}</button>
            </div>
            {ip && (
              <>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <caption className="sr">{t("warp.ip.title")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("warp.ip.route")}</th>
                        <th scope="col">{t("warp.ip.addr")}</th>
                        <th scope="col">{t("warp.ip.where")}</th>
                        <th scope="col">WARP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {([["direct", ip.direct], ["proxy", ip.proxy]] as const).map(([k, s]) => (
                        <tr key={k}>
                          <td>{t(`warp.ip.${k}`)}</td>
                          <td className="mono">{s.ip || (s.error ? t("warp.ip.failed") : "-")}</td>
                          <td className="mono">{s.colo || "-"}</td>
                          <td>{s.warp === "on" || s.warp === "plus" ? t("warp.ip.on") : s.warp === "off" ? t("warp.ip.offv") : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  <Chip tone={IP_VERDICT_TONE[ipVerdict(ip)]}>{t(`warp.ip.${ipVerdict(ip)}`)}</Chip>
                </p>
                {([["direct", ip.direct], ["proxy", ip.proxy]] as const)
                  .filter(([, s]) => !s.ip && s.error)
                  .map(([k, s]) => (
                    <p key={k} className="small">{t("warp.ip.why", { route: t(`warp.ip.${k}`), err: s.error })}</p>
                  ))}
                {ipVerdict(ip) === "unknown" && <p className="small muted">{t("warp.ip.unknownHint")}</p>}
                <p className="small muted">{t("warp.ip.age", { s: ageSeconds(ip.at, now) })} {t("warp.ip.limits")}</p>
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
