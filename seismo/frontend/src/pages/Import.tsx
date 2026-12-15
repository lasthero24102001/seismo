import { CheckCircle2, FileUp, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { ErrorBox, InfoBox, PageHeader, ReasonBadges, Spinner, StatCard } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useT, type Key } from "@/i18n/core";
import { api, type Station } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtNum, fmtSize, fmtTime } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

interface PreviewRow { source_row: number; sheet: string | null; source_no: number | null; status: string; flags: string[]; error: string | null; station: string; event_date: string | null; p_phase: string | null; p_time: string | null; s_time: string | null; origin_time: string | null; s_minus_p: string | null; r_km: string | null; mb: string | null; ml: string | null; ep_vp_vs: string | null }
interface FileInfo { id: number; original_name: string; file_type: string; size_bytes: number; station_code: string | null; station_hint: string | null; station_suggestions?: string[]; parse_method: string | null; period_start: string | null; period_end: string | null; rows_total: number; rows_imported: number; rows_duplicate: number; rows_error: number; rows_flagged: number; status: string; message: string | null; issue_counts: Record<string, number>; preview?: { rows: PreviewRow[]; truncated: boolean; sheets: string[] } }
interface Batch { id: number; status: string; created_at: string; committed_at: string | null; created_by: string | null; files_count: number; rows_total: number; rows_imported: number; rows_duplicate: number; rows_error: number; rows_flagged: number; files: FileInfo[] }
interface Issue { id: number; file_id: number; row_number: number | null; severity: string; code: string; message: string; raw: unknown }

const METHOD: Record<string, Key> = { excel: "import.methodExcel", pdf_table: "import.methodPdfTable", pdf_text: "import.methodPdfText", pdf_ocr: "import.methodPdfOcr" };
const STATUS: Record<string, [Key, "success" | "muted" | "danger" | "warn"]> = { new: ["import.rowNew", "success"], dup_in_file: ["import.rowDupInFile", "muted"], dup_in_db: ["import.rowDupInDb", "muted"], dup_sheet: ["import.rowDupSheet", "muted"], error: ["import.rowError", "danger"] };
const SEV_LABEL: Record<string, Key> = { error: "import.sevError", warning: "import.sevWarning", info: "import.sevInfo" };
const SEV: Record<string, "danger" | "warn" | "muted"> = { error: "danger", warning: "warn", info: "muted" };

