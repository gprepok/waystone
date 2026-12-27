import type { CharacterDetails, Dnd5eCharacterBuild, SkillId } from "@waystone/schema";
import { Banner, Checkbox, cn } from "@waystone/ui";
import type { Ability, CharacterSheet, Issue, Rules, Value } from "@waystone/system-dnd5e-2024";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { StoredCampaign } from "../../../data/worlds";

export interface Draft {
  name: string;
  playerId: string;
  visibility: "dm" | "players";
  build: Dnd5eCharacterBuild;
  details: CharacterDetails;
}

export interface StepProps {
  draft: Draft;
  setBuild: (update: (build: Dnd5eCharacterBuild) => Dnd5eCharacterBuild) => void;
  setDraft: (update: (draft: Draft) => Draft) => void;
  rules: Rules;
  sheet: CharacterSheet;
  campaign?: StoredCampaign;
}

export function useLabels() {
  const { t } = useTranslation();
  return {
    ability: (a: Ability) => t(`dnd5e.abilities.${a}`),
    abilityShort: (a: Ability) => t(`dnd5e.abilitiesShort.${a}`),
    skill: (s: SkillId) => t(`dnd5e.skills.${s}`),
  };
}

export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** A step's heading and intro. */
export function StepHeader({ title, intro }: { title: ReactNode; intro?: ReactNode }) {
  return (
    <header className="grid gap-1">
      <h2 className="font-display text-2xl text-ink">{title}</h2>
      {intro && <p className="max-w-[65ch] text-muted">{intro}</p>}
    </header>
  );
}

/** A titled group of fields within a step. */
export function Block({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-line bg-surface/60 p-4">
      <legend className="px-1 font-display text-lg text-arcane-ink">{title}</legend>
      {hint && <p className="-mt-1 text-sm text-muted">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** Pick up to `max` of `options` (checkboxes; the rest disable once the limit is reached). */
export function PickMany<T extends string>({
  options,
  selected,
  max,
  onChange,
  label,
  locked = [],
  columns = 3,
}: {
  options: T[];
  selected: T[];
  max: number;
  onChange: (selected: T[]) => void;
  label: (option: T) => ReactNode;
  /** Options already granted elsewhere: shown checked and fixed. */
  locked?: T[];
  columns?: number;
}) {
  const { t } = useTranslation();
  const full = selected.length >= max;
  return (
    <div className="grid gap-2">
      <p className={cn("text-sm", selected.length === max ? "text-success" : "text-muted")}>
        {t("builder.chosen", { count: selected.length, max })}
      </p>
      <div className={cn("grid gap-2", columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {options.map((o) => {
          const isLocked = locked.includes(o);
          const checked = isLocked || selected.includes(o);
          return (
            <Checkbox
              key={o}
              label={label(o)}
              hint={isLocked ? t("builder.alreadyProficient") : undefined}
              checked={checked}
              disabled={isLocked || (!checked && full)}
              onChange={(e) => onChange(e.target.checked ? [...selected, o] : selected.filter((s) => s !== o))}
            />
          );
        })}
      </div>
    </div>
  );
}

/** A calculated number with its parts in the tooltip-free, always-visible form the sheet uses. */
export function useExplain(): (value: Value) => string {
  const { t } = useTranslation();
  const labels = useLabels();
  return (value) =>
    value.parts
      .map((p) => {
        const s = p.source;
        const name =
          s.type === "ability"
            ? labels.abilityShort(s.ability)
            : s.type === "proficiency"
              ? t(s.multiplier === 2 ? "sheet.parts.expertise" : "sheet.parts.proficiency")
              : s.type === "base"
                ? t("sheet.parts.base")
                : s.type === "minimum"
                  ? t("sheet.parts.minimum")
                  : s.type === "feature" || s.type === "condition"
                    ? s.name
                    : (KEY_NAMES.get(s.key) ?? s.key.slice(s.key.lastIndexOf(":") + 1));
        return `${signed(p.amount)} ${name}`;
      })
      .join(", ");
}

/** Content names for explanations, filled from the rules when they load. */
export const KEY_NAMES = new Map<string, string>();

let remembered: Rules | null = null;

/** Refilled whenever the rules change, e.g. when homebrew is added or renamed. */
export function rememberNames(rules: Rules): void {
  if (remembered === rules) return;
  remembered = rules;
  for (const map of [rules.classes, rules.subclasses, rules.species, rules.backgrounds, rules.feats, rules.items, rules.magicItems, rules.spells]) {
    for (const [key, entry] of map) KEY_NAMES.set(key, entry.name);
  }
}

/** The build's rule problems, in words. */
export function IssueList({ issues }: { issues: Issue[] }) {
  const { t } = useTranslation();
  const labels = useLabels();
  if (issues.length === 0) return null;
  return (
    <Banner tone="warning" icon={<TriangleAlert />} title={t("builder.issuesTitle", { count: issues.length })}>
      <ul className="grid list-disc gap-1 pl-5">
        {issues.map((issue, i) => {
          const p = issue.params ?? {};
          const params = {
            ...p,
            ...(typeof p.skill === "string" ? { skill: labels.skill(p.skill as SkillId) } : {}),
            ...(typeof p.item === "string" ? { item: KEY_NAMES.get(p.item) ?? p.item } : {}),
            ...(typeof p.key === "string" ? { key: KEY_NAMES.get(p.key) ?? p.key } : {}),
            ...(typeof p.spell === "string" ? { spell: KEY_NAMES.get(p.spell) ?? p.spell } : {}),
          };
          return <li key={i}>{t(`builder.issues.${issue.code}`, params)}</li>;
        })}
      </ul>
    </Banner>
  );
}
