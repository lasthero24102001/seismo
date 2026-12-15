import { Building2, LayoutGrid, ListPlus, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorBox, InfoBox, PageHeader, Spinner } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { tn, useT } from "@/i18n/core";
import { api, type Station } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtInt } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

interface GroupInfo { code: string; name: string | null; stations_count: number; events_count: number }
interface GroupsResp { groups: GroupInfo[]; total: { stations_count: number; events_count: number } }

function GroupCard({ active, onClick, icon: Icon, title, caption, stations, events }: {
  active: boolean; onClick: () => void; icon: LucideIcon; title: string; caption?: string | null; stations: number; events: number;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`group flex items-center gap-4 rounded-xl border p-5 text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-white hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"}`}>
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg ${active ? "bg-white/20" : "bg-accent text-primary"}`}><Icon className="h-6 w-6" /></div>
      <div className="min-w-0">
        <div className="truncate text-lg font-semibold tracking-tight">{title}</div>
        {caption && <div className={`truncate text-xs ${active ? "text-white/80" : "text-muted-foreground"}`}>{caption}</div>}
        <div className={`mt-0.5 text-sm ${active ? "text-white/90" : "text-muted-foreground"}`}>
          {stations} {tn("plural.station", stations)} · {fmtInt(events)} {tn("plural.record", events)}
        </div>
      </div>
    </button>
  );
}

export default function Stations() {
  const { t } = useT();
  const { canWrite, isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const group = params.get("group") ?? "";                       // "" — «Все станции»
  const select = (g: string) => setParams(g ? { group: g } : {}, { replace: true });

  const groups = useAsync(() => api.get<GroupsResp>("/stations/groups"), []);
  const { data, error, reload } = useAsync(() => api.get<Station[]>("/stations", { group }), [group]);
  const reloadAll = () => { reload(); groups.reload(); };

  const [dlg, setDlg] = useState<Partial<Station> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ code: "", name: "", group: "" });
  const [bulk, setBulk] = useState(false); const [bulkText, setBulkText] = useState(""); const [bulkGroup, setBulkGroup] = useState("");
  const [bulkRes, setBulkRes] = useState<{ created: string[]; skipped: { code: string; station: string }[]; invalid: string[] } | null>(null);
  const [bulkErr, setBulkErr] = useState<string | null>(null);

  const list = groups.data?.groups ?? [];
  const current = list.find((g) => g.code === group);

  async function addBulk() {
    setBulkErr(null);
    try { setBulkRes(await api.post("/stations/bulk", { codes: bulkText, group_code: bulkGroup || null })); reloadAll(); } catch (e) { setBulkErr((e as Error).message); }
  }
  const open = (s?: Station) => {
    setErr(null); setDlg(s ?? {});
    setForm({ code: s?.code ?? "", name: s?.name ?? "", group: s ? (s.group_code ?? "") : group });
  };
  async function save() {
    setErr(null);
    try {
      // алиасы в интерфейсе не показываются и не меняются: при правке поле не отправляется, и сервер оставляет прежние
      if (dlg?.id) await api.patch(`/stations/${dlg.id}`, { name: form.name, group_code: form.group || null });
      else await api.post("/stations", { code: form.code, name: form.name || null, group_code: form.group || null });
      setDlg(null); reloadAll();
    } catch (e) { setErr((e as Error).message); }
  }
  async function toggle(s: Station) { await api.patch(`/stations/${s.id}`, { is_active: !s.is_active }).catch((e) => setErr(e.message)); reloadAll(); }
  async function remove(s: Station) {
    if (!confirm(t("stations.confirmDelete", { code: s.code }))) return;
    try { await api.del(`/stations/${s.id}`); reloadAll(); } catch (e) { alert((e as Error).message); }
  }
  const GroupSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("stations.noGroup")}</option>
      {list.map((g) => <option key={g.code} value={g.code}>{g.code}</option>)}
    </Select>
  );

  return (
    <>
      <PageHeader title={t("stations.title")} subtitle={t("stations.subtitle")}
        actions={canWrite && <>
          <Button variant="outline" onClick={() => { setBulk(true); setBulkText(""); setBulkRes(null); setBulkErr(null); setBulkGroup(group); }}><ListPlus className="h-4 w-4" /> {t("stations.addBulk")}</Button>
          <Button onClick={() => open()}><Plus className="h-4 w-4" /> {t("stations.add")}</Button></>} />

      {/* сверху: AGMK, NGMK и «Все станции» */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((g) => (
          <GroupCard key={g.code} active={group === g.code} onClick={() => select(g.code)} icon={Building2}
            title={g.code} caption={g.name} stations={g.stations_count} events={g.events_count} />
        ))}
        <GroupCard active={group === ""} onClick={() => select("")} icon={LayoutGrid} title={t("stations.all")}
          stations={groups.data?.total.stations_count ?? 0} events={groups.data?.total.events_count ?? 0} />
      </div>

      <ErrorBox message={error || (dlg ? null : err)} />
      {group && error && <Button variant="outline" size="sm" className="mb-4" onClick={() => select("")}>{t("stations.showAll")}</Button>}
      {!data ? (error ? null : <Spinner />) : (
        <>
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">{group ? t("stations.groupTitle", { group }) : t("stations.all")}</h2>
            <span className="text-sm text-muted-foreground">{data.length}</span>
          </div>
          {data.length === 0 ? (
            <div className="rounded-lg border bg-white p-10 text-center text-sm text-muted-foreground">
              {t("stations.emptyGroup", { group: current?.code ?? group })}{canWrite && t("stations.emptyGroupHint")}
            </div>
          ) : (
            <Table>
              <THead><TR><TH>{t("stations.colCode")}</TH>{!group && <TH>{t("stations.colGroup")}</TH>}<TH>{t("stations.colName")}</TH><TH>{t("stations.colRecords")}</TH><TH>{t("stations.colFlagged")}</TH><TH>{t("stations.colPeriod")}</TH><TH>{t("stations.colStatus")}</TH><TH /></TR></THead>
              <TBody>{data.map((s) => (
                <TR key={s.id}>
                  <TD className="font-semibold">{s.code}</TD>
                  {!group && <TD>{s.group_code ? <Badge>{s.group_code}</Badge> : <span className="text-muted-foreground">—</span>}</TD>}
                  <TD>{s.name || <span className="text-muted-foreground">{t("common.notSet")}</span>}</TD>
                  <TD>{fmtInt(s.events_count)}</TD>
                  <TD>{s.flagged_count ? <Badge variant="warn">{s.flagged_count}</Badge> : 0}</TD>
                  <TD>{s.first_date ? `${fmtDate(s.first_date)} – ${fmtDate(s.last_date)}` : <span className="text-muted-foreground">{t("common.noData")}</span>}</TD>
                  <TD><Badge variant={s.is_active ? "success" : "muted"}>{s.is_active ? t("stations.statusActive") : t("stations.statusOff")}</Badge></TD>
                  <TD className="text-right">{canWrite && <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => open(s)} aria-label={t("common.edit")}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => toggle(s)}>{s.is_active ? t("common.disable") : t("common.enable")}</Button>
                    {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(s)} aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                  </div>}</TD>
                </TR>))}</TBody>
            </Table>
          )}
        </>
      )}

      <Dialog open={bulk} onOpenChange={setBulk}>
        <DialogContent title={t("stations.bulkTitle")} description={t("stations.bulkDesc")}>
          <ErrorBox message={bulkErr} />
          {!bulkRes ? (
            <div className="space-y-3">
              <textarea className="h-32 w-full rounded-md border border-input p-2 font-mono text-sm uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder={t("stations.bulkPh")} value={bulkText} onChange={(e) => setBulkText(e.target.value)} />
              <div><Label>{t("stations.bulkGroup")}</Label><GroupSelect value={bulkGroup} onChange={setBulkGroup} /></div>
              <div className="text-xs text-muted-foreground">{t("stations.bulkRules")}</div>
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBulk(false)}>{t("common.cancel")}</Button><Button onClick={addBulk} disabled={!bulkText.trim()}>{t("stations.bulkAdd")}</Button></div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <InfoBox>{t("stations.bulkAdded")}<b>{bulkRes.created.length}</b>{bulkRes.created.length > 0 && ` — ${bulkRes.created.join(", ")}`}</InfoBox>
              {bulkRes.skipped.length > 0 && <div>{t("stations.bulkSkipped", { count: bulkRes.skipped.length, list: bulkRes.skipped.map((x) => x.code === x.station ? x.code : `${x.code} → ${x.station}`).join(", ") })}</div>}
              {bulkRes.invalid.length > 0 && <div className="text-red-700">{t("stations.bulkInvalid", { list: bulkRes.invalid.join(", ") })}</div>}
              <div className="flex justify-end"><Button onClick={() => setBulk(false)}>{t("common.done")}</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent title={dlg?.id ? t("stations.editTitle", { code: dlg.code ?? "" }) : t("stations.newTitle")}>
          <ErrorBox message={err} />
          <div className="space-y-3">
            <div><Label>{t("stations.fCode")}</Label><Input value={form.code} disabled={!!dlg?.id} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div><Label>{t("stations.fName")}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>{t("stations.fGroup")}</Label><GroupSelect value={form.group} onChange={(v) => setForm({ ...form, group: v })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={() => setDlg(null)}>{t("common.cancel")}</Button><Button onClick={save}>{t("common.save")}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
