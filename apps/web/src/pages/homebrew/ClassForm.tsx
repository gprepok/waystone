import type { Dnd5eClass } from "@waystone/schema";
import { Button, Card, Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { ABILITIES } from "@waystone/system-dnd5e-2024";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKind } from "../../content/api";
import type { Class, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { CheckboxGroup, FieldGroup } from "./parts";
import { CASTER_MODELS, type ClassDraft, type ClassFeatureDraft, SKILL_NAMES, classDraft, classFields } from "./classParts";
import { ABILITY_NAMES, ARMOR_KINDS, type ExtraColumn } from "./classTexts";

const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);
const abilityId = (name: string) => name.slice(0, 3).toLowerCase() as (typeof ABILITIES)[number];

/** Features gained at levels: a class's or a subclass's. */
export function FeaturesEditor({ features, onChange, levels = LEVELS }: { features: ClassFeatureDraft[]; onChange: (f: ClassFeatureDraft[]) => void; levels?: number[] }) {
  const { t } = useTranslation();
  const update = (i: number, patch: Partial<ClassFeatureDraft>) => onChange(features.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="grid gap-3">
      {features.map((f, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: features have no id; they are edited in place by position
        <Card key={i} className="grid gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <Select
              className="w-28"
              label={t("homebrew.classes.featureLevel", { n: i + 1 })}
              value={String(f.level)}
              onChange={(e) => update(i, { level: Number(e.target.value) })}
              options={[...new Set([...levels, f.level])].sort((a, b) => a - b).map((l) => ({ value: String(l), label: String(l) }))}
            />
            <TextField className="min-w-48 flex-1" label={t("homebrew.classes.featureName", { n: i + 1 })} value={f.name} onChange={(e) => update(i, { name: e.target.value })} required />
            <Button variant="ghost" aria-label={t("homebrew.classes.removeFeature", { n: i + 1 })} onClick={() => onChange(features.filter((_, j) => j !== i))}>
              <X />
            </Button>
          </div>
          <TextArea label={t("homebrew.classes.featureText", { n: i + 1 })} value={f.description} onChange={(e) => update(i, { description: e.target.value })} rows={3} />
        </Card>
      ))}
      <Button size="sm" className="w-fit" onClick={() => onChange([...features, { level: features.at(-1)?.level ?? levels[0] ?? 1, name: "", description: "" }])}>
        <Plus />
        {t("homebrew.classes.addFeature")}
      </Button>
    </div>
  );
}

