import type { ClassRules, Dnd5eClass } from "@waystone/schema";
import { type Class, common } from "../../data/homebrew";
import { SKILLS } from "@waystone/system-dnd5e-2024";
import {
  type AbilityName,
  type ArmorKind,
  type ExtraColumn,
  type Multiclass,
  armorText,
  asLevel1Text,
  buildTable,
  hitDieText,
  martialPropertiesOf,
  multiclassOf,
  multiclassText,
  primaryAbilityText,
  savingThrowsText,
  skillsText,
  startingEquipment,
  tableParts,
  weaponsText,
} from "./classTexts";

/**
 * A homebrew class as the editor sees it, and the class document it makes (ADR 0008): the level
 * table and the standard features (subclass, Ability Score Improvements, Epic Boon, Spellcasting)
 * are generated, so they read and work like the SRD's.
 */

type Ability = NonNullable<ClassRules["spellcasting"]>["ability"];
type Progression = NonNullable<ClassRules["spellcasting"]>["progression"];

export interface ClassFeatureDraft {
  level: number;
  name: string;
  description: string;
}

export interface ClassDraft {
  name: string;
  description: string;
  primary: AbilityName[];
  primaryBoth: boolean;
  hitDie: number;
  saves: AbilityName[];
  skillChoose: string;
  skillOptions: string[];
  simple: boolean;
  martial: boolean;
  martialProperties: string[];
  armor: ArmorKind[];
  shields: boolean;
  tools: string;
  itemsA: string;
  goldB: string;
  multiclass: Omit<Multiclass, "spellcasting">;
  /** "" for none; otherwise the SRD class whose spell columns the table copies, or "keep" to keep the current ones. */
  castingFrom: string;
  /** How the kept spell columns progress ("keep" only). */
  keptProgression: Progression | "";
  castingAbility: Ability;
  spellbook: boolean;
  unarmoredAbility: Ability | "";
  unarmoredShield: boolean;
  /** 0 for no subclass. */
  subclassLevel: number;
  subclassFeatureLevels: number[];
  asiLevels: number[];
  epicBoon: boolean;
  features: ClassFeatureDraft[];
  extra: ExtraColumn[];
  players: boolean;
}

/** SRD spellcasters whose spell columns a homebrew class can use, and how they progress. */
export const CASTER_MODELS: Record<string, Progression> = {
  Bard: "full",
  Cleric: "full",
  Druid: "full",
  Sorcerer: "full",
  Wizard: "full",
  Paladin: "half",
  Ranger: "half",
  Warlock: "pact",
};

const SUBCLASS_FEATURE = "Subclass feature";
const ASI = "Ability Score Improvement";
const EPIC_BOON = "Epic Boon";
const GENERATED = (name: string) => new Set([`${name} Subclass`, ASI, EPIC_BOON, "Spellcasting", "Pact Magic"]);

