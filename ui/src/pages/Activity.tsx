import { useEffect, useState } from "react";
import { Copy, ScrollText, Search } from "lucide-react";
import { fmtTime, get } from "../api";
import { fmtDur, isActive, jobLabel, serverNow, type JobRowInfo } from "../jobs";
import { FacetBar } from "../features/list/ListTools";
import { useCursorList } from "../features/list/useCursorList";
import { Card, Chip, Modal, PageHead, State, statusTone, usePoll } from "../ui";
import { useT } from "../i18n";

interface Row {
  id: number;
  at: number;
  user: string;
  action: string;
  detail: string;
  ip: string;
}
type Job = JobRowInfo;

const PAGE = 25;

// Pintasan pencarian ke server (bukan memfilter baris yang sudah dimuat, yang akan menyesatkan pada daftar berhalaman).
// Tanpa garis bawah: "_" adalah wildcard pada pencarian LIKE.
const JOB_SHORTCUTS = [
  { id: "gagal", label: "ops.act.failed" },
  { id: "antre", label: "tray.queued" },
  { id: "berjalan", label: "svc.state.running" },
  { id: "timeout", label: "ops.act.timeout" },
];
const AUDIT_SHORTCUTS = [
  { id: "login", label: "ops.act.login" },
  { id: "fail", label: "ops.act.failed" },
  { id: "backup", label: "nav.backup" },
  { id: "clean", label: "ops.act.cleanup" },
  { id: "token", label: "ops.act.token" },
];

function Shortcuts({ items, q, setQ, label }: { items: { id: string; label: string }[]; q: string; setQ: (s: string) => void; label: string }) {
  const t = useT();
  const value = items.some((i) => i.id === q.trim()) ? q.trim() : "all";
  return <FacetBar label={label} value={value} onChange={(id) => setQ(id === "all" ? "" : id)} facets={[{ id: "all", label: t("list.all"), count: 0 }, ...items.map((i) => ({ ...i, label: t(i.label), count: 0 }))]} counts={false} />;
}

function Tools({ id, label, hint, q, setQ, shown, total, searching }: { id: string; label: string; hint: string; q: string; setQ: (s: string) => void; shown: number; total: number; searching: boolean }) {
  const t = useT();
  return (
    <div className="list-tools">
      <div className="field list-search">
        <label htmlFor={id}>{label}</label>
        <div className="search-wrap">
          <Search size={18} className="icon" aria-hidden="true" />
          <input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} autoComplete="off" placeholder={hint} />
        </div>
      </div>
      <p className="small muted" role="status" aria-live="polite">
        {total === 0 ? (searching ? t("ops.noMatch") : t("list.empty")) : shown >= total ? t(searching ? "ops.act.countMatch" : "ops.act.countRec", { n: total }) : t(searching ? "ops.act.showingMatch" : "ops.act.showing", { shown, total })}
      </p>
    </div>
  );
}

function More({ hasMore, busy, onMore, what }: { hasMore: boolean; busy: boolean; onMore: () => void; what: string }) {
  const t = useT();
  if (!hasMore) return null;
  return (
    <div className="pager">
      <button type="button" className="btn" disabled={busy} onClick={onMore}>
        {busy ? t("state.loading") : t(what)}
      </button>
    </div>
  );
}

function StatusChip({ s }: { s: string }) {
  const t = useT();
  const text = s === "berjalan" ? t("svc.state.running") : s === "antre" ? t("tray.queued") : s === "ok" ? t("tray.done") : s;
  return <Chip tone={statusTone(s)} busy={s === "berjalan"}>{text}</Chip>;
}

/** Lama proses: selesai = ended-started; masih jalan = sampai sekarang (jam server); antre = "-". */
function durationOf(j: Pick<Job, "status" | "started" | "ended">): string {
  if (j.status === "antre" || !j.started) return "-";
  const end = isActive(j.status) ? serverNow() : j.ended || j.started;
  return fmtDur(end - j.started);
}

function JobDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const d = usePoll(() => get<Job & { output: string }>(`/api/jobs/${id}`), 2000, [id]);
  const j = d.data;
  const live = !!j && isActive(j.status);
  // berhenti memuat ulang setelah job selesai: usePoll tetap berjalan, tetapi data tidak lagi berubah
  useEffect(() => {
    if (!copied) return;
    const h = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(h);
  }, [copied]);
  return (
    <Modal title={t("ops.job.detail")} onClose={onClose} wide>
      <State loading={d.loading && !j} error={d.error} onRetry={d.reload} skeleton="rows">
        {j && (
          <div className="stack">
            <p className="mono">{jobLabel(j.action)}</p>
            <dl className="kv">
              <div><dt>{t("apps.col.status")}</dt><dd><StatusChip s={j.status} /></dd></div>
              <div><dt>{t("ops.col.user")}</dt><dd className="mono">{j.user || "-"}</dd></div>
              <div><dt>{t("ops.job.created")}</dt><dd>{fmtTime(j.at)}</dd></div>
              <div><dt>{t("ops.job.waited")}</dt><dd className="mono">{j.started ? fmtDur(j.started - j.at) : live ? fmtDur(serverNow() - j.at) : "-"}</dd></div>
              <div><dt>{t("ops.job.duration")}</dt><dd className="mono">{durationOf(j)}</dd></div>
              {!live && (
                <>
                  <div><dt>{t("ops.job.exit")}</dt><dd className="mono">{j.code}</dd></div>
                </>
              )}
            </dl>
            {j.status === "terputus" && <p className="alert alert-warn" role="status">{t("ops.job.interrupted")}</p>}
            {j.status === "antre" && <p className="small muted">{t("tray.queuedNote")}</p>}
            {j.output ? <pre className="job-out" tabIndex={0} aria-label={t("ops.job.output")}>{j.output}</pre> : <p className="muted">{live ? t("ops.job.waitOut") : t("ops.job.noOutput")}</p>}
            <div className="row">
              {j.output && (
                <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(j.output).then(() => setCopied(true))}>
                  <Copy size={16} aria-hidden="true" /> {copied ? t("ops.job.copied") : t("ops.job.copy")}
                </button>
              )}
            </div>
          </div>
        )}
      </State>
    </Modal>
  );
}

