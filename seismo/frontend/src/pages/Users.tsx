import { KeyRound, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ErrorBox, PageHeader, Spinner } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useT } from "@/i18n/core";
import { api, type Role, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";

const ROLE_KEYS = { admin: "role.admin", operator: "role.operatorLong", viewer: "role.viewerLong" } as const;
const ROLES = Object.keys(ROLE_KEYS) as Role[];

export default function UsersPage() {
  const { t } = useT();
  const { user: me } = useAuth();
  const { data, error, reload } = useAsync(() => api.get<User[]>("/users"), []);
  const [dlg, setDlg] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ username: "", full_name: "", password: "", role: "viewer" as Role });

  async function create() {
    setErr(null);
    try { await api.post("/users", { ...form, full_name: form.full_name || null }); setDlg(false); setForm({ username: "", full_name: "", password: "", role: "viewer" }); reload(); } catch (e) { setErr((e as Error).message); }
  }
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); reload(); } catch (e) { alert((e as Error).message); } };
  return (
    <>
      <PageHeader title={t("users.title")} subtitle={t("users.subtitle")} actions={<Button onClick={() => { setErr(null); setDlg(true); }}><Plus className="h-4 w-4" /> {t("users.create")}</Button>} />
      <ErrorBox message={error} />
      {!data ? <Spinner /> : (
        <Table><THead><TR><TH>{t("users.colLogin")}</TH><TH>{t("users.colName")}</TH><TH>{t("users.colRole")}</TH><TH>{t("users.colStatus")}</TH><TH>{t("users.colLastLogin")}</TH><TH /></TR></THead>
          <TBody>{data.map((u) => (
            <TR key={u.id}><TD className="font-medium">{u.username}</TD><TD>{u.full_name || "—"}</TD>
              <TD><Select className="h-8 w-56" value={u.role} disabled={u.id === me?.id} onChange={(e) => act(() => api.patch(`/users/${u.id}`, { role: e.target.value }))}>{ROLES.map((r) => <option key={r} value={r}>{t(ROLE_KEYS[r])}</option>)}</Select></TD>
              <TD><Badge variant={u.is_active ? "success" : "muted"}>{u.is_active ? t("users.active") : t("users.disabled")}</Badge></TD>
              <TD>{fmtDateTime(u.last_login_at)}</TD>
              <TD className="text-right"><div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" title={t("users.resetPassword")} onClick={() => { const p = prompt(t("users.promptPassword", { name: u.username })); if (p) act(() => api.patch(`/users/${u.id}`, { password: p })); }}><KeyRound className="h-4 w-4" /></Button>
                {u.id !== me?.id && <Button variant="ghost" size="sm" onClick={() => act(() => api.patch(`/users/${u.id}`, { is_active: !u.is_active }))}>{u.is_active ? t("common.disable") : t("common.enable")}</Button>}
                {u.id !== me?.id && <Button variant="ghost" size="icon" title={t("common.delete")} onClick={() => confirm(t("users.confirmDelete", { name: u.username })) && act(() => api.del(`/users/${u.id}`))}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div></TD></TR>))}</TBody></Table>
      )}
      <Dialog open={dlg} onOpenChange={setDlg}>
        <DialogContent title={t("users.newTitle")}>
          <ErrorBox message={err} />
          <div className="space-y-3">
            <div><Label>{t("users.fLogin")}</Label><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></div>
            <div><Label>{t("users.fName")}</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div><Label>{t("users.fPassword")}</Label><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            <div><Label>{t("users.fRole")}</Label><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{t(ROLE_KEYS[r])}</option>)}</Select></div>
            <div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={() => setDlg(false)}>{t("common.cancel")}</Button><Button onClick={create}>{t("common.create")}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
