import { Activity, BarChart3, Database, FileSpreadsheet, LayoutDashboard, LogOut, Menu, Radio, Settings, Upload, Users, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import LanguageSwitcher from "@/i18n/LanguageSwitcher";
import { useT } from "@/i18n/core";
import { useAuth } from "@/lib/auth";
import { Button } from "./ui/button";

export default function Layout() {
  const { user, logout, isAdmin } = useAuth();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const items = [
    { to: "/", label: t("nav.dashboard"), icon: LayoutDashboard, end: true },
    { to: "/events", label: t("nav.events"), icon: Database },
    { to: "/stations", label: t("nav.stations"), icon: Radio },
    { to: "/import", label: t("nav.import"), icon: Upload },
    { to: "/reports", label: t("nav.reports"), icon: FileSpreadsheet },
    ...(isAdmin ? [{ to: "/users", label: t("nav.users"), icon: Users }] : []),
    { to: "/settings", label: t("nav.settings"), icon: Settings },
  ];
  return (
    <div className="min-h-screen lg:flex">
      <aside className={`${open ? "block" : "hidden"} fixed inset-0 z-40 bg-white lg:static lg:block lg:w-64 lg:shrink-0 lg:border-r`}>
        <div className="flex h-14 items-center justify-between border-b px-5">
          <div className="flex items-center gap-2 font-semibold text-primary"><Activity className="h-5 w-5" /> Seismo</div>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
        </div>
        <nav className="space-y-1 p-3">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${isActive ? "bg-accent text-accent-foreground" : "text-slate-600 hover:bg-muted"}`}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex h-14 items-center justify-between border-b bg-white px-4 lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label={t("common.menu")}><Menu className="h-5 w-5" /></Button>
          <div className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex"><BarChart3 className="h-4 w-4" /> {t("app.subtitle")}</div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <div className="text-right text-sm leading-tight">
              <div className="font-medium">{user?.full_name || user?.username}</div>
              <div className="text-xs text-muted-foreground">{user && t(`role.${user.role}`)}</div>
            </div>
            <Button variant="outline" size="sm" onClick={logout}><LogOut className="h-4 w-4" /> {t("common.logout")}</Button>
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] p-4 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
