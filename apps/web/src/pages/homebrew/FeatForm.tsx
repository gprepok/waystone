import type { FeatRules, SkillId } from "@waystone/schema";
import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { SKILLS } from "@waystone/system-dnd5e-2024";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Feat, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { Section } from "../common";
import { CheckboxGroup, FieldGroup, int } from "./parts";
import { signed } from "./texts";

const CATEGORIES: Feat["category"][] = ["Origin", "General", "Fighting Style", "Epic Boon"];
const SKILL_IDS = SKILLS.map((s) => s.id);
/** What each category usually requires, as the SRD prints it. */
const PREREQUISITES: Partial<Record<Feat["category"], string>> = { General: "Level 4+", "Fighting Style": "Fighting Style Feature", "Epic Boon": "Level 19+" };

interface Draft {
  name: string;
  category: Feat["category"];
  prerequisite: string;
  description: string;
  repeatable: boolean;
  skills: { on: boolean; count: string; options: SkillId[] };
  initiative: boolean;
  hitPointsPerLevel: string;
  armoredAcBonus: string;
  rangedAttackBonus: string;
  players: boolean;
}

export function featDraft(f: Feat): Draft {
  return {
    name: f.name,
    category: f.category,
    prerequisite: f.prerequisite ?? "",
    description: f.description ?? "",
    repeatable: f.repeatable,
    skills: f.rules?.skills ? { on: true, count: String(f.rules.skills.count), options: f.rules.skills.options } : { on: false, count: "1", options: [] },
    initiative: f.rules?.initiativeAddsProficiency ?? false,
    hitPointsPerLevel: f.rules?.hitPointsPerLevel ? String(f.rules.hitPointsPerLevel) : "",
    armoredAcBonus: f.rules?.armoredAcBonus ? String(f.rules.armoredAcBonus) : "",
    rangedAttackBonus: f.rules?.rangedAttackBonus ? String(f.rules.rangedAttackBonus) : "",
    players: f.visibility === "players",
  };
}

function rulesOf(d: Draft): FeatRules | undefined {
  const count = int(d.skills.count);
  const n = (text: string) => Math.min(10, int(text)) || 0;
  const rules: FeatRules = {
    ...(d.skills.on && d.skills.options.length && count >= 1
      ? { skills: { count: Math.min(count, d.skills.options.length), options: d.skills.options as [SkillId, ...SkillId[]] } }
      : {}),
    ...(d.initiative ? { initiativeAddsProficiency: true } : {}),
    ...(n(d.hitPointsPerLevel) > 0 ? { hitPointsPerLevel: n(d.hitPointsPerLevel) } : {}),
    ...(n(d.armoredAcBonus) > 0 ? { armoredAcBonus: Math.min(5, n(d.armoredAcBonus)) } : {}),
    ...(n(d.rangedAttackBonus) > 0 ? { rangedAttackBonus: Math.min(5, n(d.rangedAttackBonus)) } : {}),
  };
  return Object.keys(rules).length ? rules : undefined;
}

export function featFields(d: Draft): Partial<Feat> {
  return {
    name: d.name.trim(),
    category: d.category,
    prerequisite: d.prerequisite.trim(),
    description: d.description,
    repeatable: d.repeatable,
    repeatableText: d.repeatable ? "You can take this feat more than once." : "",
    rules: rulesOf(d),
    visibility: d.players ? "players" : "dm",
  };
}

