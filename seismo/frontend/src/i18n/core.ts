import { useSyncExternalStore } from "react";
import { ru, type Key } from "./ru";
import { uz } from "./uz";

export type Lang = "ru" | "uz";
export const LANGS: readonly Lang[] = ["ru", "uz"];
export type { Key };

/** Ключи множественных чисел без суффикса: «plural.station» ← plural.station_other */
export type PluralBase = { [K in Key]: K extends `${infer B}_other` ? B : never }[Key];

const DICTS: Record<Lang, Record<Key, string>> = { ru, uz };
const LOCALES: Record<Lang, string> = { ru: "ru-RU", uz: "uz-UZ" };
const STORAGE_KEY = "seismo.lang";

function initial(): Lang {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s === "ru" || s === "uz") return s;
  } catch { /* хранилище недоступно (режим приватности) — работаем без сохранения */ }
  return "ru";
}

let current: Lang = initial();
const listeners = new Set<() => void>();

function apply(l: Lang) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = l;                 // для скринридеров, переноса слов, проверки орфографии
  document.title = DICTS[l]["app.title"];
}
apply(current);

export const getLang = () => current;
export const locale = () => LOCALES[current];

export function setLang(l: Lang) {
  if (l === current) return;
  current = l;
  try { localStorage.setItem(STORAGE_KEY, l); } catch { /* см. выше */ }
  apply(l);
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

type Params = Record<string, string | number>;
const fill = (s: string, p?: Params) => (p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s);

/** Перевод по ключу с подстановкой {параметров}. Работает и вне React (api.ts, format.ts). */
export const tr = (key: Key, params?: Params): string => fill(DICTS[current][key] ?? ru[key], params);

/** Слово в нужной форме для числа: tn("plural.station", 3) → «станции» / «stansiya». */
export function tn(base: PluralBase, count: number, params?: Params): string {
  const cat = new Intl.PluralRules(locale()).select(count);
  const d = DICTS[current];
  const k = (`${base}_${cat}` in d ? `${base}_${cat}` : `${base}_other`) as Key;
  return fill(d[k], { count, ...params });
}

/** Хук: подписывает компонент на смену языка (перерисовка при переключении). */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}
export function useT() {
  const lang = useLang();
  return { t: tr, tn, lang, locale: LOCALES[lang] };
}
