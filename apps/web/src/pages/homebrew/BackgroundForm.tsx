import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { SKILLS } from "@waystone/system-dnd5e-2024";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKind } from "../../content/api";
import type { Background, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { contentLabel } from "../characters/components";
import { CheckboxGroup, FieldGroup, int } from "./parts";

const ABILITY_NAMES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"] as const;
type AbilityName = (typeof ABILITY_NAMES)[number];
const SKILL_NAMES = SKILLS.map((s) => s.name);
const MAGIC_INITIATE = "srd-5.2:feat:magic-initiate";
const SPELL_LISTS = ["Cleric", "Druid", "Wizard"];

interface Draft {
  name: string;
  abilities: AbilityName[];
  featKey: string;
  featOption: string;
  skills: string[];
  tool: string;
  itemsA: string;
  goldB: string;
  description: string;
  players: boolean;
}

export function backgroundDraft(b: Background): Draft {
  const a = b.equipment.options?.find((o) => o.id === "A")?.items ?? "";
  const bGold = /^(\d+) GP$/.exec(b.equipment.options?.find((o) => o.id === "B")?.items ?? "")?.[1];
  // A background with only gold keeps it as option A.
  const onlyGold = bGold ? undefined : /^(\d+) GP$/.exec(a)?.[1];
  return {
    name: b.name,
    abilities: b.abilityScores as AbilityName[],
    featKey: b.feat.key ?? "",
    featOption: b.feat.option ?? "",
    skills: b.skills,
    tool: b.tool ?? "",
    itemsA: onlyGold ? "" : a,
    goldB: bGold ?? onlyGold ?? "50",
    description: b.description ?? "",
    players: b.visibility === "players",
  };
}

/** "Choose A or B: (A) …; or (B) 50 GP", as the SRD prints it. */
function equipment(d: Draft): Background["equipment"] {
  const gold = `${Math.max(0, int(d.goldB) || 0)} GP`;
  const items = d.itemsA.trim();
  if (!items) return { text: gold, options: [{ id: "A", items: gold }] };
  return {
    text: `Choose A or B: (A) ${items}; or (B) ${gold}`,
    options: [
      { id: "A", items },
      { id: "B", items: gold },
    ],
  };
}

export function backgroundFields(d: Draft, featName: (key: string) => string | undefined): Partial<Background> {
  const name = featName(d.featKey) ?? "";
  const option = d.featKey === MAGIC_INITIATE ? d.featOption : "";
  return {
    name: d.name.trim(),
    abilityScores: d.abilities as Background["abilityScores"],
    feat: { text: option ? `${name} (${option})` : name, name, ...(option ? { option } : {}), key: d.featKey },
    skills: d.skills as Background["skills"],
    tool: d.tool.trim(),
    equipment: equipment(d),
    description: d.description,
    visibility: d.players ? "players" : "dm",
  };
}

export function BackgroundForm({ entry, onClose }: { entry: StoredEntry<"backgrounds">; onClose: () => void }) {
  const { t } = useTranslation();
  const feats = useKind("feats");
  const [d, setDraft] = useState(() => backgroundDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const originFeats = feats.status === "ready" ? [...feats.value.values()].filter((f) => f.category === "Origin").sort((a, b) => a.name.localeCompare(b.name)) : [];
  const featName = (key: string) => originFeats.find((f) => f.key === key)?.name;
  const fields = backgroundFields(d, featName);
  const changes = diff<Background>(entry.data, fields);
  const invalid =
    !d.name.trim() || d.abilities.length !== 3 || d.skills.length !== 2 || !featName(d.featKey) || (d.featKey === MAGIC_INITIATE && !d.featOption);

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <CheckboxGroup
        legend={t("homebrew.backgrounds.abilities")}
        options={ABILITY_NAMES}
        selected={d.abilities}
        onChange={(v) => set("abilities", v)}
        label={(a) => t(`dnd5e.abilities.${a.slice(0, 3).toLowerCase() as "str"}`)}
      />
      {d.abilities.length !== 3 && <p className="-mt-3 text-sm text-danger">{t("homebrew.backgrounds.threeAbilities")}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("homebrew.backgrounds.feat")}
          hint={t("homebrew.backgrounds.featHint")}
          value={d.featKey}
          onChange={(e) => set("featKey", e.target.value)}
          options={[{ value: "", label: t("builder.choose") }, ...originFeats.map((f) => ({ value: f.key, label: contentLabel(f, t) }))]}
        />
        {d.featKey === MAGIC_INITIATE && (
          <Select
            label={t("homebrew.backgrounds.spellList")}
            value={d.featOption}
            onChange={(e) => set("featOption", e.target.value)}
            options={[{ value: "", label: t("builder.choose") }, ...SPELL_LISTS.map((l) => ({ value: l, label: l }))]}
          />
        )}
      </div>

      <CheckboxGroup
        legend={t("homebrew.backgrounds.skills")}
        options={SKILL_NAMES}
        selected={d.skills}
        onChange={(v) => set("skills", v)}
        label={(s) => t(`dnd5e.skills.${SKILLS.find((x) => x.name === s)!.id}`)}
      />
      {d.skills.length !== 2 && <p className="-mt-3 text-sm text-danger">{t("homebrew.backgrounds.twoSkills")}</p>}
      <TextField label={t("homebrew.backgrounds.tool")} placeholder="Carpenter’s Tools" value={d.tool} onChange={(e) => set("tool", e.target.value)} />

      <FieldGroup title={t("homebrew.backgrounds.equipment")} hint={t("homebrew.backgrounds.equipmentHint")}>
        <TextArea label={t("homebrew.backgrounds.itemsA")} placeholder="Carpenter’s Tools, Healer’s Kit, Iron Pot, Shovel, Traveler’s Clothes, 30 GP" value={d.itemsA} onChange={(e) => set("itemsA", e.target.value)} rows={2} />
        <TextField className="w-48" label={t("homebrew.backgrounds.goldB")} type="number" min={0} value={d.goldB} onChange={(e) => set("goldB", e.target.value)} />
        <p className="text-sm text-muted italic">{fields.equipment?.text}</p>
      </FieldGroup>

      <TextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={4} />
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
