import type { Dnd5eSpell } from "@waystone/schema";
import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKind } from "../../content/api";
import type { Spell, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { CheckboxGroup, FieldGroup, int } from "./parts";
import { castingTimeText, componentsText, durationText, rangeText } from "./texts";

const SCHOOLS: Dnd5eSpell["school"][] = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"];
const CAST_UNITS = ["action", "bonus-action", "reaction", "minute", "hour"] as const;
const RANGE_KINDS = ["self", "touch", "distance", "sight", "unlimited", "special"] as const;
const DURATION_UNITS = ["instantaneous", "round", "minute", "hour", "day", "until-dispelled", "special"] as const;
const TIMED = new Set(["round", "minute", "hour", "day"]);

interface Draft {
  name: string;
  level: string;
  school: Dnd5eSpell["school"];
  classes: string[];
  castUnit: (typeof CAST_UNITS)[number];
  castAmount: string;
  trigger: string;
  ritual: boolean;
  rangeKind: (typeof RANGE_KINDS)[number];
  feet: string;
  area: string;
  verbal: boolean;
  somatic: boolean;
  material: string;
  materialCost: string;
  consumed: boolean;
  durationUnit: (typeof DURATION_UNITS)[number];
  durationAmount: string;
  concentration: boolean;
  description: string;
  higherLevels: string;
  cantripUpgrade: string;
  players: boolean;
}

export const spellDraft = (s: Spell): Draft => ({
  name: s.name,
  level: String(s.level),
  school: s.school,
  classes: s.classes,
  castUnit: s.castingTime.unit === "special" ? "action" : s.castingTime.unit,
  castAmount: String(s.castingTime.amount ?? 1),
  trigger: s.castingTime.trigger ?? "",
  ritual: s.castingTime.ritual,
  rangeKind: s.range.kind,
  feet: String(s.range.feet ?? 60),
  area: s.range.area ?? "",
  verbal: s.components.verbal,
  somatic: s.components.somatic,
  material: s.components.material ?? "",
  materialCost: s.components.materialCostGp !== undefined ? String(s.components.materialCostGp) : "",
  consumed: s.components.materialConsumed ?? false,
  durationUnit: s.duration.unit,
  durationAmount: String(s.duration.amount ?? 1),
  concentration: s.duration.concentration,
  description: s.description ?? "",
  higherLevels: s.higherLevels ?? "",
  cantripUpgrade: s.cantripUpgrade ?? "",
  players: s.visibility === "players",
});

/** The spell's structured fields and their printed text. */
export function spellFields(d: Draft): Partial<Spell> {
  const level = int(d.level);
  const amount = (text: string) => Math.max(1, int(text) || 1);
  const castingTime = {
    ritual: d.ritual,
    unit: d.castUnit,
    ...(d.castUnit === "minute" || d.castUnit === "hour" ? { amount: amount(d.castAmount) } : {}),
    ...((d.castUnit === "reaction" || d.castUnit === "bonus-action") && d.trigger.trim() ? { trigger: d.trigger.trim() } : {}),
  };
  const range = {
    kind: d.rangeKind,
    ...(d.rangeKind === "distance" ? { feet: Math.max(0, int(d.feet) || 0) } : {}),
    ...(d.rangeKind === "self" && d.area.trim() ? { area: d.area.trim() } : {}),
  };
  const material = d.material.trim() || null;
  const cost = int(d.materialCost);
  const components = {
    verbal: d.verbal,
    somatic: d.somatic,
    material,
    ...(material && cost >= 0 ? { materialCostGp: cost } : {}),
    ...(material && d.consumed ? { materialConsumed: true } : {}),
  };
  const timed = TIMED.has(d.durationUnit);
  const duration = {
    concentration: timed && d.concentration,
    unit: d.durationUnit,
    ...(timed ? { amount: amount(d.durationAmount) } : {}),
    ...(timed && d.concentration ? { upTo: true } : {}),
  };
  return {
    name: d.name.trim(),
    level,
    school: d.school,
    classes: d.classes,
    castingTime: { text: castingTimeText(castingTime), ...castingTime },
    range: { text: rangeText(range), ...range },
    components: { text: componentsText(components), ...components },
    duration: { text: durationText(duration), ...duration },
    description: d.description,
    higherLevels: level > 0 ? d.higherLevels : "",
    cantripUpgrade: level === 0 ? d.cantripUpgrade : "",
    visibility: d.players ? "players" : "dm",
  };
}

export function SpellForm({ entry, onClose }: { entry: StoredEntry<"spells">; onClose: () => void }) {
  const { t } = useTranslation();
  const classes = useKind("classes");
  const [d, setDraft] = useState(() => spellDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const classNames = classes.status === "ready" ? [...classes.value.values()].map((c) => c.name).sort() : [];
  const fields = spellFields(d);
  const changes = diff<Spell>(entry.data, fields);
  const invalid = !d.name.trim() || !d.description.trim() || (d.rangeKind === "distance" && !(int(d.feet) >= 0));
  const level = int(d.level);

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("homebrew.spells.level")}
          value={d.level}
          onChange={(e) => set("level", e.target.value)}
          options={Array.from({ length: 10 }, (_, n) => ({ value: String(n), label: n ? t("homebrew.spells.levelN", { level: n }) : t("homebrew.spells.cantrip") }))}
        />
        <Select label={t("homebrew.spells.school")} value={d.school} onChange={(e) => set("school", e.target.value as Draft["school"])} options={SCHOOLS.map((s) => ({ value: s, label: s }))} />
      </div>
      <CheckboxGroup legend={t("homebrew.spells.classes")} options={classNames} selected={d.classes} onChange={(v) => set("classes", v)} columns={4} />

      <FieldGroup title={t("homebrew.spells.castingTime")}>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Select
            label={t("homebrew.spells.castUnit")}
            value={d.castUnit}
            onChange={(e) => set("castUnit", e.target.value as Draft["castUnit"])}
            options={CAST_UNITS.map((u) => ({ value: u, label: t(`homebrew.spells.castUnits.${u}`) }))}
          />
          {(d.castUnit === "minute" || d.castUnit === "hour") && (
            <TextField label={t("homebrew.spells.amount")} type="number" min={1} value={d.castAmount} onChange={(e) => set("castAmount", e.target.value)} />
          )}
        </div>
        {(d.castUnit === "reaction" || d.castUnit === "bonus-action") && (
          <TextField label={t("homebrew.spells.trigger")} hint={t("homebrew.spells.triggerHint")} placeholder="when you take damage" value={d.trigger} onChange={(e) => set("trigger", e.target.value)} />
        )}
        <Checkbox label={t("homebrew.spells.ritual")} checked={d.ritual} onChange={(e) => set("ritual", e.target.checked)} />
      </FieldGroup>

      <FieldGroup title={t("homebrew.spells.range")}>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Select
            label={t("homebrew.spells.rangeKind")}
            value={d.rangeKind}
            onChange={(e) => set("rangeKind", e.target.value as Draft["rangeKind"])}
            options={RANGE_KINDS.map((k) => ({ value: k, label: t(`homebrew.spells.rangeKinds.${k}`) }))}
          />
          {d.rangeKind === "distance" && <TextField label={t("homebrew.spells.feet")} type="number" min={0} step={5} value={d.feet} onChange={(e) => set("feet", e.target.value)} />}
        </div>
        {d.rangeKind === "self" && <TextField label={t("homebrew.spells.area")} placeholder="15-foot Cone" value={d.area} onChange={(e) => set("area", e.target.value)} />}
      </FieldGroup>

      <FieldGroup title={t("homebrew.spells.components")}>
        <div className="flex flex-wrap gap-6">
          <Checkbox label={t("homebrew.spells.verbal")} checked={d.verbal} onChange={(e) => set("verbal", e.target.checked)} />
          <Checkbox label={t("homebrew.spells.somatic")} checked={d.somatic} onChange={(e) => set("somatic", e.target.checked)} />
        </div>
        <TextField label={t("homebrew.spells.material")} hint={t("homebrew.spells.materialHint")} placeholder="a pinch of sulfur" value={d.material} onChange={(e) => set("material", e.target.value)} />
        {d.material.trim() && (
          <div className="flex flex-wrap items-end gap-6">
            <TextField className="w-48" label={t("homebrew.spells.materialCost")} type="number" min={0} value={d.materialCost} onChange={(e) => set("materialCost", e.target.value)} />
            <Checkbox label={t("homebrew.spells.consumed")} checked={d.consumed} onChange={(e) => set("consumed", e.target.checked)} />
          </div>
        )}
      </FieldGroup>

      <FieldGroup title={t("homebrew.spells.duration")}>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Select
            label={t("homebrew.spells.durationUnit")}
            value={d.durationUnit}
            onChange={(e) => set("durationUnit", e.target.value as Draft["durationUnit"])}
            options={DURATION_UNITS.map((u) => ({ value: u, label: t(`homebrew.spells.durationUnits.${u}`) }))}
          />
          {TIMED.has(d.durationUnit) && <TextField label={t("homebrew.spells.amount")} type="number" min={1} value={d.durationAmount} onChange={(e) => set("durationAmount", e.target.value)} />}
        </div>
        {TIMED.has(d.durationUnit) && <Checkbox label={t("homebrew.spells.concentration")} checked={d.concentration} onChange={(e) => set("concentration", e.target.checked)} />}
      </FieldGroup>

      <p className="text-sm text-muted">
        {t("homebrew.spells.preview", { time: fields.castingTime?.text, range: fields.range?.text, components: fields.components?.text, duration: fields.duration?.text })}
      </p>

      <TextArea
        label={t("homebrew.spells.description")}
        hint={t("fields.descriptionHint")}
        value={d.description}
        onChange={(e) => set("description", e.target.value)}
        rows={8}
        required
        error={!d.description.trim() ? t("homebrew.spells.descriptionNeeded") : undefined}
      />
      {level > 0 ? (
        <TextArea label={t("homebrew.spells.higherLevels")} value={d.higherLevels} onChange={(e) => set("higherLevels", e.target.value)} rows={3} />
      ) : (
        <TextArea label={t("homebrew.spells.cantripUpgrade")} value={d.cantripUpgrade} onChange={(e) => set("cantripUpgrade", e.target.value)} rows={3} />
      )}
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