export default function ImportPage() {
  const { t } = useT();
  const { canWrite } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [drag, setDrag] = useState(false);
  const [active, setActive] = useState(0);
  const history = useAsync(() => api.get<Batch[]>("/imports"), []);

  const add = (list: FileList | null) => { if (list) setFiles((p) => [...p, ...Array.from(list)]); };
  async function preview() {
    setBusy(true); setErr(null);
    const fd = new FormData(); files.forEach((f) => fd.append("files", f));
    try { setBatch(await api.upload<Batch>("/imports/preview", fd)); setActive(0); setFiles([]); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function commit() {
    if (!batch) return; setBusy(true); setErr(null);
    try { setBatch(await api.post<Batch>(`/imports/${batch.id}/commit`)); history.reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function cancel() { if (batch) await api.del(`/imports/${batch.id}`).catch(() => undefined); setBatch(null); }

  if (!canWrite) return <><PageHeader title={t("import.title")} /><InfoBox tone="warn">{t("import.viewerOnly")}</InfoBox><History batches={history.data} canWrite={false} onChanged={history.reload} /></>;
  const done = batch?.status === "committed";
  const failedFiles = batch ? batch.files.filter((f) => f.status === "failed").length : 0;
  const allFailed = !!batch && failedFiles === batch.files.length;
  return (
    <>
      <PageHeader title={t("import.title")} subtitle={t("import.subtitle")} />
      <ErrorBox message={err} />
      {!batch && (
        <Card className="p-5">
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
            onClick={() => input.current?.click()} className={`cursor-pointer rounded-lg border-2 border-dashed p-10 text-center transition-colors ${drag ? "border-primary bg-accent" : "border-input hover:bg-muted"}`}>
            <Upload className="mx-auto mb-2 h-8 w-8 text-primary" />
            <div className="text-sm font-medium">{t("import.dropTitle")}</div>
            <div className="mt-1 text-xs text-muted-foreground">{t("import.dropHint")}</div>
            <input ref={input} type="file" multiple accept=".xlsx,.pdf" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </div>
          {files.length > 0 && (
            <div className="mt-4">
              <ul className="divide-y rounded-md border text-sm">{files.map((f, i) => <li key={i} className="flex items-center justify-between px-3 py-2"><span><FileUp className="mr-2 inline h-4 w-4 text-muted-foreground" />{f.name} <span className="text-xs text-muted-foreground">{fmtSize(f.size)}</span></span><button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={t("import.remove")}><X className="h-4 w-4" /></button></li>)}</ul>
              <div className="mt-3 flex justify-end"><Button onClick={preview} disabled={busy}>{busy ? <Spinner /> : null} {t("import.upload", { count: files.length })}</Button></div>
            </div>
          )}
        </Card>
      )}

      {batch && (
        <>
          {done && batch.rows_imported === 0 ? <InfoBox tone="warn">{t("import.nothingAdded", { dups: batch.rows_duplicate, errors: batch.rows_error })}</InfoBox>
            : done ? <InfoBox><CheckCircle2 className="mr-1 inline h-4 w-4" /> {t("import.finished", { imported: batch.rows_imported, dups: batch.rows_duplicate, errors: batch.rows_error })}</InfoBox>
            : <InfoBox tone="warn">{t("import.previewNote")}</InfoBox>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label={t("import.statRows")} value={batch.rows_total} />
            <StatCard label={done ? t("import.statImported") : t("import.statWillAdd")} value={batch.rows_imported} />
            <StatCard label={t("import.statDups")} value={batch.rows_duplicate} />
            <StatCard label={t("import.statErrors")} value={batch.rows_error} tone={batch.rows_error ? "warn" : undefined} />
            <StatCard label={t("import.statFlagged")} value={batch.rows_flagged} tone={batch.rows_flagged ? "warn" : undefined} />
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5 border-b">
            {batch.files.map((f, i) => <button key={f.id} onClick={() => setActive(i)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${i === active ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground"}`}>{f.station_code ?? "?"} <span className="text-xs">· {f.original_name}</span></button>)}
          </div>
          <FilePanel key={`${batch.files[active].id}-${batch.files[active].station_code}-${batch.status}`} batchId={batch.id} f={batch.files[active]} editable={!done} onBatch={setBatch} />
          {!done && allFailed && <InfoBox tone="warn">{t("import.nothingToImport")}</InfoBox>}
          {!done && !allFailed && failedFiles > 0 && <InfoBox tone="warn">{t("import.skippedFiles", { count: failedFiles })}</InfoBox>}
          <div className="mt-4 flex justify-end gap-2">
            {done ? <Button onClick={() => setBatch(null)}>{t("import.loadMore")}</Button> : <><Button variant="outline" onClick={cancel} disabled={busy}>{t("common.cancel")}</Button><Button onClick={commit} disabled={busy || allFailed}>{busy ? <Spinner /> : null} {t("import.commit")}</Button></>}
          </div>
        </>
      )}
      <History batches={history.data} canWrite={canWrite} onChanged={history.reload} />
    </>
  );
}

function FilePanel({ batchId, f, editable, onBatch }: { batchId: number; f: FileInfo; editable: boolean; onBatch: (b: Batch) => void }) {
  const { t } = useT();
  const [sev, setSev] = useState("");
  const [sheet, setSheet] = useState(""); const [status, setStatus] = useState("");
  const [stInput, setStInput] = useState(f.station_hint ?? f.station_code ?? ""); const [stErr, setStErr] = useState<string | null>(null);
  const stations = useAsync(() => api.get<Station[]>("/stations"), []);
  async function applyStation(code: string | null) {
    setStErr(null);
    try { onBatch(await api.patch<Batch>(`/imports/${batchId}/files/${f.id}`, { station_code: code })); } catch (e) { setStErr((e as Error).message); }
  }
  const issues = useAsync(() => api.get<{ total: number; items: Issue[] }>(`/imports/${batchId}/issues`, { file_id: f.id, severity: sev, page_size: 200 }), [batchId, f.id, sev, f.status]);
  const all = f.preview?.rows ?? [];
  const sheets = f.preview?.sheets ?? [];
  const filtered = all.filter((r) => (!sheet || r.sheet === sheet) && (!status || r.status === status));
  const rows = filtered.slice(0, 500);
  return (
    <div className="mt-4 space-y-4">
      {editable && !f.station_code && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="font-semibold">{t("import.noStationTitle")}</div>
          <div className="mt-1">{t("import.noStationPick", { suggested: (f.station_suggestions?.length ?? 0) > 0 ? t("import.suggested") : "" })}</div>
          {(f.station_suggestions?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {f.station_suggestions!.map((c) => <Button key={c} size="sm" onClick={() => applyStation(c)}>{t("import.use", { code: c })}</Button>)}
            </div>
          )}
        </div>
      )}
      <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <div><span className="text-muted-foreground">{t("import.file")}</span> {f.original_name} ({fmtSize(f.size_bytes)})</div>
        <div><span className="text-muted-foreground">{t("import.station")}</span> <b>{f.station_code ?? t("import.stationUnknown")}</b>{f.station_hint && <span className="text-xs text-muted-foreground">{t("import.stationManual")}</span>}</div>
        {editable && (
          <div className="flex items-center gap-1.5">
            <Input list={`st-${f.id}`} className="h-8 w-28" placeholder={t("import.codePh")} value={stInput} onChange={(e) => setStInput(e.target.value.toUpperCase())} />
            <datalist id={`st-${f.id}`}>{stations.data?.map((x) => <option key={x.code} value={x.code} />)}</datalist>
            <Button size="sm" variant="outline" disabled={!/^[A-Z][A-Z0-9]{1,7}$/.test(stInput)} onClick={() => applyStation(stInput)}>{t("import.setStation")}</Button>
            {f.station_hint && <Button size="sm" variant="ghost" onClick={() => applyStation(null)}>{t("import.auto")}</Button>}
          </div>
        )}
        {stErr && <Badge variant="danger">{stErr}</Badge>}
        <div><span className="text-muted-foreground">{t("import.method")}</span> {f.parse_method ? t(METHOD[f.parse_method]) : "—"}</div>
        <div><span className="text-muted-foreground">{t("import.period")}</span> {f.period_start ? `${fmtDate(f.period_start)} – ${fmtDate(f.period_end)}` : "—"}</div>
        <div>{t("import.rowsSummary", { total: f.rows_total, new: f.rows_imported, dups: f.rows_duplicate, errors: f.rows_error, flagged: f.rows_flagged })}</div>
        {f.message && <Badge variant="danger">{f.message}</Badge>}
        {f.rows_total === 0 && !f.message && <Badge variant="muted">{t("import.noRecords")}</Badge>}
      </Card>
      {rows.length > 0 && (<>
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold">{t("import.records", { count: `${filtered.length}${f.preview?.truncated ? "+" : ""}` })}</h3>
          {sheets.length > 1 && <Select className="h-8 w-44" value={sheet} onChange={(e) => setSheet(e.target.value)}><option value="">{t("import.allSheets", { count: sheets.length })}</option>{sheets.map((x) => <option key={x} value={x}>{x}</option>)}</Select>}
          <Select className="h-8 w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t("import.allStatuses")}</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
          {filtered.length > 500 && <span className="text-xs text-muted-foreground">{t("import.firstOnly")}</span>}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-md border">
          <Table><THead><TR>{sheets.length > 1 && <TH>{t("import.colSheet")}</TH>}<TH>{t("import.colRow")}</TH><TH>{t("import.colStatus")}</TH><TH>{t("import.colDate")}</TH><TH>P</TH><TH>{t("import.colOrigin")}</TH><TH className="text-right">S-P</TH><TH className="text-right">R</TH><TH className="text-right">Mb</TH><TH className="text-right">ML</TH><TH>{t("import.colCheck")}</TH></TR></THead>
            <TBody>{rows.map((r) => (
              <TR key={r.source_row} className={r.status === "new" ? (r.flags.length ? "bg-amber-50/60" : "") : "text-muted-foreground"}>
                {sheets.length > 1 && <TD>{r.sheet}</TD>}<TD>{r.source_row}</TD><TD><Badge variant={STATUS[r.status][1]}>{t(STATUS[r.status][0])}</Badge></TD>
                <TD>{fmtDate(r.event_date)}</TD><TD>{r.p_phase} {fmtTime(r.p_time)}</TD><TD>{fmtTime(r.origin_time)}</TD>
                <TD className="text-right">{fmtNum(r.s_minus_p === null ? null : Number(r.s_minus_p), 2)}</TD><TD className="text-right">{fmtNum(r.r_km === null ? null : Number(r.r_km), 1)}</TD>
                <TD className="text-right">{fmtNum(r.mb === null ? null : Number(r.mb), 1)}</TD><TD className="text-right">{fmtNum(r.ml === null ? null : Number(r.ml), 1)}</TD>
                <TD className="whitespace-normal">{r.error ? <Badge variant="danger">{r.error}</Badge> : r.flags.length ? <ReasonBadges reasons={r.flags} /> : ""}</TD>
              </TR>))}</TBody></Table>
        </div></>)}
      <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">{t("import.fileLog", { count: issues.data?.total ?? 0 })}</h3>
        <div className="flex gap-1">{["", "error", "warning", "info"].map((s) => <button key={s} onClick={() => setSev(s)} className={`rounded-full border px-3 py-0.5 text-xs ${sev === s ? "border-primary bg-primary text-white" : "bg-white"}`}>{s ? t(SEV_LABEL[s]) : t("import.sevAll")}</button>)}</div></div>
      {issues.data && issues.data.items.length > 0 && <div className="max-h-72 overflow-auto rounded-md border bg-white text-sm">{issues.data.items.map((i) => <div key={i.id} className="flex gap-3 border-b px-3 py-1.5 last:border-0"><Badge variant={SEV[i.severity]}>{i.severity}</Badge><span className="w-14 shrink-0 text-muted-foreground">{i.row_number ? t("import.rowPrefix", { row: i.row_number }) : ""}</span><span>{i.message}</span></div>)}</div>}
    </div>
  );
}

function History({ batches, canWrite, onChanged }: { batches: Batch[] | null; canWrite: boolean; onChanged: () => void }) {
  const { t } = useT();
  async function rollback(b: Batch) {
    if (!confirm(t("import.confirmRollback", { id: b.id, count: b.rows_imported }))) return;
    try { await api.post(`/imports/${b.id}/rollback`); onChanged(); } catch (e) { alert((e as Error).message); }
  }
  return (
    <>
      <h2 className="mb-2 mt-8 text-sm font-semibold">{t("import.history")}</h2>
      <Table><THead><TR><TH>{t("import.hNo")}</TH><TH>{t("import.hDate")}</TH><TH>{t("import.hUser")}</TH><TH>{t("import.hFiles")}</TH><TH>{t("import.hRows")}</TH><TH>{t("import.hAdded")}</TH><TH>{t("import.hDups")}</TH><TH>{t("import.hErrors")}</TH><TH>{t("import.hStatus")}</TH><TH /></TR></THead>
        <TBody>{batches?.map((b) => <TR key={b.id}><TD>{b.id}</TD><TD>{fmtDateTime(b.committed_at ?? b.created_at)}</TD><TD>{b.created_by ?? "—"}</TD>
          <TD className="whitespace-normal">{b.files.map((f) => f.original_name).join(", ")}</TD><TD>{b.rows_total}</TD><TD>{b.rows_imported}</TD><TD>{b.rows_duplicate}</TD><TD>{b.rows_error}</TD>
          <TD><Badge variant={b.status === "committed" ? "success" : b.status === "rolled_back" ? "muted" : "danger"}>{b.status === "committed" ? t("import.stCommitted") : b.status === "rolled_back" ? t("import.stRolledBack") : t("import.stFailed")}</Badge></TD>
          <TD>{canWrite && b.status === "committed" && <Button variant="ghost" size="sm" onClick={() => rollback(b)}>{t("import.rollback")}</Button>}</TD></TR>)}
          {batches && !batches.length && <TR><TD colSpan={10} className="text-muted-foreground">{t("import.hNone")}</TD></TR>}</TBody></Table>
    </>
  );
}
