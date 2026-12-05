import { useId, useState } from "react";
import { Activity, Code, Cpu, Database, Download, ExternalLink, Film, HardDrive, ListChecks, Network, Package, Search, ShieldAlert, Trash2, type LucideIcon } from "lucide-react";
import { errText, get, post } from "../../api";
import { trackJob } from "../../jobs";
import { Alert, Card, Chip, Field, Modal, State, useLoad, usePoll } from "../../ui";
import { useT } from "../../i18n";
import { CatalogSources } from "./CatalogSources";
import { canConfirmInstall, categoryCounts, defaultRef, filterApps, installable, isInstalled, needsReview, ramLabel, removable, removeReady, runningRam, openUrl, stateTone, type AppInfo, type AppInspect, type AppVersions, type Category, type CatalogView } from "./appModel";

// Ikon per kategori: Activity = pemantauan, Database = database, Code = developer, ListChecks = produktivitas, Network = jaringan,
// HardDrive = penyimpanan, Film = media, Package = lainnya.
const CAT_ICON: Record<Category, LucideIcon> = { monitoring: Activity, database: Database, developer: Code, productivity: ListChecks, network: Network, storage: HardDrive, media: Film, other: Package };

/** Katalog aplikasi Docker bergaya toko: cari, filter kategori, pasang (pilih versi, tinjau bila dari sumber luar), hapus. */
export function AppCatalog({ dockerRunning }: { dockerRunning: boolean }) {
  const t = useT();
  const list = usePoll(() => get<{ apps: AppInfo[] }>("/api/docker/apps"), 8000);
  const [inst, setInst] = useState<AppInfo | null>(null);
  const [rm, setRm] = useState<AppInfo | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "all">("all");
  const [view, setView] = useState<CatalogView>("all");
  const searchId = useId();
  const apps = list.data?.apps ?? [];
  const shown = filterApps(apps, q, cat, view);
  const cats = categoryCounts(apps);
  const installed = apps.filter(isInstalled).length;
  const ram = runningRam(apps);

  return (
    <State loading={list.loading && !list.data} error={list.error} onRetry={list.reload} skeleton="cards">
      <div className="stack">
        {apps.length === 0 && <p className="muted">{t("dev.docker.app.none")}</p>}
        {apps.length > 0 && (
          <>
            <div className="list-tools">
              <div className="field list-search">
                <label htmlFor={searchId}>{t("dev.docker.app.search")}</label>
                <div className="search-wrap">
                  <Search size={18} className="icon" aria-hidden="true" />
                  <input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} autoComplete="off" placeholder={t("dev.docker.app.searchPh")} />
                </div>
              </div>
              <p className="small muted" role="status" aria-live="polite">
                {t("dev.docker.app.summary", { shown: shown.length, total: apps.length, installed })}
                {ram > 0 && ` · ${t("dev.docker.app.ramRunning", { ram: ramLabel(ram) })}`}
              </p>
            </div>
            <div className="row" role="group" aria-label={t("dev.docker.app.filter")}>
              <button type="button" className={`btn btn-sm${view === "all" && cat === "all" ? " btn-primary" : ""}`} aria-pressed={view === "all" && cat === "all"} onClick={() => { setView("all"); setCat("all"); }}>
                {t("dev.docker.app.fAll")}
              </button>
              <button type="button" className={`btn btn-sm${view === "installed" ? " btn-primary" : ""}`} aria-pressed={view === "installed"} onClick={() => setView(view === "installed" ? "all" : "installed")}>
                {t("dev.docker.app.fInstalled", { n: installed })}
              </button>
              {cats.map((c) => {
                const Icon = CAT_ICON[c.id];
                return (
                  <button key={c.id} type="button" className={`btn btn-sm${cat === c.id ? " btn-primary" : ""}`} aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? "all" : c.id)}>
                    <Icon size={16} aria-hidden="true" /> {t(`dev.docker.app.cat.${c.id}`)} ({c.count})
                  </button>
                );
              })}
            </div>
            {shown.length === 0 && <p className="muted">{t("dev.docker.app.noMatch")}</p>}
          </>
        )}
        <div className="app-grid">
          {shown.map((a) => (
            <AppCard key={a.id} a={a} dockerRunning={dockerRunning} onInstall={() => setInst(a)} onRemove={() => setRm(a)} />
          ))}
        </div>
        <CatalogSources onChanged={list.reload} />
      </div>
      {inst && <InstallDialog app={inst} onClose={() => setInst(null)} onDone={list.reload} />}
      {rm && <RemoveDialog app={rm} onClose={() => setRm(null)} onDone={list.reload} />}
    </State>
  );
}

