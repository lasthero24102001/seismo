import { locale, tr, type Key } from "@/i18n/core";

export const fmtDate = (d?: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "—");
export const fmtTime = (t?: string | null) => (t ? t.replace(".", ",") : "—");
export const fmtInt = (v: number) => v.toLocaleString(locale());
export const fmtNum = (v: number | null | undefined, digits: number) =>
  v === null || v === undefined ? "—" : v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const fmtDateTime = (s?: string | null) => {
  if (!s) return "—";
  const d = new Date(s), p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;   // один формат для обоих языков
};
export const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} ${tr("common.unitMB")}` : `${Math.max(1, Math.round(b / 1024))} ${tr("common.unitKB")}`);

const REASONS = new Set(["ocr", "station_mismatch", "near_duplicate", "time_order", "sp_mismatch", "mag_range", "amp_range", "vel_range", "vpvs_range", "dist_range", "date_outlier", "date_future", "date_time_order", "manual"]);
const FIELDS = new Set(["no", "p_phase", "s_phase", "p_time", "s_time", "origin_time", "s_minus_p", "r_km", "amp_p", "amp_s", "mb", "ml", "ep_vp", "ep_vs", "ep_vp_vs"]);

/** Текст причины пометки записи по её коду (parse:p_time, missing:mb, ocr …) на текущем языке. */
export function reasonText(code: string): string {
  if (REASONS.has(code)) return tr(`reason.${code}` as Key);
  const [kind, field] = code.split(":");
  const f = FIELDS.has(field) ? tr(`fieldShort.${field}` as Key) : field;
  if (kind === "parse" || kind === "excel_error" || kind === "missing") return tr(`reason.${kind}` as Key, { field: f });
  return code;
}
export const isoToday = () => new Date().toISOString().slice(0, 10);