/** The class's own table columns (resources), one value per level. */
function ColumnsEditor({ columns, onChange }: { columns: ExtraColumn[]; onChange: (c: ExtraColumn[]) => void }) {
  const { t } = useTranslation();
  const setValue = (ci: number, level: number, value: string) =>
    onChange(columns.map((c, j) => (j === ci ? { ...c, values: c.values.map((v, k) => (k === level ? value : v)) } : c)));
  return (
    <div className="grid gap-3">
      {columns.length > 0 && (
        <div className="max-w-full overflow-x-auto rounded-lg border border-line">
          <table className="text-left text-sm">
            <thead className="bg-raised/70 text-muted">
              <tr>
                <th scope="col" className="px-2 py-2">{t("homebrew.classes.level")}</th>
                {columns.map((c, ci) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns are edited in place by position
                  <th key={ci} scope="col" className="px-2 py-2">
                    <div className="flex items-end gap-1">
                      <TextField className="w-32" label={t("homebrew.classes.columnName", { n: ci + 1 })} value={c.name} onChange={(e) => onChange(columns.map((x, j) => (j === ci ? { ...x, name: e.target.value } : x)))} />
                      <Button variant="ghost" size="icon" aria-label={t("homebrew.classes.removeColumn", { n: ci + 1 })} onClick={() => onChange(columns.filter((_, j) => j !== ci))}>
                        <X />
                      </Button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LEVELS.map((level, li) => (
                <tr key={level} className="border-t border-line">
                  <th scope="row" className="px-2 py-1 font-mono text-muted">{level}</th>
                  {columns.map((c, ci) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns are edited in place by position
                    <td key={ci} className="px-2 py-1">
                      <input
                        aria-label={t("homebrew.classes.cell", { column: c.name || ci + 1, level })}
                        className="h-8 w-32 rounded-sm border border-line bg-night px-2 text-ink"
                        value={c.values[li] === "—" ? "" : (c.values[li] ?? "")}
                        placeholder="—"
                        onChange={(e) => setValue(ci, li, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Button size="sm" className="w-fit" onClick={() => onChange([...columns, { name: "", values: LEVELS.map(() => "—") }])}>
        <Plus />
        {t("homebrew.classes.addColumn")}
      </Button>
    </div>
  );
}

export function ClassForm({ entry, onClose }: { entry: StoredEntry<"classes">; onClose: () => void }) {
  const { t } = useTranslation();
  const classes = useKind("classes");
  const [d, setDraft] = useState(() => classDraft(entry.data));
  const set = <K extends keyof ClassDraft>(key: K, value: ClassDraft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const srd = classes.status === "ready" ? ([...classes.value.values()].filter((c) => c.source?.pack === "srd-5.2") as unknown as Dnd5eClass[]) : [];
  const fields = classFields(d, entry.data, srd);
  const changes = diff<Class>(entry.data, fields);
  const problems = [
    !d.name.trim() && "name",
    !d.primary.length && "primary",
    d.saves.length !== 2 && "saves",
    !d.skillOptions.length && "skills",
    d.extra.some((c) => !c.name.trim()) && "columnName",
    d.features.some((f) => !f.name.trim()) && "featureName",
    d.castingFrom && d.castingFrom !== "keep" && !srd.length && "loading",
  ].filter(Boolean);
  const mc = d.multiclass;

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={problems.length > 0}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <TextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={4} />

      <FieldGroup title={t("homebrew.classes.coreTraits")}>
        <CheckboxGroup legend={t("homebrew.classes.primary")} options={ABILITY_NAMES} selected={d.primary} onChange={(v) => set("primary", v)} label={(a) => t(`dnd5e.abilities.${abilityId(a)}`)} />
        {d.primary.length > 1 && (
          <Select
            label={t("homebrew.classes.primaryBoth")}
            value={d.primaryBoth ? "and" : "or"}
            onChange={(e) => set("primaryBoth", e.target.value === "and")}
            options={[
              { value: "or", label: t("homebrew.classes.primaryOr") },
              { value: "and", label: t("homebrew.classes.primaryAnd") },
            ]}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t("homebrew.classes.hitDie")} value={String(d.hitDie)} onChange={(e) => set("hitDie", Number(e.target.value))} options={[6, 8, 10, 12].map((n) => ({ value: String(n), label: `d${n}` }))} />
          <TextField label={t("homebrew.classes.skillChoose")} type="number" min={1} max={18} value={d.skillChoose} onChange={(e) => set("skillChoose", e.target.value)} />
        </div>
        <CheckboxGroup legend={t("homebrew.classes.saves")} options={ABILITY_NAMES} selected={d.saves} onChange={(v) => set("saves", v)} label={(a) => t(`dnd5e.abilities.${abilityId(a)}`)} />
        {d.saves.length !== 2 && <p className="-mt-3 text-sm text-danger">{t("homebrew.classes.twoSaves")}</p>}
        <CheckboxGroup legend={t("homebrew.classes.skillOptions")} options={SKILL_NAMES} selected={d.skillOptions} onChange={(v) => set("skillOptions", v)} />
        <div className="flex flex-wrap gap-6">
          <Checkbox label={t("homebrew.classes.simple")} checked={d.simple} onChange={(e) => set("simple", e.target.checked)} />
          <Checkbox label={t("homebrew.classes.martial")} checked={d.martial} onChange={(e) => set("martial", e.target.checked)} />
        </div>
        {!d.martial && (
          <CheckboxGroup legend={t("homebrew.classes.martialProperties")} options={["Finesse", "Light"]} selected={d.martialProperties} onChange={(v) => set("martialProperties", v)} columns={2} />
        )}
        <CheckboxGroup legend={t("homebrew.classes.armor")} options={ARMOR_KINDS} selected={d.armor} onChange={(v) => set("armor", v)} />
        <Checkbox label={t("homebrew.classes.shields")} checked={d.shields} onChange={(e) => set("shields", e.target.checked)} />
        <TextField label={t("homebrew.classes.tools")} hint={t("homebrew.classes.toolsHint")} value={d.tools} onChange={(e) => set("tools", e.target.value)} />
        <TextArea label={t("homebrew.backgrounds.itemsA")} hint={t("homebrew.backgrounds.equipmentHint")} value={d.itemsA} onChange={(e) => set("itemsA", e.target.value)} rows={2} />
        <TextField className="w-48" label={t("homebrew.backgrounds.goldB")} type="number" min={0} value={d.goldB} onChange={(e) => set("goldB", e.target.value)} />
        <p className="text-sm text-muted italic">
          {[fields.coreTraits?.weaponProficiencies.text, fields.coreTraits?.armorTraining.text, fields.coreTraits?.skillProficiencies.text].join(" · ")}
        </p>
      </FieldGroup>

      <FieldGroup title={t("homebrew.classes.spellcasting")} hint={t("homebrew.classes.spellcastingHint")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("homebrew.classes.castingFrom")}
            value={d.castingFrom}
            onChange={(e) => set("castingFrom", e.target.value)}
            options={[
              { value: "", label: t("homebrew.classes.noCasting") },
              ...(d.keptProgression ? [{ value: "keep", label: t("homebrew.classes.keepCasting") }] : []),
              ...Object.entries(CASTER_MODELS).map(([name, p]) => ({ value: name, label: t("homebrew.classes.castLike", { name, progression: t(`homebrew.classes.progressions.${p}`) }) })),
            ]}
          />
          {d.castingFrom && (
            <Select
              label={t("homebrew.classes.castingAbility")}
              value={d.castingAbility}
              onChange={(e) => set("castingAbility", e.target.value as ClassDraft["castingAbility"])}
              options={ABILITIES.map((a) => ({ value: a, label: t(`dnd5e.abilities.${a}`) }))}
            />
          )}
        </div>
        {d.castingFrom && <Checkbox label={t("homebrew.classes.spellbook")} checked={d.spellbook} onChange={(e) => set("spellbook", e.target.checked)} />}
        {d.castingFrom && <p className="text-sm text-muted">{t("homebrew.classes.spellListNote", { name: d.name.trim() || "…" })}</p>}
      </FieldGroup>

      <FieldGroup title={t("homebrew.classes.progression")} hint={t("homebrew.classes.progressionHint")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("homebrew.classes.subclassLevel")}
            value={String(d.subclassLevel)}
            onChange={(e) => set("subclassLevel", Number(e.target.value))}
            options={[{ value: "0", label: t("homebrew.classes.noSubclass") }, ...[1, 2, 3].map((l) => ({ value: String(l), label: t("homebrew.classes.atLevel", { level: l }) }))]}
          />
          <Select
            label={t("homebrew.classes.unarmored")}
            value={d.unarmoredAbility}
            onChange={(e) => set("unarmoredAbility", e.target.value as ClassDraft["unarmoredAbility"])}
            options={[{ value: "", label: t("homebrew.classes.noUnarmored") }, ...ABILITIES.filter((a) => a !== "dex").map((a) => ({ value: a, label: t("homebrew.classes.unarmoredWith", { ability: t(`dnd5e.abilities.${a}`) }) }))]}
          />
        </div>
        {d.unarmoredAbility && <Checkbox label={t("homebrew.classes.unarmoredShield")} checked={d.unarmoredShield} onChange={(e) => set("unarmoredShield", e.target.checked)} />}
        {d.subclassLevel > 0 && (
          <CheckboxGroup
            legend={t("homebrew.classes.subclassFeatureLevels")}
            options={LEVELS.filter((l) => l > d.subclassLevel).map(String)}
            selected={d.subclassFeatureLevels.map(String)}
            onChange={(v) => set("subclassFeatureLevels", v.map(Number))}
            columns={4}
          />
        )}
        <CheckboxGroup legend={t("homebrew.classes.asiLevels")} options={LEVELS.filter((l) => l > 1 && l < 20).map(String)} selected={d.asiLevels.map(String)} onChange={(v) => set("asiLevels", v.map(Number))} columns={4} />
        <Checkbox label={t("homebrew.classes.epicBoon")} checked={d.epicBoon} onChange={(e) => set("epicBoon", e.target.checked)} />
      </FieldGroup>

      <FieldGroup title={t("homebrew.classes.features")} hint={t("homebrew.classes.featuresHint")}>
        <FeaturesEditor features={d.features} onChange={(v) => set("features", v)} />
      </FieldGroup>

      <FieldGroup title={t("homebrew.classes.columns")} hint={t("homebrew.classes.columnsHint")}>
        <ColumnsEditor columns={d.extra} onChange={(v) => set("extra", v)} />
      </FieldGroup>

      <FieldGroup title={t("homebrew.classes.multiclass")} hint={t("homebrew.classes.multiclassHint")}>
        <Select
          label={t("homebrew.classes.multiclassSkill")}
          value={mc.skill}
          onChange={(e) => set("multiclass", { ...mc, skill: e.target.value as typeof mc.skill })}
          options={(["none", "any", "list"] as const).map((v) => ({ value: v, label: t(`homebrew.classes.multiclassSkills.${v}`) }))}
        />
        <Checkbox label={t("homebrew.classes.martial")} checked={mc.martial} onChange={(e) => set("multiclass", { ...mc, martial: e.target.checked })} />
        <CheckboxGroup legend={t("homebrew.classes.armor")} options={ARMOR_KINDS} selected={mc.armor} onChange={(v) => set("multiclass", { ...mc, armor: v })} />
        <Checkbox label={t("homebrew.classes.shields")} checked={mc.shields} onChange={(e) => set("multiclass", { ...mc, shields: e.target.checked })} />
        <TextField label={t("homebrew.classes.multiclassTool")} placeholder="Thieves’ Tools" value={mc.tool} onChange={(e) => set("multiclass", { ...mc, tool: e.target.value })} />
      </FieldGroup>

      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