export function FeatForm({ entry, onClose }: { entry: StoredEntry<"feats">; onClose: () => void }) {
  const { t } = useTranslation();
  const [d, setDraft] = useState(() => featDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const changes = diff<Feat>(entry.data, featFields(d));
  const invalid = !d.name.trim() || (d.skills.on && !d.skills.options.length);

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("homebrew.feats.category")}
          value={d.category}
          onChange={(e) => {
            const category = e.target.value as Draft["category"];
            // Offer the category's usual prerequisite, unless one was written already.
            setDraft((x) => ({ ...x, category, prerequisite: x.prerequisite && !Object.values(PREREQUISITES).includes(x.prerequisite) ? x.prerequisite : (PREREQUISITES[category] ?? "") }));
          }}
          options={CATEGORIES.map((c) => ({ value: c, label: t(`homebrew.feats.categories.${c}`) }))}
        />
        <TextField label={t("homebrew.feats.prerequisite")} hint={t("homebrew.feats.prerequisiteHint")} placeholder="Level 4+, Strength 13+" value={d.prerequisite} onChange={(e) => set("prerequisite", e.target.value)} />
      </div>
      <TextArea label={t("homebrew.feats.description")} hint={t("homebrew.feats.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={8} />
      <Checkbox label={t("homebrew.feats.repeatable")} checked={d.repeatable} onChange={(e) => set("repeatable", e.target.checked)} />

      <FieldGroup title={t("homebrew.feats.rules")} hint={t("homebrew.feats.rulesHint")}>
        <Checkbox label={t("homebrew.feats.grantsSkills")} checked={d.skills.on} onChange={(e) => set("skills", { ...d.skills, on: e.target.checked })} />
        {d.skills.on && (
          <>
            <TextField className="w-40" label={t("homebrew.species.howMany")} type="number" min={1} max={18} value={d.skills.count} onChange={(e) => set("skills", { ...d.skills, count: e.target.value })} />
            <Checkbox
              label={t("homebrew.species.anySkill")}
              checked={d.skills.options.length === SKILL_IDS.length}
              onChange={(e) => set("skills", { ...d.skills, options: e.target.checked ? SKILL_IDS : [] })}
            />
            <CheckboxGroup legend={t("homebrew.species.skillOptions")} options={SKILL_IDS} selected={d.skills.options} onChange={(v) => set("skills", { ...d.skills, options: v })} label={(s) => t(`dnd5e.skills.${s}`)} />
          </>
        )}
        <Checkbox label={t("homebrew.feats.initiative")} checked={d.initiative} onChange={(e) => set("initiative", e.target.checked)} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t("homebrew.feats.hitPointsPerLevel")} type="number" min={0} max={10} value={d.hitPointsPerLevel} onChange={(e) => set("hitPointsPerLevel", e.target.value)} />
          <TextField label={t("homebrew.feats.armoredAcBonus")} type="number" min={0} max={5} value={d.armoredAcBonus} onChange={(e) => set("armoredAcBonus", e.target.value)} />
          <TextField label={t("homebrew.feats.rangedAttackBonus")} type="number" min={0} max={5} value={d.rangedAttackBonus} onChange={(e) => set("rangedAttackBonus", e.target.value)} />
        </div>
        <p className="text-sm text-muted">{t("homebrew.feats.increasesNote")}</p>
      </FieldGroup>
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}

/** What the feat does in the builder and on the sheet, in words. */
export function FeatSummary({ entry }: { entry: Feat }) {
  const { t } = useTranslation();
  const r = entry.rules;
  const lines = [
    r?.skills &&
      t("homebrew.feats.summary.skills", {
        count: r.skills.count,
        options: r.skills.options.length === SKILL_IDS.length ? t("homebrew.species.anySkill") : r.skills.options.map((o) => t(`dnd5e.skills.${o}`)).join(", "),
      }),
    r?.initiativeAddsProficiency && t("homebrew.feats.summary.initiative"),
    r?.hitPointsPerLevel && t("homebrew.feats.summary.hitPoints", { count: r.hitPointsPerLevel }),
    r?.armoredAcBonus && t("homebrew.feats.summary.armoredAc", { bonus: signed(r.armoredAcBonus) }),
    r?.rangedAttackBonus && t("homebrew.feats.summary.ranged", { bonus: signed(r.rangedAttackBonus) }),
  ].filter(Boolean) as string[];
  return (
    <Section title={t("homebrew.feats.rules")}>
      {lines.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-muted">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p className="text-faint">{t("homebrew.feats.noRules")}</p>
      )}
    </Section>
  );
}