const ABILITY_OF: Record<Ability, string> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** The class's features, with the generated ones; and the names per level for its table. */
export function classFeatures(d: ClassDraft): { features: ClassFeatureDraft[]; table: { level: number; name: string }[] } {
  const name = d.name.trim() || "Class";
  const generated: ClassFeatureDraft[] = [];
  const casting = d.castingFrom === "keep" ? d.keptProgression : d.castingFrom ? CASTER_MODELS[d.castingFrom] : undefined;
  if (d.castingFrom) {
    const pact = casting === "pact";
    generated.push({
      level: 1,
      name: pact ? "Pact Magic" : "Spellcasting",
      description: `You can cast ${name} spells. See “Spells” for the rules on spellcasting. ${ABILITY_OF[d.castingAbility]} is your spellcasting ability for your ${name} spells. Your ${name} Features table shows how many cantrips you know, how many spells you have prepared, and your spell slots.`,
    });
  }
  if (d.subclassLevel > 0) {
    generated.push({
      level: d.subclassLevel,
      name: `${name} Subclass`,
      description: `You gain a ${name} subclass of your choice. A subclass is a specialization that grants you features at certain ${name} levels. For the rest of your career, you gain each of your subclass’s features that are of your ${name} level or lower.`,
    });
  }
  const asi = [...d.asiLevels].sort((a, b) => a - b);
  if (asi.length) {
    const later = asi.slice(1);
    generated.push({
      level: asi[0]!,
      name: ASI,
      description: `You gain the Ability Score Improvement feat (see “Feats”) or another feat of your choice for which you qualify.${later.length ? ` You gain this feature again at ${name} levels ${later.length === 1 ? later[0] : `${later.slice(0, -1).join(", ")}, and ${later.at(-1)}`}.` : ""}`,
    });
  }
  if (d.epicBoon) generated.push({ level: 19, name: EPIC_BOON, description: "You gain an Epic Boon feat (see “Feats”) or another feat of your choice for which you qualify." });

  const features = [...generated, ...d.features.map((f) => ({ ...f, name: f.name.trim() }))].sort((a, b) => a.level - b.level);
  // The table lists Ability Score Improvement at every level it comes, and the subclass's later levels.
  const table = [
    ...features.filter((f) => f.name !== ASI),
    ...asi.map((level) => ({ level, name: ASI })),
    ...(d.subclassLevel > 0 ? d.subclassFeatureLevels.filter((l) => l > d.subclassLevel).map((level) => ({ level, name: SUBCLASS_FEATURE })) : []),
  ];
  // Generated features first in a row, as the SRD orders them alphabetically-ish; keep the features' own order otherwise.
  return { features, table: table.sort((a, b) => a.level - b.level) };
}

/** The class document's fields from the draft. `srd` are the SRD classes, whose spell columns can be copied. */
export function classFields(d: ClassDraft, current: Dnd5eClass, srd: Dnd5eClass[]): Partial<Dnd5eClass> {
  const name = d.name.trim();
  const { features, table } = classFeatures(d);
  const model = d.castingFrom && d.castingFrom !== "keep" ? srd.find((c) => c.name === d.castingFrom) : undefined;
  const spells = d.castingFrom === "keep" ? tableParts(current.featuresTable).spells : model ? tableParts(model.featuresTable).spells : { columns: [], rows: [] };
  const progression = model ? CASTER_MODELS[model.name] : d.castingFrom === "keep" ? d.keptProgression || undefined : undefined;
  const choose = Math.max(1, Number.parseInt(d.skillChoose, 10) || 1);
  const casts = Boolean(d.castingFrom && progression);
  const rules: ClassRules = {
    ...(casts ? { spellcasting: { ability: d.castingAbility, progression: progression! } } : {}),
    ...(d.unarmoredAbility ? { unarmoredDefense: { ability: d.unarmoredAbility, allowsShield: d.unarmoredShield } } : {}),
    ...(casts && d.spellbook ? { spellbook: true } : {}),
  };
  return {
    name,
    description: d.description,
    coreTraits: {
      primaryAbility: { text: primaryAbilityText(d.primary, d.primaryBoth), abilities: d.primary },
      hitPointDie: { text: hitDieText(d.hitDie, name), die: d.hitDie as 6 | 8 | 10 | 12 },
      savingThrows: { text: savingThrowsText(d.saves), abilities: d.saves as [AbilityName, AbilityName] },
      skillProficiencies: { text: skillsText(choose, d.skillOptions), choose, options: d.skillOptions },
      weaponProficiencies: { text: weaponsText(d.simple, d.martial, d.martial ? [] : d.martialProperties) },
      ...(d.tools.trim() ? { toolProficiencies: { text: d.tools.trim() } } : {}),
      armorTraining: { text: armorText(d.armor, d.shields) },
      startingEquipment: startingEquipment(d.itemsA, Number.parseInt(d.goldB, 10) || 0),
    },
    asLevel1Character: asLevel1Text(name),
    asMulticlassCharacter: multiclassText(name, { ...d.multiclass, spellcasting: casts }),
    featuresTable: buildTable(table, d.extra, spells),
    features: features.map((f) => ({ level: f.level, name: f.name, description: f.description })),
    rules: Object.keys(rules).length ? rules : undefined,
    visibility: d.players ? "players" : "dm",
  };
}

const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);

