import { useState } from "react";
import { Download, ExternalLink, ShieldAlert, Trash2 } from "lucide-react";
import { errText, get, post } from "../../api";
import { trackJob } from "../../jobs";
import { Alert, Card, Chip, Field, Modal, State, useLoad, usePoll } from "../../ui";
import { useT } from "../../i18n";
import { defaultRef, installable, removable, removeReady, siteUrl, stateTone, type AppInfo, type AppVersions } from "./appModel";

/** Katalog aplikasi Docker: pasang (pilih versi) dan hapus (data disimpan, atau hapus semuanya). Keduanya berjalan sebagai job. */
export function AppCatalog({ dockerRunning }: { dockerRunning: boolean }) {
  const t = useT();
  const list = usePoll(() => get<{ apps: AppInfo[] }>("/api/docker/apps"), 8000);
  const [inst, setInst] = useState<AppInfo | null>(null);
  const [rm, setRm] = useState<AppInfo | null>(null);
  const apps = list.data?.apps ?? [];

  return (
    <State loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {apps.length === 0 && <p className="muted">{t("dev.docker.app.none")}</p>}
      {apps.map((a) => {
        const url = siteUrl(a.site);
        return (
          <Card key={a.id} title={a.name} action={<Chip tone={stateTone(a.state)}>{t(`dev.docker.app.state.${a.state}`)}</Chip>}>
            <p className="muted">{a.desc}</p>
            <div className="row" style={{ marginBottom: 16 }}>
              {a.ref && <Chip tone="info">{t("dev.docker.app.version", { ref: a.ref })}</Chip>}
              {a.state === "running" || a.state === "stopped" ? <Chip tone="mute">{t("dev.docker.activeCtr", { up: a.running, total: a.containers })}</Chip> : null}
              {a.state === "removed" && <Chip tone="mute">{t("dev.docker.app.dataKept")}</Chip>}
            </div>
            {a.state === "removed" && <p className="small muted">{t("dev.docker.app.reinstallHint")}</p>}
            {(a.state === "running" || a.state === "stopped") && a.state === "running" && <p className="small muted">{t("dev.docker.app.llmHint")}</p>}
            <div className="row">
              {installable(a, dockerRunning) && (
                <button className="btn btn-primary" onClick={() => setInst(a)}>
                  <Download size={18} aria-hidden="true" /> {a.state === "removed" ? t("dev.docker.app.reinstall") : t("dev.docker.app.install")}
                  <span className="sr"> {a.name}</span>
                </button>
              )}
              {url && (a.state === "running" || a.state === "stopped") && (
                <a className="btn" href={url} target="_blank" rel="noreferrer">
                  <ExternalLink size={18} aria-hidden="true" /> {t("dev.docker.app.open")}
                  <span className="sr"> {a.name}</span>
                </a>
              )}
              {removable(a, dockerRunning) && (
                <button className="btn btn-danger-ghost" onClick={() => setRm(a)}>
                  <Trash2 size={18} aria-hidden="true" /> {t("dev.docker.app.remove")}
                  <span className="sr"> {a.name}</span>
                </button>
              )}
            </div>
          </Card>
        );
      })}
      {inst && <InstallDialog app={inst} onClose={() => setInst(null)} onDone={list.reload} />}
      {rm && <RemoveDialog app={rm} onClose={() => setRm(null)} onDone={list.reload} />}
    </State>
  );
}