export default function Activity() {
  const t = useT();
  const audit = useCursorList<Row>("/api/audit", PAGE);
  const jobs = useCursorList<Job>("/api/jobs", PAGE);
  const [open, setOpen] = useState<number | null>(null);
  const anyActive = jobs.rows.some((j) => isActive(j.status));
  const reloadJobs = jobs.reload;
  // Selama ada proses yang antre/berjalan, muat ulang daftar tiap 3 detik supaya status dan durasi ikut bergerak.
  useEffect(() => {
    if (!anyActive) return;
    const h = setInterval(() => void reloadJobs(), 3000);
    return () => clearInterval(h);
  }, [anyActive, reloadJobs]);
  return (
    <>
      <PageHead title={t("nav.activity")} desc={t("ops.act.desc")} />
      <Card title={t("ops.act.audit")}>
        <Shortcuts items={AUDIT_SHORTCUTS} q={audit.q} setQ={audit.setQ} label={t("ops.act.auditShortcuts")} />
        <Tools id="audit-q" label={t("ops.act.auditSearch")} hint={t("ops.act.auditHint")} q={audit.q} setQ={audit.setQ} shown={audit.rows.length} total={audit.total} searching={audit.searching} />
        <State loading={audit.loading && audit.rows.length === 0} error={audit.error} empty={!audit.loading && audit.rows.length === 0} emptyText={audit.searching ? t("ops.act.auditNoMatch") : t("ops.act.auditEmpty")} onRetry={audit.reload}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">{t("ops.col.time")}</th>
                  <th scope="col">{t("ops.col.user")}</th>
                  <th scope="col">{t("ops.col.action")}</th>
                  <th scope="col">{t("ops.col.detail")}</th>
                  <th scope="col">IP</th>
                </tr>
              </thead>
              <tbody>
                {audit.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{fmtTime(r.at)}</td>
                    <td className="mono">{r.user || "-"}</td>
                    <td className="mono">{r.action}</td>
                    <td className="mono cell-trunc" title={r.detail}>
                      {r.detail}
                    </td>
                    <td className="mono">{r.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <More hasMore={audit.hasMore} busy={audit.loadingMore} onMore={audit.more} what="ops.act.moreRec" />
        </State>
      </Card>
      <Card title={t("ops.act.jobs")}>
        <Shortcuts items={JOB_SHORTCUTS} q={jobs.q} setQ={jobs.setQ} label={t("ops.act.jobShortcuts")} />
        <Tools id="jobs-q" label={t("ops.act.jobSearch")} hint={t("ops.act.jobHint")} q={jobs.q} setQ={jobs.setQ} shown={jobs.rows.length} total={jobs.total} searching={jobs.searching} />
        <State loading={jobs.loading && jobs.rows.length === 0} error={jobs.error} empty={!jobs.loading && jobs.rows.length === 0} emptyText={jobs.searching ? t("ops.act.jobNoMatch") : t("ops.act.jobEmpty")} onRetry={jobs.reload}>
          <div className="tbl-wrap">
            <table className="tbl job-table">
              <thead>
                <tr>
                  <th scope="col">{t("ops.col.time")}</th>
                  <th scope="col">{t("ops.job.process")}</th>
                  <th scope="col">{t("apps.col.status")}</th>
                  <th scope="col" className="col-low">{t("ops.job.duration")}</th>
                  <th scope="col"><span className="sr">{t("ops.col.actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {jobs.rows.map((j) => (
                  <tr key={j.id}>
                    <td className="nowrap">{fmtTime(j.at)}</td>
                    <th scope="row">
                      <span className="job-name">{jobLabel(j.action)}</span>
                      {jobLabel(j.action) !== j.action && <span className="mono small muted job-raw">{j.action}</span>}
                      <span className="small muted job-raw">{j.user || "-"}</span>
                    </th>
                    <td><StatusChip s={j.status} /></td>
                    <td className="mono col-low">{durationOf(j)}</td>
                    <td className="cell-end">
                      <button type="button" className="btn btn-sm" onClick={() => setOpen(j.id)}>
                        <ScrollText size={16} aria-hidden="true" /> {t("ops.job.view")}
                        <span className="sr"> {jobLabel(j.action)}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <More hasMore={jobs.hasMore} busy={jobs.loadingMore} onMore={jobs.more} what="ops.act.moreJob" />
        </State>
      </Card>
      {open !== null && <JobDetail id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