function AppCard({ a, dockerRunning, onInstall, onRemove }: { a: AppInfo; dockerRunning: boolean; onInstall: () => void; onRemove: () => void }) {
  const t = useT();
  const url = openUrl(a);
  const Icon = CAT_ICON[a.category];
  const ram = ramLabel(a.ram_mb);
  return (
    <Card title={<span className="with-icon"><Icon size={18} aria-hidden="true" /> {a.name}</span>} action={<Chip tone={stateTone(a.state)}>{t(`dev.docker.app.state.${a.state}`)}</Chip>}>
      <div className="stack">
        <p className="muted">{a.desc}</p>
        <div className="row">
          <Chip tone="mute">{t(`dev.docker.app.cat.${a.category}`)}</Chip>
          {ram && <Chip tone="mute">{t("dev.docker.app.ram", { ram })}</Chip>}
          {needsReview(a) && <Chip tone="warn">{t("dev.docker.app.unverified", { source: a.source })}</Chip>}
          {a.ref && <Chip tone="info">{t("dev.docker.app.version", { ref: a.ref })}</Chip>}
          {isInstalled(a) && <Chip tone="mute">{t("dev.docker.activeCtr", { up: a.running, total: a.containers })}</Chip>}
          {a.state === "removed" && <Chip tone="mute">{t("dev.docker.app.dataKept")}</Chip>}
        </div>
        {a.state === "removed" && <p className="small muted">{t("dev.docker.app.reinstallHint")}</p>}
        {a.state === "running" && a.notes && <p className="small muted">{a.notes}</p>}
        <div className="row">
          {installable(a, dockerRunning) && (
            <button className="btn btn-primary" onClick={onInstall}>
              <Download size={18} aria-hidden="true" /> {a.state === "removed" ? t("dev.docker.app.reinstall") : t("dev.docker.app.install")}
              <span className="sr"> {a.name}</span>
            </button>
          )}
          {url && isInstalled(a) && (
            <a className="btn" href={url} target="_blank" rel="noreferrer">
              <ExternalLink size={18} aria-hidden="true" /> {t("dev.docker.app.open")}
              <span className="sr"> {a.name}</span>
            </a>
          )}
          {removable(a, dockerRunning) && (
            <button className="btn btn-danger-ghost" onClick={onRemove}>
              <Trash2 size={18} aria-hidden="true" /> {t("dev.docker.app.remove")}
              <span className="sr"> {a.name}</span>
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}

function Review({ app }: { app: AppInfo }) {
  const t = useT();
  const { data, error, loading, reload } = useLoad(() => get<AppInspect>(`/api/docker/apps/${app.id}/inspect`), [app.id]);
  return (
    <State loading={loading && !data} error={error} onRetry={reload} skeleton="cards">
      {data && (
        <div className="stack">
          <Alert tone="warn"><Cpu size={16} aria-hidden="true" /> {t("dev.docker.app.reviewWarn", { source: data.source })}</Alert>
          {(data.policy_errors ?? []).length > 0 && <Alert tone="bad">{(data.policy_errors ?? []).join("; ")}</Alert>}
          <ul className="list">
            {data.services.map((s) => (
              <li key={s.name} className="list-row">
                <span className="stack">
                  <strong className="mono">{s.image}</strong>
                  <span className="small muted">{t("dev.docker.app.reviewPorts")}: {s.ports.length ? s.ports.join(", ") : "-"}</span>
                  <span className="small muted">{t("dev.docker.app.reviewVolumes")}: {s.volumes.length ? s.volumes.join(", ") : "-"}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="small muted">{t("dev.docker.app.reviewEnv")}: {data.env_names.length ? data.env_names.join(", ") : "-"}</p>
        </div>
      )}
    </State>
  );
}

function InstallDialog({ app, onClose, onDone }: { app: AppInfo; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { data, error, loading, reload } = useLoad(() => get<AppVersions>(`/api/docker/apps/${app.id}/versions`), [app.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const refs = data?.refs ?? [];
  const pick = picked ?? defaultRef(refs);
  const security = app.id === "scopeweaver";

  const go = async () => {
    if (!pick) return;
    setBusy(true);
    setErr("");
    try {
      const r = await post<{ job: number }>(`/api/docker/apps/${app.id}/install`, { ref: pick, accept_unverified: needsReview(app) && accepted });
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
          {security && (
            <Alert tone="warn">
              <ShieldAlert size={16} aria-hidden="true" /> {t("dev.docker.app.authorized")}
            </Alert>
          )}
          {app.notes && <p className="small muted">{app.notes}</p>}
          {needsReview(app) && <Review app={app} />}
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
          {needsReview(app) && (
            <label className="check" htmlFor={`accept-${app.id}`}>
              <input id={`accept-${app.id}`} type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              {t("dev.docker.app.accept")}
            </label>
          )}
          <p className="small muted">{t(app.kind === "image" ? "dev.docker.app.installNoteImage" : "dev.docker.app.installNote")}</p>
          {err && <p className="alert alert-bad pre" role="alert">{err}</p>}
          <div className="row-end">
            <button className="btn" onClick={onClose}>{t("common.cancel")}</button>
            <button className="btn btn-primary" disabled={!canConfirmInstall(app, accepted, pick) || busy} onClick={go}>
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
