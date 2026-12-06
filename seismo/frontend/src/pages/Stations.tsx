import { Building2, LayoutGrid, ListPlus, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorBox, InfoBox, PageHeader, Spinner } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { api, type Station } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

interface GroupInfo { code: string; name: string | null; stations_count: number; events_count: number }
interface GroupsResp { groups: GroupInfo[]; total: { stations_count: number; events_count: number } }

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many;
};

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
          {stations} {plural(stations, "станция", "станции", "станций")} · {events.toLocaleString("ru-RU")} {plural(events, "запись", "записи", "записей")}
        </div>
      </div>
    </button>
  );
}

export default function Stations() {
  const { canWrite, isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const group = params.get("group") ?? "";                       // "" — «Все станции»
  const select = (g: string) => setParams(g ? { group: g } : {}, { replace: true });

  const groups = useAsync(() => api.get<GroupsResp>("/stations/groups"), []);
  const { data, error, reload } = useAsync(() => api.get<Station[]>("/stations", { group }), [group]);
  const reloadAll = () => { reload(); groups.reload(); };

  const [dlg, setDlg] = useState<Partial<Station> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ code: "", name: "", aliases: "", group: "" });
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
    setForm({ code: s?.code ?? "", name: s?.name ?? "", aliases: (s?.aliases ?? []).join(", "), group: s ? (s.group_code ?? "") : group });
  };
  async function save() {
    setErr(null);
    const aliases = form.aliases.split(",").map((a) => a.trim()).filter(Boolean);
    try {
      if (dlg?.id) await api.patch(`/stations/${dlg.id}`, { name: form.name, aliases, group_code: form.group || null });
      else await api.post("/stations", { code: form.code, name: form.name || null, aliases, group_code: form.group || null });
      setDlg(null); reloadAll();
    } catch (e) { setErr((e as Error).message); }
  }
  async function toggle(s: Station) { await api.patch(`/stations/${s.id}`, { is_active: !s.is_active }).catch((e) => setErr(e.message)); reloadAll(); }
  async function remove(s: Station) {
    if (!confirm(`Удалить станцию ${s.code}?`)) return;
    try { await api.del(`/stations/${s.id}`); reloadAll(); } catch (e) { alert((e as Error).message); }
  }
  const GroupSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— без группы —</option>
      {list.map((g) => <option key={g.code} value={g.code}>{g.code}</option>)}
    </Select>
  );

  return (
    <>
      <PageHeader title="Сейсмостанции" subtitle="Выберите группу, чтобы увидеть только её станции, или «Все станции». Новые станции создаются и автоматически при импорте"
        actions={canWrite && <>
          <Button variant="outline" onClick={() => { setBulk(true); setBulkText(""); setBulkRes(null); setBulkErr(null); setBulkGroup(group); }}><ListPlus className="h-4 w-4" /> Добавить списком</Button>
          <Button onClick={() => open()}><Plus className="h-4 w-4" /> Добавить станцию</Button></>} />

      {/* сверху: AGMK, NGMK и «Все станции» */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((g) => (
          <GroupCard key={g.code} active={group === g.code} onClick={() => select(g.code)} icon={Building2}
            title={g.code} caption={g.name} stations={g.stations_count} events={g.events_count} />
        ))}
        <GroupCard active={group === ""} onClick={() => select("")} icon={LayoutGrid} title="Все станции"
          stations={groups.data?.total.stations_count ?? 0} events={groups.data?.total.events_count ?? 0} />
      </div>

      <ErrorBox message={error || (dlg ? null : err)} />
      {group && error && <Button variant="outline" size="sm" className="mb-4" onClick={() => select("")}>Показать все станции</Button>}
      {!data ? (error ? null : <Spinner />) : (
        <>
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">{group ? `Станции группы ${group}` : "Все станции"}</h2>
            <span className="text-sm text-muted-foreground">{data.length}</span>
          </div>
          {data.length === 0 ? (
            <div className="rounded-lg border bg-white p-10 text-center text-sm text-muted-foreground">
              В группе {current?.code ?? group} пока нет станций.{canWrite && " Добавьте их кнопкой «Добавить станцию» или назначьте группу существующим станциям (карандаш в строке)."}
            </div>
          ) : (
            <Table>
              <THead><TR><TH>Код</TH>{!group && <TH>Группа</TH>}<TH>Название</TH><TH>Алиасы в данных</TH><TH>Записей</TH><TH>Помечено</TH><TH>Период данных</TH><TH>Статус</TH><TH /></TR></THead>
              <TBody>{data.map((s) => (
                <TR key={s.id}>
                  <TD className="font-semibold">{s.code}</TD>
                  {!group && <TD>{s.group_code ? <Badge>{s.group_code}</Badge> : <span className="text-muted-foreground">—</span>}</TD>}
                  <TD>{s.name || <span className="text-muted-foreground">не задано</span>}</TD>
                  <TD>{s.aliases.join(", ") || "—"}</TD>
                  <TD>{s.events_count.toLocaleString("ru-RU")}</TD>
                  <TD>{s.flagged_count ? <Badge variant="warn">{s.flagged_count}</Badge> : 0}</TD>
                  <TD>{s.first_date ? `${fmtDate(s.first_date)} – ${fmtDate(s.last_date)}` : <span className="text-muted-foreground">нет данных</span>}</TD>
                  <TD><Badge variant={s.is_active ? "success" : "muted"}>{s.is_active ? "Активна" : "Отключена"}</Badge></TD>
                  <TD className="text-right">{canWrite && <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => open(s)} aria-label="Изменить"><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => toggle(s)}>{s.is_active ? "Отключить" : "Включить"}</Button>
                    {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(s)} aria-label="Удалить"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                  </div>}</TD>
                </TR>))}</TBody>
            </Table>
          )}
        </>
      )}

      <Dialog open={bulk} onOpenChange={setBulk}>
        <DialogContent title="Добавить станции списком" description="Коды через запятую, пробел или с новой строки. Уже существующие пропускаются.">
          <ErrorBox message={bulkErr} />
          {!bulkRes ? (
            <div className="space-y-3">
              <textarea className="h-32 w-full rounded-md border border-input p-2 font-mono text-sm uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="SNGR, YANG, TSHT…" value={bulkText} onChange={(e) => setBulkText(e.target.value)} />
              <div><Label>Добавить в группу</Label><GroupSelect value={bulkGroup} onChange={setBulkGroup} /></div>
              <div className="text-xs text-muted-foreground">Код — латинские буквы и цифры, начинается с буквы, 2–8 символов. Названия можно задать потом в таблице.</div>
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBulk(false)}>Отмена</Button><Button onClick={addBulk} disabled={!bulkText.trim()}>Добавить</Button></div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <InfoBox>Добавлено станций: <b>{bulkRes.created.length}</b>{bulkRes.created.length > 0 && ` — ${bulkRes.created.join(", ")}`}</InfoBox>
              {bulkRes.skipped.length > 0 && <div>Уже были в справочнике ({bulkRes.skipped.length}): {bulkRes.skipped.map((x) => x.code === x.station ? x.code : `${x.code} (алиас ${x.station})`).join(", ")}</div>}
              {bulkRes.invalid.length > 0 && <div className="text-red-700">Некорректные коды, не добавлены: {bulkRes.invalid.join(", ")}</div>}
              <div className="flex justify-end"><Button onClick={() => setBulk(false)}>Готово</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent title={dlg?.id ? `Станция ${dlg.code}` : "Новая станция"}>
          <ErrorBox message={err} />
          <div className="space-y-3">
            <div><Label>Код (как в бюллетене)</Label><Input value={form.code} disabled={!!dlg?.id} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div><Label>Название</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>Группа</Label><GroupSelect value={form.group} onChange={(v) => setForm({ ...form, group: v })} /></div>
            <div><Label>Алиасы кода в данных (через запятую, напр. PSKM)</Label><Input value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={() => setDlg(null)}>Отмена</Button><Button onClick={save}>Сохранить</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