function InstallDialog({ app, onClose, onDone }: { app: AppInfo; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { data, error, loading, reload } = useLoad(() => get<AppVersions>(`/api/docker/apps/${app.id}/versions`), [app.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const refs = data?.refs ?? [];
  const pick = picked ?? defaultRef(refs);

  const go = async () => {
    if (!pick) return;
    setBusy(true);
    setErr("");
    try {
      const r = await post<{ job: number }>(`/api/docker/apps/${app.id}/install`, { ref: pick });
      trackJob(r.job, t("dev.docker.app.installJob", { name: app.name, ref: pick }), onDone);
      onClose();
    } catch (x) {
      setErr(errText(x));
      setBusy(false);
    }
  };

  return (
    <Modal title={t("dev.docker.app.installTitle", { name: app.name })} onClose={onClose} wide>
      <State loading={loading && !data} error={error} onRetry={reload}>
        <div className="stack">
          <Alert tone="warn">
            <ShieldAlert size={16} aria-hidden="true" /> {t("dev.docker.app.authorized")}
          </Alert>
          <div role="radiogroup" className="ver-list" tabIndex={0} aria-label={t("dev.docker.app.pickVersion")}>
            {refs.map((r) => {
              const id = `appver-${app.id}-${r.ref.replace(/[^A-Za-z0-9]/g, "_")}`;
              return (
                <label key={r.ref} htmlFor={id} className="list-row ver-row" style={{ cursor: "pointer" }}>
                  <span className="ver-pick">
                    <input id={id} type="radio" name={`appver-${app.id}`} checked={pick === r.ref} onChange={() => setPicked(r.ref)} />
                    <span className="mono">{r.ref}</span>
                  </span>
                  {r.kind === "branch" ? <Chip tone="warn">{t("dev.docker.app.refBranch")}</Chip> : r.ref === defaultRef(refs) ? <Chip tone="ok">{t("dev.docker.app.refLatest")}</Chip> : <Chip tone="mute">{t("dev.docker.app.refRelease")}</Chip>}
                </label>
              );
            })}
          </div>
          {refs.length === 0 && <p className="muted">{t("dev.docker.app.noVersions")}</p>}
          <p className="small muted">{t("dev.docker.app.installNote")}</p>
          {err && <p className="alert alert-bad pre" role="alert">{err}</p>}
          <div className="row-end">
            <button className="btn" onClick={onClose}>{t("common.cancel")}</button>
            <button className="btn btn-primary" disabled={!pick || busy} onClick={go}>
              <Download size={18} aria-hidden="true" /> {busy ? t("dev.docker.app.starting") : t("dev.docker.app.installGo", { ref: pick ?? "" })}
            </button>
          </div>
        </div>
      </State>
    </Modal>
  );
}

function RemoveDialog({ app, onClose, onDone }: { app: AppInfo; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [wipe, setWipe] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ready = removeReady(wipe, typed, app.id);

  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await post<{ job: number }>(`/api/docker/apps/${app.id}/remove`, wipe ? { delete_data: true, confirm: typed } : {});
      trackJob(r.job, t(wipe ? "dev.docker.app.removeDataJob" : "dev.docker.app.removeJob", { name: app.name }), onDone);
      onClose();
    } catch (x) {
      setErr(errText(x));
      setBusy(false);
    }
  };

  return (
    <Modal title={t("dev.docker.app.removeTitle", { name: app.name })} onClose={onClose}>
      <div className="stack">
        <p>{t("dev.docker.app.removeBody")}</p>
        <label className="check" htmlFor={`wipe-${app.id}`}>
          <input id={`wipe-${app.id}`} type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
          {t("dev.docker.app.wipe")}
        </label>
        {wipe && (
          <>
            <Alert tone="bad">{t("dev.docker.app.wipeWarn")}</Alert>
            <Field label={t("confirm.type", { word: app.id })}>
              {(id) => <input id={id} data-autofocus className="mono" placeholder={app.id} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />}
            </Field>
          </>
        )}
        {err && <p className="alert alert-bad pre" role="alert">{err}</p>}
        <div className="row-end">
          <button className="btn" onClick={onClose}>{t("common.cancel")}</button>
          <button className="btn btn-danger" disabled={!ready || busy} onClick={go}>
            <Trash2 size={18} aria-hidden="true" /> {wipe ? t("dev.docker.app.removeAll") : t("dev.docker.app.removeKeep")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
