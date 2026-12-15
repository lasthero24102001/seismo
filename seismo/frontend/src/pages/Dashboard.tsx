import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorBox, InfoBox, PageHeader, Spinner, StatCard } from "@/components/common";
import { EventsTable } from "@/components/EventsTable";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useT } from "@/i18n/core";
import { api, type SeismicEvent } from "@/lib/api";
import { fmtDate, fmtDateTime, fmtInt } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

interface Dash {
  totals: { events: number; stations_with_data: number; stations_total: number; events_month: number; events_year: number; flagged: number; today: string; first_date: string | null; last_date: string | null; events_in_period: number };
  period: { date_from: string | null; date_to: string | null }; exclude_flagged: boolean;
  by_month: { month: string; count: number }[]; by_station: { station: string; count: number }[]; daily: { date: string; count: number }[];
  magnitude: { date: string; mb_avg: number | null; ml_avg: number | null; mb_max: number | null; ml_max: number | null; n: number }[];
  recent_imports: { file: string; station: string | null; rows_imported: number; rows_duplicate: number; rows_flagged: number; imported_at: string | null }[];
  recent_events: SeismicEvent[];
}

const BLUE = "#2563eb", SKY = "#38bdf8", AMBER = "#f59e0b";
const ChartCard = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><div className="h-64">{children}</div></CardContent></Card>
);

export default function Dashboard() {
  const { t: tt } = useT();
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [excl, setExcl] = useState(true);
  const { data: d, error, loading } = useAsync(() => api.get<Dash>("/dashboard", { date_from: from, date_to: to, exclude_flagged: excl }), [from, to, excl]);
  if (!d) return <>{error ? <ErrorBox message={error} /> : <Spinner />}</>;
  const t = d.totals;
  return (
    <>
      <PageHeader title={tt("dash.title")} subtitle={t.first_date ? tt("dash.dataRange", { from: fmtDate(t.first_date), to: fmtDate(t.last_date) }) : tt("dash.empty")} actions={loading ? <Spinner /> : null} />
      <ErrorBox message={error} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={tt("dash.statTotal")} value={fmtInt(t.events)} />
        <StatCard label={tt("dash.statStations")} value={`${t.stations_with_data} / ${t.stations_total}`} />
        <StatCard label={tt("dash.statMonth")} value={t.events_month} hint={tt("dash.statMonthHint", { date: fmtDate(t.today) })} />
        <StatCard label={tt("dash.statYear")} value={fmtInt(t.events_year)} />
        <StatCard label={tt("dash.statPeriod")} value={fmtInt(t.events_in_period)} />
        <StatCard label={tt("dash.statFlagged")} value={t.flagged} tone={t.flagged ? "warn" : undefined} />
      </div>
      {t.events > 0 && t.events_month === 0 && <div className="mt-3"><InfoBox>{tt("dash.noMonth", { date: fmtDate(t.last_date) })}</InfoBox></div>}

      <Card className="mt-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label>{tt("dash.periodFrom")}</Label><Input type="date" value={from || d.period.date_from || ""} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label>{tt("dash.periodTo")}</Label><Input type="date" value={to || d.period.date_to || ""} onChange={(e) => setTo(e.target.value)} /></div>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={excl} onChange={(e) => setExcl(e.target.checked)} /> {tt("dash.exclude")}</label>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title={tt("dash.chartByMonth")}>
          <ResponsiveContainer><BarChart data={d.by_month}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Bar dataKey="count" name={tt("dash.seriesEvents")} fill={BLUE} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title={tt("dash.chartByStation")}>
          <ResponsiveContainer><BarChart data={d.by_station} layout="vertical"><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" fontSize={12} /><YAxis type="category" dataKey="station" fontSize={12} width={50} /><Tooltip /><Bar dataKey="count" name={tt("dash.seriesEvents")} fill={SKY} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title={d.exclude_flagged ? tt("dash.chartMagnitudeExcl") : tt("dash.chartMagnitude")}>
          <ResponsiveContainer><LineChart data={d.magnitude.map((m) => ({ ...m, date: fmtDate(m.date).slice(0, 5) }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Legend /><Line type="monotone" dataKey="mb_avg" name={tt("dash.seriesMb")} stroke={BLUE} dot={false} strokeWidth={2} /><Line type="monotone" dataKey="ml_avg" name={tt("dash.seriesMl")} stroke={AMBER} dot={false} strokeWidth={2} /></LineChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title={tt("dash.chartDaily")}>
          <ResponsiveContainer><BarChart data={d.daily.map((x) => ({ ...x, date: fmtDate(x.date).slice(0, 5) }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Bar dataKey="count" name={tt("dash.seriesEvents")} fill={BLUE} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
        </ChartCard>
      </div>

      <h2 className="mb-2 mt-6 text-sm font-semibold">{tt("dash.recentImports")}</h2>
      <Table><THead><TR><TH>{tt("dash.colFile")}</TH><TH>{tt("dash.colStation")}</TH><TH>{tt("dash.colImported")}</TH><TH>{tt("dash.colDups")}</TH><TH>{tt("dash.colFlagged")}</TH><TH>{tt("dash.colWhen")}</TH></TR></THead>
        <TBody>{d.recent_imports.map((f, i) => <TR key={i}><TD>{f.file}</TD><TD>{f.station}</TD><TD>{f.rows_imported}</TD><TD>{f.rows_duplicate}</TD><TD>{f.rows_flagged}</TD><TD>{fmtDateTime(f.imported_at)}</TD></TR>)}
          {!d.recent_imports.length && <TR><TD colSpan={6} className="text-muted-foreground">{tt("dash.noImports")}</TD></TR>}</TBody></Table>
      <h2 className="mb-2 mt-6 text-sm font-semibold">{tt("dash.recentEvents")}</h2>
      <EventsTable events={d.recent_events} />
    </>
  );
}