/** The draft for a class document (the reverse of `classFields`). */
export function classDraft(c: Dnd5eClass): ClassDraft {
  const ct = c.coreTraits;
  const generated = GENERATED(c.name);
  const asiLevels = LEVELS.filter((l) => (c.featuresTable.rows[l - 1]?.[2] ?? "").split(", ").includes(ASI));
  const subclass = c.features.find((f) => f.name === `${c.name} Subclass`);
  const casting = c.rules?.spellcasting;
  const multiclass = multiclassOf(c.asMulticlassCharacter);
  const weapons = ct.weaponProficiencies.text;
  return {
    name: c.name,
    description: c.description ?? "",
    primary: ct.primaryAbility.abilities as AbilityName[],
    primaryBoth: / and /.test(ct.primaryAbility.text),
    hitDie: ct.hitPointDie.die,
    saves: ct.savingThrows.abilities as AbilityName[],
    skillChoose: String(ct.skillProficiencies.choose),
    skillOptions: ct.skillProficiencies.options,
    simple: /Simple/.test(weapons),
    martial: /Simple and Martial|^Martial/.test(weapons),
    martialProperties: martialPropertiesOf(weapons),
    armor: (["Light", "Medium", "Heavy"] as const).filter((k) => ct.armorTraining.text.includes(k)),
    shields: ct.armorTraining.text.includes("Shields"),
    tools: ct.toolProficiencies?.text ?? "",
    itemsA: ct.startingEquipment.options?.find((o) => o.id === "A" && !/^\d+ GP$/.test(o.items))?.items ?? "",
    goldB: /^(\d+) GP$/.exec(ct.startingEquipment.options?.find((o) => /^\d+ GP$/.test(o.items))?.items ?? "")?.[1] ?? "100",
    multiclass,
    castingFrom: casting ? "keep" : "",
    keptProgression: casting?.progression ?? "",
    castingAbility: casting?.ability ?? "int",
    spellbook: c.rules?.spellbook ?? false,
    unarmoredAbility: c.rules?.unarmoredDefense?.ability ?? "",
    unarmoredShield: c.rules?.unarmoredDefense?.allowsShield ?? false,
    subclassLevel: subclass?.level ?? 0,
    subclassFeatureLevels: LEVELS.filter((l) => (c.featuresTable.rows[l - 1]?.[2] ?? "").split(", ").includes(SUBCLASS_FEATURE)),
    asiLevels,
    epicBoon: c.features.some((f) => f.name === EPIC_BOON),
    features: c.features.filter((f) => !generated.has(f.name)).map((f) => ({ level: f.level, name: f.name, description: f.description })),
    extra: tableParts(c.featuresTable).extra,
    players: c.visibility === "players",
  };
}

/** A new class's draft: d8, Simple weapons, a subclass at 3, the usual Ability Score Improvements and an Epic Boon. */
export function blankClassDraft(name: string): ClassDraft {
  return {
    name,
    description: "",
    primary: ["Strength"],
    primaryBoth: false,
    hitDie: 8,
    saves: ["Strength", "Constitution"],
    skillChoose: "2",
    skillOptions: ["Athletics", "Insight", "Perception", "Survival"],
    simple: true,
    martial: false,
    martialProperties: [],
    armor: ["Light"],
    shields: false,
    tools: "",
    itemsA: "",
    goldB: "100",
    multiclass: { skill: "none", tool: "", martial: false, armor: [], shields: false },
    castingFrom: "",
    keptProgression: "",
    castingAbility: "int",
    spellbook: false,
    unarmoredAbility: "",
    unarmoredShield: false,
    subclassLevel: 3,
    subclassFeatureLevels: [6, 10, 14],
    asiLevels: [4, 8, 12, 16],
    epicBoon: true,
    features: [],
    extra: [],
    players: false,
  };
}

export const SKILL_NAMES = SKILLS.map((s) => s.name);

/** A new homebrew class, made from `blankClassDraft` so it reads like the editor's. */
export function blankClass(name: string, slug: string): Class {
  const skeleton = { ...common("classes", name, slug), kind: "dnd5e.class", subclasses: [] } as unknown as Class;
  return { ...skeleton, ...classFields(blankClassDraft(name), skeleton, []) } as Class;
}
