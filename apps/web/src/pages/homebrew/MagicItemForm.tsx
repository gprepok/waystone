import type { MagicItemRules } from "@waystone/schema";
import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { ABILITIES, type Ability } from "@waystone/system-dnd5e-2024";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKind } from "../../content/api";
import type { MagicItem, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { Section } from "../common";
import { FieldGroup, int } from "./parts";
import { type Rarity, magicItemMeta, rarityText, signed } from "./texts";

const CATEGORIES: MagicItem["category"][] = ["Armor", "Potion", "Ring", "Rod", "Scroll", "Staff", "Wand", "Weapon", "Wondrous Item"];
const RARITIES: Rarity[] = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact", "Varies"];
/** "Built on" choices the builder understands (see `baseItemOptions`), before the specific items. */
const ANY: Record<"Weapon" | "Armor", string[]> = {
  Weapon: ["Any Simple or Martial", "Any Simple", "Any Martial", "Any Melee Weapon", "Any Ranged Weapon", "Any Ammunition"],
  Armor: ["Any Light, Medium, or Heavy", "Any Light", "Any Medium", "Any Heavy", "Any Medium or Heavy", "Shield"],
};
const BONUSES = ["bonus", "armorClass", "unarmoredArmorClass", "saves", "spellAttack"] as const;
type Bonus = (typeof BONUSES)[number];

interface Draft {
  name: string;
  category: MagicItem["category"];
  subtype: string;
  rarity: Rarity;
  attunement: boolean;
  attunementBy: string;
  description: string;
  bonuses: Record<Bonus, string>;
  setAbility: Ability | "";
  setScore: string;
  players: boolean;
}

export function magicItemDraft(m: MagicItem): Draft {
  return {
    name: m.name,
    category: m.category,
    subtype: m.subtype ?? "",
    rarity: m.rarities[0]?.rarity ?? "Uncommon",
    attunement: m.attunement.required,
    attunementBy: m.attunement.by ?? "",
    description: m.description ?? "",
    bonuses: Object.fromEntries(BONUSES.map((b) => [b, m.rules?.[b] ? String(m.rules[b]) : ""])) as Record<Bonus, string>,
    setAbility: m.rules?.setScore?.ability ?? "",
    setScore: m.rules?.setScore ? String(m.rules.setScore.score) : "19",
    players: m.visibility === "players",
  };
}

const builtOn = (category: MagicItem["category"]) => category === "Weapon" || category === "Armor";

function rulesOf(d: Draft): MagicItemRules | undefined {
  const rules: MagicItemRules = {};
  for (const b of BONUSES) {
    // A weapon's or armor's own bonus only means something for items built on one.
    if (b === "bonus" && !builtOn(d.category)) continue;
    const n = Math.min(5, int(d.bonuses[b]));
    if (n > 0) rules[b] = n;
  }
  const score = int(d.setScore);
  if (d.setAbility && score >= 1) rules.setScore = { ability: d.setAbility, score: Math.min(30, score) };
  return Object.keys(rules).length ? rules : undefined;
}

/** The item's structured fields and its printed category line. */
export function magicItemFields(d: Draft): Partial<MagicItem> {
  const subtype = builtOn(d.category) ? d.subtype.trim() : "";
  const attunement = { required: d.attunement, ...(d.attunement && d.attunementBy.trim() ? { by: d.attunementBy.trim() } : {}) };
  return {
    name: d.name.trim(),
    category: d.category,
    subtype,
    metaText: magicItemMeta(d.category, subtype, d.rarity, attunement),
    rarityText: rarityText(d.rarity),
    rarities: [{ rarity: d.rarity }],
    attunement,
    description: d.description,
    rules: rulesOf(d),
    visibility: d.players ? "players" : "dm",
  };
}

export function MagicItemForm({ entry, onClose }: { entry: StoredEntry<"magic-items">; onClose: () => void }) {
  const { t } = useTranslation();
  const equipment = useKind("equipment");
  const [d, setDraft] = useState(() => magicItemDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const fields = magicItemFields(d);
  const changes = diff<MagicItem>(entry.data, fields);
  const invalid = !d.name.trim() || (builtOn(d.category) && !d.subtype.trim());
  const specific =
    equipment.status === "ready"
      ? [...equipment.value.values()]
          .filter((i) => (d.category === "Weapon" ? i.weapon : i.armor))
          .map((i) => i.name)
          .sort()
      : [];
  const basis = d.category === "Weapon" || d.category === "Armor" ? [...ANY[d.category], ...specific] : [];

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("homebrew.magic-items.category")}
          value={d.category}
          onChange={(e) => {
            const category = e.target.value as Draft["category"];
            setDraft((x) => ({ ...x, category, subtype: category === "Weapon" || category === "Armor" ? ANY[category][0]! : "" }));
          }}
          options={CATEGORIES.map((c) => ({ value: c, label: t(`homebrew.magic-items.categories.${c}`) }))}
        />
        <Select
          label={t("homebrew.magic-items.rarity")}
          value={d.rarity}
          onChange={(e) => set("rarity", e.target.value as Rarity)}
          options={RARITIES.map((r) => ({ value: r, label: t(`homebrew.magic-items.rarities.${r}`) }))}
        />
      </div>
      {basis.length > 0 && (
        <Select
          label={t("homebrew.magic-items.builtOn")}
          hint={t("homebrew.magic-items.builtOnHint")}
          value={d.subtype}
          onChange={(e) => set("subtype", e.target.value)}
          options={[...(basis.includes(d.subtype) || !d.subtype ? [] : [d.subtype]), ...basis].map((b) => ({ value: b, label: b }))}
        />
      )}
      <div className="flex flex-wrap items-end gap-6">
        <Checkbox label={t("homebrew.magic-items.attunement")} checked={d.attunement} onChange={(e) => set("attunement", e.target.checked)} />
        {d.attunement && (
          <TextField
            className="min-w-64 flex-1"
            label={t("homebrew.magic-items.attunementBy")}
            hint={t("homebrew.magic-items.attunementByHint")}
            placeholder="a Wizard"
            value={d.attunementBy}
            onChange={(e) => set("attunementBy", e.target.value)}
          />
        )}
      </div>
      <p className="text-sm text-muted italic">{fields.metaText}</p>
      <TextArea label={t("homebrew.magic-items.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={8} />

      <FieldGroup title={t("homebrew.magic-items.rules")} hint={t("homebrew.magic-items.rulesHint")}>
        <div className="grid gap-4 sm:grid-cols-3">
          {BONUSES.filter((b) => b !== "bonus" || builtOn(d.category)).map((b) => (
            <TextField
              key={b}
              label={t(`homebrew.magic-items.bonuses.${b}${b === "bonus" ? d.category : ""}` as "homebrew.magic-items.bonuses.saves")}
              type="number"
              min={0}
              max={5}
              value={d.bonuses[b]}
              onChange={(e) => set("bonuses", { ...d.bonuses, [b]: e.target.value })}
            />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Select
            label={t("homebrew.magic-items.setScore")}
            hint={t("homebrew.magic-items.setScoreHint")}
            value={d.setAbility}
            onChange={(e) => set("setAbility", e.target.value as Draft["setAbility"])}
            options={[{ value: "", label: t("homebrew.magic-items.noScore") }, ...ABILITIES.map((a) => ({ value: a, label: t(`dnd5e.abilities.${a}`) }))]}
          />
          {d.setAbility && <TextField label={t("homebrew.magic-items.score")} type="number" min={1} max={30} value={d.setScore} onChange={(e) => set("setScore", e.target.value)} />}
        </div>
      </FieldGroup>
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}

/** What the item does on the sheet, in words. */
export function MagicItemSummary({ entry }: { entry: MagicItem }) {
  const { t } = useTranslation();
  const r = entry.rules;
  const lines = [
    ...BONUSES.filter((b) => r?.[b]).map((b) =>
      t(`homebrew.magic-items.summary.${b}${b === "bonus" ? entry.category : ""}` as "homebrew.magic-items.summary.saves", { bonus: signed(r![b]!) }),
    ),
    r?.setScore && t("homebrew.magic-items.summary.setScore", { ability: t(`dnd5e.abilities.${r.setScore.ability}`), score: r.setScore.score }),
  ].filter(Boolean) as string[];
  return (
    <Section title={t("homebrew.magic-items.rules")}>
      {lines.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-muted">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
          {entry.attunement.required && <li>{t("homebrew.magic-items.summary.attuned")}</li>}
        </ul>
      ) : (
        <p className="text-faint">{t("homebrew.magic-items.noRules")}</p>
      )}
    </Section>
  );
}
