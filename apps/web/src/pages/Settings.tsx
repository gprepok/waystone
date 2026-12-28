import { Card, cn, getEffectsLevel } from "@waystone/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGUAGES, type SupportedLanguage, setLanguage } from "../i18n";
import { updatePreferences, usePreferences } from "../preferences";
import { BackupsCard } from "./Backups";

interface Option<T extends string> {
  value: T;
  label: string;
}

/** A row of mutually exclusive choices (radio group styled as segments). */
function Segmented<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="grid gap-2" aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className="mb-2 text-sm font-medium text-ink">{label}</legend>
      <div className="inline-flex w-fit flex-wrap gap-1 rounded-md border border-line bg-night p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "cursor-pointer rounded-sm px-3 py-1.5 text-sm transition-colors duration-(--dur-fast) has-focus-visible:outline-2 has-focus-visible:outline-arcane",
              o.value === value ? "bg-raised text-ink shadow-glow-sm" : "text-muted hover:text-ink",
            )}
          >
            <input
              type="radio"
              name={id}
              value={o.value}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="max-w-[65ch] text-sm text-muted">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const [lang, setLang] = useState<SupportedLanguage>("en");

  return (
    <section className="grid gap-6">
      <h1 className="text-4xl text-ink">{t("settings.title")}</h1>
      <Card className="grid gap-6">
        <h2 className="text-xl text-muted">{t("settings.appearance")}</h2>
        <Segmented
          label={t("settings.density")}
          hint={t("settings.densityHint")}
          value={prefs.density}
          onChange={(density) => updatePreferences({ density })}
          options={[
            { value: "comfortable", label: t("settings.densityComfortable") },
            { value: "compact", label: t("settings.densityCompact") },
          ]}
        />
        <Segmented
          label={t("settings.effects")}
          hint={t("settings.effectsHint")}
          value={prefs.effects ?? getEffectsLevel()}
          onChange={(effects) => updatePreferences({ effects })}
          options={[
            { value: "full", label: t("settings.effectsFull") },
            { value: "reduced", label: t("settings.effectsReduced") },
            { value: "off", label: t("settings.effectsOff") },
          ]}
        />
        <Segmented
          label={t("settings.language")}
          value={lang}
          onChange={(next) => {
            setLang(next);
            setLanguage(next);
          }}
          options={SUPPORTED_LANGUAGES.map((code) => ({
            value: code,
            label: t(`settings.languages.${code}`),
          }))}
        />
      </Card>
      <BackupsCard />
    </section>
  );
}
