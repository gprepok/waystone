import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchHealth, type HealthResponse } from "./api";
import { SUPPORTED_LANGUAGES, setLanguage, type SupportedLanguage } from "./i18n";

type ServerState =
  | { kind: "checking" }
  | { kind: "online"; health: HealthResponse }
  | { kind: "offline" };

export function App() {
  const { t } = useTranslation();
  const [server, setServer] = useState<ServerState>({ kind: "checking" });
  const [lang, setLang] = useState<SupportedLanguage>("en");

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal)
      .then((health) => setServer({ kind: "online", health }))
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) {
          console.error(err);
          setServer({ kind: "offline" });
        }
      });
    return () => ctrl.abort();
  }, []);

  const onLanguageChange = (next: SupportedLanguage) => {
    setLang(next);
    setLanguage(next);
  };

  return (
    <div className="relative flex min-h-full flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--color-arcane)_25%,transparent),transparent_60%),radial-gradient(ellipse_at_bottom,color-mix(in_oklch,var(--color-ember)_15%,transparent),transparent_55%)]"
      />

      <main className="relative w-full max-w-xl text-center">
        <h1 className="font-display text-6xl tracking-wide text-parchment drop-shadow-[0_0_24px_var(--color-arcane)]">
          {t("app.name")}
        </h1>
        <p className="mt-3 text-lg text-parchment/70">{t("app.tagline")}</p>

        <section className="mt-12 rounded-2xl border border-white/10 bg-ink-900/70 p-6 text-left shadow-2xl backdrop-blur">
          <h2 className="font-display text-xl text-ember">{t("phase0.title")}</h2>
          <p className="mt-2 text-parchment/80">{t("phase0.body")}</p>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <ServerStatus state={server} />

            <label className="flex items-center gap-2 text-sm text-parchment/70">
              {t("language.label")}
              <select
                className="rounded-md border border-white/15 bg-ink-800 px-2 py-1 text-parchment"
                value={lang}
                onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {t(`language.${code}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
      </main>
    </div>
  );
}

function ServerStatus({ state }: { state: ServerState }) {
  const { t } = useTranslation();
  const [dot, label] =
    state.kind === "online"
      ? [
          "bg-emerald-400 shadow-[0_0_10px] shadow-emerald-400",
          t("server.online", { version: state.health.version }),
        ]
      : state.kind === "offline"
        ? ["bg-red-500", t("server.offline")]
        : ["bg-amber-400 animate-pulse", t("server.checking")];

  return (
    <p role="status" className="flex items-center gap-2 text-sm">
      <span className={`size-2.5 rounded-full ${dot}`} />
      {label}
    </p>
  );
}
