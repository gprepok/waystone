import type { Dnd5eClass } from "@waystone/schema";

/**
 * A class's printed core traits and level table, written the way the SRD prints them, from the
 * choices the class editor asks for (ADR 0008). The engine reads the same text (armor and weapon
 * training, multiclassing) and table (resources, spell slots), so both must follow the SRD.
 */

export const ABILITY_NAMES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"] as const;
export type AbilityName = (typeof ABILITY_NAMES)[number];
export const ARMOR_KINDS = ["Light", "Medium", "Heavy"] as const;
export type ArmorKind = (typeof ARMOR_KINDS)[number];

/** "A", "A and B", "A, B, and C" (or "or"). */
export function series(items: string[], word: "and" | "or" = "and"): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} ${word} ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, ${word} ${items.at(-1)}`;
}

export const primaryAbilityText = (abilities: AbilityName[], both: boolean) => series(abilities, both ? "and" : "or");
export const hitDieText = (die: number, className: string) => `D${die} per ${className} level`;
export const savingThrowsText = (abilities: AbilityName[]) => series(abilities);
/** "Choose 2: Arcana, History, or Religion"; "Choose any 3 skills (see “Playing the Game”)" for all 18. */
export const skillsText = (choose: number, options: string[]) =>
  options.length >= 18 ? `Choose any ${choose} skills (see “Playing the Game”)` : `Choose ${choose}: ${series(options, "or")}`;

/** "Light, Medium, and Heavy armor and Shields", "Shields", "None". */
export function armorText(armor: ArmorKind[], shields: boolean): string {
  const kinds = ARMOR_KINDS.filter((k) => armor.includes(k));
  const worn = kinds.length ? `${series(kinds)} armor` : "";
  if (worn && shields) return `${worn} and Shields`;
  return worn || (shields ? "Shields" : "None");
}

/** "Simple and Martial weapons", "Simple weapons and Martial weapons that have the Light property". */
export function weaponsText(simple: boolean, martial: boolean, martialProperties: string[] = []): string {
  if (simple && martial) return "Simple and Martial weapons";
  if (martial) return "Martial weapons";
  const limited = martialProperties.length ? ` and Martial weapons that have the ${series(martialProperties, "or")} property` : "";
  if (simple) return `Simple weapons${limited}`;
  return limited ? limited.slice(5) : "None";
}

/** Which Martial weapon properties a "…Martial weapons that have the Finesse or Light property" text allows. */
export function martialPropertiesOf(text: string): string[] {
  const m = /martial weapons that have the (.+?) propert/i.exec(text);
  return m?.[1] ? m[1].split(/,\s*(?:or\s+)?|\s+or\s+/).map((p) => p.trim()).filter(Boolean) : [];
}

export interface Multiclass {
  skill: "none" | "any" | "list";
  tool: string;
  martial: boolean;
  armor: ArmorKind[];
  shields: boolean;
  spellcasting: boolean;
}

/** The "As a Multiclass Character" text, which the engine reads for training and the extra skill. */
export function multiclassText(name: string, m: Multiclass): string {
  const gains = [
    "Hit Point Die",
    ...(m.skill === "any" ? ["proficiency in one skill of your choice"] : m.skill === "list" ? [`proficiency in one skill of your choice from the ${name}’s skill list`] : []),
    ...(m.tool.trim() ? [`proficiency with ${m.tool.trim()}`] : []),
    ...(m.martial ? ["proficiency with Martial weapons"] : []),
    ...(m.armor.length || m.shields ? [`training with ${armorText(m.armor, m.shields)}`] : []),
  ];
  const first =
    gains.length === 1
      ? `- Gain the Hit Point Die from the Core ${name} Traits table.`
      : `- Gain the following traits from the Core ${name} Traits table: ${series(gains)}.`;
  const slots = m.spellcasting ? " See the multiclassing rules in “Character Creation” to determine your available spell slots." : "";
  return `${first}\n\n- Gain the ${name}’s level 1 features, which are listed in the ${name} Features table.${slots}`;
}

/** The parts of a multiclass text, for editing. */
export function multiclassOf(text: string | undefined): Omit<Multiclass, "spellcasting"> {
  const t = text ?? "";
  const training = /training with ([^.,]+(?: and Shields)?)/i.exec(t)?.[1] ?? "";
  const tool = /proficiency with (?!Martial)(.+?)(?:,| and training|\.)/i.exec(t)?.[1] ?? "";
  return {
    skill: /skill list/i.test(t) ? "list" : /proficiency in one skill/i.test(t) ? "any" : "none",
    tool,
    martial: /proficiency with Martial weapons/i.test(t),
    armor: ARMOR_KINDS.filter((k) => new RegExp(`\\b${k}\\b`).test(training)),
    shields: /Shields/.test(training),
  };
}

export const asLevel1Text = (name: string) =>
  `- Gain all the traits in the Core ${name} Traits table.\n\n- Gain the ${name}’s level 1 features, which are listed in the ${name} Features table.`;

/** "Choose A or B: (A) …; or (B) 55 GP" (as for backgrounds). */
export function startingEquipment(items: string, gold: number): Dnd5eClass["coreTraits"]["startingEquipment"] {
  const coins = `${Math.max(0, gold)} GP`;
  const a = items.trim();
  if (!a) return { text: coins, options: [{ id: "A", items: coins }] };
  return { text: `Choose A or B: (A) ${a}; or (B) ${coins}`, options: [{ id: "A", items: a }, { id: "B", items: coins }] };
}

// --- The level table ------------------------------------------------------------------------

type Table = Dnd5eClass["featuresTable"];
type Column = Table["columns"][number];

const FIXED = new Set(["Level", "Proficiency Bonus", "Class Features"]);
const SPELL_COLUMNS = new Set(["Cantrips", "Prepared Spells", "Spell Slots", "Slot Level"]);
export const isSpellColumn = (c: Column) => SPELL_COLUMNS.has(c.name) || c.group === "Spell Slots per Spell Level";

/** "+2" … "+6" by level. */
export const proficiencyText = (level: number) => `+${Math.ceil(level / 4) + 1}`;

export interface ExtraColumn {
  name: string;
  /** 20 cells, one per level ("—" when empty). */
  values: string[];
}

/** A class table's own columns (resources such as "Rages") and its spell columns, for editing. */
export function tableParts(table: Table): { extra: ExtraColumn[]; spells: { columns: Column[]; rows: string[][] } } {
  const cols = table.columns.map((c, i) => ({ c, i }));
  const extra = cols.filter(({ c }) => !FIXED.has(c.name) && !isSpellColumn(c));
  const spells = cols.filter(({ c }) => isSpellColumn(c));
  return {
    extra: extra.map(({ c, i }) => ({ name: c.name, values: table.rows.map((r) => r[i] ?? "—") })),
    spells: { columns: spells.map(({ c }) => c), rows: table.rows.map((r) => spells.map(({ i }) => r[i] ?? "—")) },
  };
}

/** The whole table: level, proficiency, the features gained at each level, the class's own columns, then spells. */
export function buildTable(features: { level: number; name: string }[], extra: ExtraColumn[], spells: { columns: Column[]; rows: string[][] }): Table {
  const columns: Column[] = [{ name: "Level" }, { name: "Proficiency Bonus" }, { name: "Class Features" }, ...extra.map((e) => ({ name: e.name })), ...spells.columns];
  const rows = Array.from({ length: 20 }, (_, i) => {
    const level = i + 1;
    const names = features.filter((f) => f.level === level).map((f) => f.name);
    return [
      String(level),
      proficiencyText(level),
      names.length ? names.join(", ") : "—",
      ...extra.map((e) => e.values[i]?.trim() || "—"),
      ...(spells.rows[i] ?? spells.columns.map(() => "—")),
    ];
  });
  return { columns, rows: rows as Table["rows"] }; // always 20
}
