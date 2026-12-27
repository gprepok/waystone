import type { Dnd5eCharacterBuild, Dnd5eClass, Dnd5eFeat, Dnd5eSubclass, SkillId } from "@waystone/schema";
import { type NamedChoice, classLevelOneChoices } from "./builder";
import { type Ability, SKILLS, abilityFromName, slugOf } from "./constants";
import { deriveSheet } from "./derive";
import type { Rules } from "./rules";

/**
 * What gaining a level brings (PLANNING.md Phase 2: the level-up flow), for any class: read from
 * the class table's "Class Features" column and the class's own columns, so every class works the
 * same way. The UI asks for the choices; `applyLevelUp` records the level itself.
 */

export interface LevelUpPlan {
  classKey: string;
  className: string;
  /** The class's level after levelling up (1 for a new class). */
  classLevel: number;
  /** The character's total level after levelling up. */
  totalLevel: number;
  /** Multiclassing into a class the character doesn't have yet. */
  isNewClass: boolean;
  /** Multiclassing needs 13+ in the primary abilities of every class involved. */
  prerequisites: { met: boolean; missing: { class: string; text: string }[] };
  hitDie: number;
  /** The fixed Hit Points for the level (before Constitution): die / 2 + 1. */
  fixedHitPoints: number;
  /** Features gained, class and subclass (if one is chosen). */
  features: { name: string; level: number; description: string; subclass?: boolean }[];
  /** This level grants the subclass. */
  subclass: boolean;
  subclassOptions: Dnd5eSubclass[];
  abilityScoreImprovement: boolean;
  /** General feats an Ability Score Improvement can be taken as instead. */
  generalFeats: Dnd5eFeat[];
  epicBoon: boolean;
  epicBoons: Dnd5eFeat[];
  fightingStyle: boolean;
  expertise: number;
  /** Weapon masteries gained (the class table's column grows, or a new class's first). */
  weaponMasteries: number;
  /** Eldritch Invocations gained, and those a Warlock of this level may take. */
  invocations: number;
  invocationOptions: string[];
  /** Metamagic options gained (2 at Sorcerer levels 2, 10 and 17), and the options. */
  metamagic: number;
  metamagicOptions: string[];
  /** A new class's level 1 choices (Divine Order, ...), and the multiclass skill (Bard, Ranger, Rogue). */
  classChoices: NamedChoice[];
  multiclassSkills?: { count: number; options: SkillId[] };
}

const featureNamesAt = (cls: Dnd5eClass, level: number): string[] => {
  const i = cls.featuresTable.columns.findIndex((c) => c.name === "Class Features");
  const row = cls.featuresTable.rows.find((r) => Number(r[0]) === level);
  return (row?.[i] ?? "").split(",").map((s) => s.trim()).filter((s) => s && !/^[—–-]$/.test(s));
};

const columnAt = (cls: Dnd5eClass, column: string, level: number): number => {
  const i = cls.featuresTable.columns.findIndex((c) => c.name === column);
  const row = cls.featuresTable.rows.find((r) => Number(r[0]) === level);
  const n = i >= 0 ? Number.parseInt(row?.[i] ?? "", 10) : Number.NaN;
  return Number.isFinite(n) ? n : 0;
};

/** "Level 5+ Warlock" -> 5 (0 when there's no level prerequisite). */
const requiredLevel = (prerequisite?: string) => Number(/Level (\d+)\+/.exec(prerequisite ?? "")?.[1] ?? 0);

/** Whether the scores meet a class's primary ability for multiclassing ("X or Y": either; "X and Y": both). */
function meetsPrimary(cls: Dnd5eClass, score: (a: Ability) => number): boolean {
  const text = cls.coreTraits.primaryAbility.text;
  const abilities = (cls.coreTraits.primaryAbility.abilities ?? []).map(abilityFromName).filter(Boolean) as Ability[];
  const ok = abilities.map((a) => score(a) >= 13);
  return /\bor\b/i.test(text) ? ok.some(Boolean) : ok.every(Boolean);
}

