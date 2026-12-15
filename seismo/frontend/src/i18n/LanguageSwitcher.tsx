import { Globe } from "lucide-react";
import { LANGS, setLang, tr, useLang, type Lang } from "./core";

const LABEL: Record<Lang, string> = { ru: "RU", uz: "UZ" };

/** Переключатель языка (RU | UZ). Выбор запоминается в браузере. */
export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const lang = useLang();
  return (
    <div role="group" aria-label={tr("lang.label")} className={`inline-flex items-center gap-1.5 ${className}`}>
      <Globe className="h-4 w-4 text-muted-foreground" aria-hidden />
      <div className="inline-flex overflow-hidden rounded-md border bg-white text-xs font-semibold">
        {LANGS.map((l) => (
          <button key={l} type="button" lang={l} aria-pressed={lang === l} title={tr(`lang.${l}`)} onClick={() => setLang(l)}
            className={`px-2.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${lang === l ? "bg-primary text-white" : "text-slate-600 hover:bg-muted"}`}>
            {LABEL[l]}
          </button>
        ))}
      </div>
    </div>
  );
}
