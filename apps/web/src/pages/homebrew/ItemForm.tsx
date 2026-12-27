import type { Dnd5eItem } from "@waystone/schema";
import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Item, StoredEntry } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { DocumentEditor } from "../editing/DocumentEditor";
import { CheckboxGroup, FieldGroup, int, num } from "./parts";
import { COIN_CP, type Coin, DON_DOFF, armorClass, cost, costParts, propertiesText, weight } from "./texts";

const CATEGORIES: Dnd5eItem["category"][] = [
  "weapon", "armor", "gear", "tool", "ammunition", "arcane-focus", "druidic-focus", "holy-symbol",
  "mount", "tack", "vessel", "food", "lodging", "service", "lifestyle", "poison",
]; // prettier-ignore
const PROPERTIES = ["Ammunition", "Finesse", "Heavy", "Light", "Loading", "Reach", "Thrown", "Two-Handed", "Versatile"] as const;
type PropertyName = (typeof PROPERTIES)[number];
const MASTERIES = ["Cleave", "Graze", "Nick", "Push", "Sap", "Slow", "Topple", "Vex"];
const DAMAGE_TYPES = ["Bludgeoning", "Piercing", "Slashing", "Acid", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Poison", "Psychic", "Radiant", "Thunder"];
const ARMOR_CATEGORIES = ["Light", "Medium", "Heavy", "Shield"] as const;
type ArmorCategory = (typeof ARMOR_CATEGORIES)[number];

interface Draft {
  name: string;
  category: Dnd5eItem["category"];
  costAmount: string;
  coin: Coin;
  lb: string;
  description: string;
  // Weapons
  weaponCategory: "Simple" | "Martial";
  weaponType: "Melee" | "Ranged";
  dice: string;
  damageType: string;
  properties: PropertyName[];
  rangeNormal: string;
  rangeLong: string;
  ammunition: string;
  versatileDice: string;
  mastery: string;
  // Armor
  armorCategory: ArmorCategory;
  ac: string;
  maxDex: string;
  strength: string;
  stealthDisadvantage: boolean;
  players: boolean;
}

export function itemDraft(i: Item): Draft {
  const w = i.weapon;
  const a = i.armor;
  const ranged = w?.properties.find((p) => p.range)?.range;
  const { amount, coin } = costParts(i.cost);
  return {
    name: i.name,
    category: i.category,
    costAmount: amount,
    coin,
    lb: String(i.weight?.lb ?? 0),
    description: i.description ?? "",
    weaponCategory: w?.category ?? "Simple",
    weaponType: w?.type ?? "Melee",
    dice: w?.damage.dice ?? "1d6",
    damageType: w?.damage.type ?? "Slashing",
    properties: (w?.properties.map((p) => p.name) ?? []).filter((n): n is PropertyName => (PROPERTIES as readonly string[]).includes(n)),
    rangeNormal: String(ranged?.normal ?? 20),
    rangeLong: String(ranged?.long ?? 60),
    ammunition: w?.properties.find((p) => p.ammunition)?.ammunition ?? "Arrow",
    versatileDice: w?.properties.find((p) => p.name === "Versatile")?.damage ?? "1d8",
    mastery: w?.mastery ?? "Sap",
    armorCategory: a?.category ?? "Light",
    ac: String(a?.armorClass.base ?? a?.armorClass.bonus ?? 11),
    maxDex: a?.armorClass.maxDex !== undefined ? String(a.armorClass.maxDex) : "2",
    strength: a?.strength.minimum !== undefined ? String(a.strength.minimum) : "",
    stealthDisadvantage: a?.stealthDisadvantage ?? false,
    players: i.visibility === "players",
  };
}

const DICE = /^\d+d\d+$/;

/** The item's structured fields and their printed text. */
export function itemFields(d: Draft): Partial<Item> {
  const weapon = (): NonNullable<Item["weapon"]> => {
    const range = { normal: Math.max(0, int(d.rangeNormal) || 0), long: Math.max(0, int(d.rangeLong) || 0) };
    const properties = d.properties.map((name) =>
      name === "Ammunition" ? { name, range, ammunition: d.ammunition.trim() || "Arrow" }
      : name === "Thrown" ? { name, range }
      : name === "Versatile" ? { name, damage: d.versatileDice.trim() }
      : { name },
    ); // prettier-ignore
    return {
      category: d.weaponCategory,
      type: d.weaponType,
      damage: { text: `${d.dice.trim()} ${d.damageType}`, dice: d.dice.trim(), type: d.damageType },
      propertiesText: propertiesText(properties),
      properties,
      mastery: d.mastery,
    };
  };
  const armor = (): NonNullable<Item["armor"]> => {
    const strength = int(d.strength);
    const value = int(d.ac) || 0;
    return {
      category: d.armorCategory,
      donDoff: DON_DOFF[d.armorCategory],
      armorClass: armorClass(d.armorCategory, value, d.armorCategory === "Medium" ? int(d.maxDex) : undefined),
      strength: strength > 0 ? { text: `Str ${strength}`, minimum: strength } : { text: "—" },
      stealthDisadvantage: d.stealthDisadvantage,
    };
  };
  return {
    name: d.name.trim(),
    category: d.category,
    cost: cost(Math.max(0, num(d.costAmount) || 0), d.coin),
    weight: weight(Math.max(0, num(d.lb) || 0)),
    description: d.description,
    weapon: d.category === "weapon" ? weapon() : undefined,
    armor: d.category === "armor" ? armor() : undefined,
    visibility: d.players ? "players" : "dm",
  };
}

export function ItemForm({ entry, onClose }: { entry: StoredEntry<"equipment">; onClose: () => void }) {
  const { t } = useTranslation();
  const [d, setDraft] = useState(() => itemDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const fields = itemFields(d);
  const changes = diff<Item>(entry.data, fields);
  const has = (p: PropertyName) => d.properties.includes(p);
  const badDice = d.category === "weapon" && (!DICE.test(d.dice.trim()) || (has("Versatile") && !DICE.test(d.versatileDice.trim())));
  const invalid = !d.name.trim() || !(num(d.costAmount) >= 0) || !(num(d.lb) >= 0) || badDice || (d.category === "armor" && !(int(d.ac) >= 0));

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <Select
        label={t("homebrew.equipment.category")}
        value={d.category}
        onChange={(e) => set("category", e.target.value as Draft["category"])}
        options={CATEGORIES.map((c) => ({ value: c, label: t(`homebrew.equipment.categories.${c}`) }))}
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem_1fr]">
        <TextField label={t("homebrew.equipment.cost")} type="number" min={0} step="any" value={d.costAmount} onChange={(e) => set("costAmount", e.target.value)} />
        <Select label={t("homebrew.equipment.coin")} value={d.coin} onChange={(e) => set("coin", e.target.value as Coin)} options={Object.keys(COIN_CP).map((c) => ({ value: c, label: c }))} />
        <TextField label={t("homebrew.equipment.weight")} type="number" min={0} step="any" value={d.lb} onChange={(e) => set("lb", e.target.value)} />
      </div>
      <TextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={5} />

      {d.category === "weapon" && (
        <FieldGroup title={t("homebrew.equipment.weapon")} hint={t("homebrew.equipment.weaponHint")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t("homebrew.equipment.weaponCategory")}
              value={d.weaponCategory}
              onChange={(e) => set("weaponCategory", e.target.value as Draft["weaponCategory"])}
              options={["Simple", "Martial"].map((c) => ({ value: c, label: t(`homebrew.equipment.weaponCategories.${c as "Simple"}`) }))}
            />
            <Select
              label={t("homebrew.equipment.weaponType")}
              value={d.weaponType}
              onChange={(e) => set("weaponType", e.target.value as Draft["weaponType"])}
              options={["Melee", "Ranged"].map((c) => ({ value: c, label: t(`homebrew.equipment.weaponTypes.${c as "Melee"}`) }))}
            />
            <TextField label={t("homebrew.equipment.damage")} placeholder="1d8" value={d.dice} onChange={(e) => set("dice", e.target.value)} error={d.category === "weapon" && !DICE.test(d.dice.trim()) ? t("homebrew.equipment.diceHint") : undefined} />
            <Select label={t("homebrew.equipment.damageType")} value={d.damageType} onChange={(e) => set("damageType", e.target.value)} options={DAMAGE_TYPES.map((x) => ({ value: x, label: x }))} />
          </div>
          <CheckboxGroup legend={t("homebrew.equipment.properties")} options={PROPERTIES} selected={d.properties} onChange={(v) => set("properties", v)} />
          {(has("Thrown") || has("Ammunition")) && (
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label={t("homebrew.equipment.rangeNormal")} type="number" min={0} step={5} value={d.rangeNormal} onChange={(e) => set("rangeNormal", e.target.value)} />
              <TextField label={t("homebrew.equipment.rangeLong")} type="number" min={0} step={5} value={d.rangeLong} onChange={(e) => set("rangeLong", e.target.value)} />
              {has("Ammunition") && <TextField label={t("homebrew.equipment.ammunition")} value={d.ammunition} onChange={(e) => set("ammunition", e.target.value)} />}
            </div>
          )}
          {has("Versatile") && (
            <TextField className="w-48" label={t("homebrew.equipment.versatile")} placeholder="1d10" value={d.versatileDice} onChange={(e) => set("versatileDice", e.target.value)} />
          )}
          <Select label={t("homebrew.equipment.mastery")} value={d.mastery} onChange={(e) => set("mastery", e.target.value)} options={MASTERIES.map((m) => ({ value: m, label: m }))} />
        </FieldGroup>
      )}

      {d.category === "armor" && (
        <FieldGroup title={t("homebrew.equipment.armor")} hint={t("homebrew.equipment.armorHint")}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label={t("homebrew.equipment.armorCategory")}
              value={d.armorCategory}
              onChange={(e) => set("armorCategory", e.target.value as ArmorCategory)}
              options={ARMOR_CATEGORIES.map((c) => ({ value: c, label: t(`homebrew.equipment.armorCategories.${c}`) }))}
            />
            <TextField
              label={t(d.armorCategory === "Shield" ? "homebrew.equipment.shieldBonus" : "homebrew.equipment.baseAc")}
              type="number"
              min={0}
              value={d.ac}
              onChange={(e) => set("ac", e.target.value)}
            />
            {d.armorCategory === "Medium" && <TextField label={t("homebrew.equipment.maxDex")} type="number" min={0} value={d.maxDex} onChange={(e) => set("maxDex", e.target.value)} />}
          </div>
          {d.armorCategory !== "Shield" && (
            <div className="flex flex-wrap items-end gap-6">
              <TextField className="w-48" label={t("homebrew.equipment.strength")} hint={t("homebrew.equipment.strengthHint")} type="number" min={0} value={d.strength} onChange={(e) => set("strength", e.target.value)} />
              <Checkbox label={t("homebrew.equipment.stealth")} checked={d.stealthDisadvantage} onChange={(e) => set("stealthDisadvantage", e.target.checked)} />
            </div>
          )}
          <p className="text-sm text-muted">{t("homebrew.equipment.armorPreview", { ac: fields.armor?.armorClass.text, donDoff: fields.armor?.donDoff })}</p>
        </FieldGroup>
      )}
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