export function levelUpPlan(build: Dnd5eCharacterBuild, rules: Rules, classKey: string): LevelUpPlan {
  const cls = rules.classes.get(classKey);
  if (!cls) throw new Error(`Unknown class ${classKey}`);
  const existing = build.classes.find((c) => c.key === classKey);
  const classLevel = (existing?.level ?? 0) + 1;
  const totalLevel = build.classes.reduce((n, c) => n + c.level, 0) + 1;
  const isNewClass = !existing;
  const sheet = deriveSheet(build, rules);
  const score = (a: Ability) => sheet.abilities[a].score.total;

  const missing: { class: string; text: string }[] = [];
  if (isNewClass) {
    for (const c of [...build.classes.map((b) => rules.classes.get(b.key)), cls]) {
      if (c && !meetsPrimary(c, score)) missing.push({ class: c.key, text: c.coreTraits.primaryAbility.text });
    }
  }

  const names = featureNamesAt(cls, classLevel);
  const subclass = existing?.subclass ? rules.subclasses.get(existing.subclass) : undefined;
  const features = [
    ...cls.features.filter((f) => f.level === classLevel).map((f) => ({ name: f.name, level: f.level, description: f.description })),
    ...(subclass?.features ?? []).filter((f) => f.level === classLevel).map((f) => ({ name: f.name, level: f.level, description: f.description, subclass: true })),
  ];
  const levelOne = isNewClass ? classLevelOneChoices(cls) : undefined;
  const feats = [...rules.feats.values()];
  const invocationList = cls.optionLists?.find((l) => l.name.startsWith("Eldritch Invocation"));
  const metamagicList = cls.optionLists?.find((l) => l.name.startsWith("Metamagic"));
  const multiclassSkill = isNewClass && /proficiency in one skill/i.test(cls.asMulticlassCharacter ?? "");

  return {
    classKey,
    className: cls.name,
    classLevel,
    totalLevel,
    isNewClass,
    prerequisites: { met: missing.length === 0, missing },
    hitDie: cls.coreTraits.hitPointDie.die,
    fixedHitPoints: cls.coreTraits.hitPointDie.die / 2 + 1,
    features,
    subclass: names.some((n) => n === `${cls.name} Subclass`),
    subclassOptions: [...rules.subclasses.values()].filter((s) => s.class === classKey),
    abilityScoreImprovement: names.includes("Ability Score Improvement"),
    generalFeats: feats.filter((f) => f.category === "General" && requiredLevel(f.prerequisite) <= totalLevel),
    epicBoon: names.includes("Epic Boon"),
    epicBoons: feats.filter((f) => f.category === "Epic Boon"),
    fightingStyle: names.includes("Fighting Style") || Boolean(levelOne?.fightingStyle),
    expertise: names.includes("Expertise") || levelOne?.expertise ? 2 : 0,
    weaponMasteries: isNewClass ? (levelOne?.weaponMasteries ?? 0) : Math.max(0, columnAt(cls, "Weapon Mastery", classLevel) - columnAt(cls, "Weapon Mastery", classLevel - 1)),
    invocations: Math.max(0, columnAt(cls, "Eldritch Invocations", classLevel) - columnAt(cls, "Eldritch Invocations", classLevel - 1)),
    invocationOptions: (invocationList?.options ?? []).filter((o) => requiredLevel(o.prerequisite) <= classLevel).map((o) => o.name),
    metamagic: names.includes("Metamagic") ? 2 : 0,
    metamagicOptions: (metamagicList?.options ?? []).map((o) => o.name),
    classChoices: levelOne?.choices.filter((c) => c.id !== "eldritch-invocation") ?? [],
    ...(multiclassSkill
      ? {
          multiclassSkills: {
            count: 1,
            // A Bard may pick any skill; a Ranger or Rogue one from their list.
            options: slugOf(cls.key) === "bard" ? SKILLS.map((s) => s.id) : (levelOne?.skills.options ?? []),
          },
        }
      : {}),
  };
}

/**
 * The build with the level gained: the class's level goes up (or the class is added). A rolled
 * Hit Point value is recorded; a fixed one only when earlier levels were rolled, to keep them in order.
 */
export function applyLevelUp(build: Dnd5eCharacterBuild, classKey: string, hitPoints?: { rolled?: number; fixed: number }): Dnd5eCharacterBuild {
  const index = build.classes.findIndex((c) => c.key === classKey);
  const record = (rolls: number[] | undefined) => {
    if (hitPoints?.rolled !== undefined) return [...(rolls ?? []), hitPoints.rolled];
    return rolls?.length ? [...rolls, hitPoints?.fixed ?? 0] : rolls;
  };
  if (index < 0) {
    const rolls = record(undefined);
    const classes = [...build.classes, { key: classKey, level: 1, ...(rolls ? { hitPointRolls: rolls } : {}) }] as Dnd5eCharacterBuild["classes"];
    return { ...build, classes };
  }
  const classes = build.classes.map((c, i) => {
    if (i !== index) return c;
    const rolls = record(c.hitPointRolls);
    return { ...c, level: c.level + 1, ...(rolls ? { hitPointRolls: rolls } : {}) };
  }) as Dnd5eCharacterBuild["classes"];
  return { ...build, classes };
}
