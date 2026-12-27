import type { CharacterState, Dnd5eCharacterBuild, Dnd5eClass, Dnd5eItem, Dnd5eMagicItem, SkillId } from "@waystone/schema";
import {
  ABILITIES,
  ATTUNEMENT_LIMIT,
  type Ability,
  CARRY_MULTIPLIER,
  COIN_NAMES,
  EXTRA_CANTRIP_ORDERS,
  featEffect,
  magicItemEffect,
  ORDER_SKILL_BONUS,
  SPEED_ZERO_CONDITIONS,
  SPELLBOOK_CLASSES,
  SKILLS,
  SPECIES_EFFECTS,
  SPELLCASTING,
  UNARMORED_DEFENSE,
  abilityFromName,
  skillFromName,
  slugOf,
} from "./constants";
import type { Rules } from "./rules";
import type {
  AbilityLine,
  Attack,
  CharacterSheet,
  ClassResource,
  Feature,
  Issue,
  Part,
  ProficiencyLevel,
  SkillLine,
  Source,
  Spellcasting,
  Value,
} from "./sheet";

const value = (parts: Part[]): Value => ({
  total: parts.reduce((sum, p) => sum + p.amount, 0),
  parts: parts.filter((p) => p.amount !== 0 || p.source.type === "base"),
});

export const abilityModifier = (score: number) => Math.floor((score - 10) / 2);

/** Proficiency bonus by character level: +2 at 1–4, +3 at 5–8 ... +6 at 17–20. */
export const proficiencyBonus = (level: number) => Math.ceil(Math.max(level, 1) / 4) + 1;

const signed = (n: number) => (n >= 0 ? `+ ${n}` : `− ${Math.abs(n)}`);
const damageText = (dice: string, mod: number, type: string) => `${mod === 0 ? dice : `${dice} ${signed(mod)}`} ${type}`;

/** A number from a class table cell ("—", "–" and "" mean none). */
const cellNumber = (cell: string | undefined) => {
  const n = Number.parseInt(String(cell ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
};

/** The row of a class's features table for a class level. */
function tableRow(cls: Dnd5eClass, level: number): Record<string, string> {
  const row = cls.featuresTable.rows.find((r) => cellNumber(r[0]) === level) ?? [];
  const out: Record<string, string> = {};
  cls.featuresTable.columns.forEach((c, i) => {
    out[c.group ? `${c.group}:${c.name}` : c.name] = row[i] ?? "";
  });
  return out;
}

const hasFeature = (cls: Dnd5eClass, name: string, level: number) =>
  cls.features.some((f) => f.name === name && f.level <= level);

/** "1d8" -> 4.5 (the average roll), for picking the better of two dice. */
const average = (dice: string) => {
  const m = /^(\d+)d(\d+)$/.exec(dice.trim());
  return m ? (Number(m[1]) * (Number(m[2]) + 1)) / 2 : 0;
};

/** Class table columns that aren't level, proficiency, features or spellcasting: class resources. */
const NOT_RESOURCES = new Set(["Level", "Proficiency Bonus", "Class Features", "Cantrips", "Prepared Spells", "Spell Slots", "Slot Level"]);

interface Training {
  armor: Set<"light" | "medium" | "heavy" | "shields">;
  simple: boolean;
  martial: boolean;
  /** Martial weapons limited to these properties (e.g. Monk: Light), or null for all. */
  martialProperties: string[] | null;
}

function armorFromText(text: string, into: Training["armor"]) {
  const t = text.toLowerCase();
  if (/\blight\b/.test(t)) into.add("light");
  if (/\bmedium\b/.test(t)) into.add("medium");
  if (/\bheavy\b/.test(t)) into.add("heavy");
  if (/\bshields?\b/.test(t)) into.add("shields");
}

/** Weapon and armor training: all of the starting class's, the multiclassing subset of the others. */
function training(classes: { cls: Dnd5eClass; choices?: Record<string, string | undefined> }[]): Training {
  const result: Training = { armor: new Set(), simple: false, martial: false, martialProperties: [] };
  classes.forEach(({ cls }, i) => {
    if (i === 0) {
      const weapons = cls.coreTraits.weaponProficiencies?.text ?? "";
      if (/simple/i.test(weapons)) result.simple = true;
      const limited = /martial weapons that have the (.+?) propert/i.exec(weapons);
      if (limited?.[1]) {
        const props = limited[1].split(/\s+or\s+|,\s*/).map((p) => p.trim()).filter(Boolean);
        if (result.martialProperties) result.martialProperties.push(...props);
      } else if (/martial/i.test(weapons)) {
        result.martial = true;
      }
      armorFromText(cls.coreTraits.armorTraining?.text ?? "", result.armor);
    } else {
      const text = cls.asMulticlassCharacter ?? "";
      if (/proficiency with martial weapons/i.test(text)) result.martial = true;
      const armor = /training with ([^.]+)/i.exec(text);
      if (armor?.[1]) armorFromText(armor[1], result.armor);
    }
  });
  // Cleric Protector and Druid Warden (level 1 orders) add training.
  const first = classes[0];
  const order = first?.choices?.["divine-order"] ?? first?.choices?.["primal-order"];
  if (order === "Protector") {
    result.martial = true;
    result.armor.add("heavy");
  } else if (order === "Warden") {
    result.martial = true;
    result.armor.add("medium");
  }
  if (result.martial) result.martialProperties = null;
  return result;
}

function weaponProficient(item: Dnd5eItem, t: Training): boolean {
  const w = item.weapon;
  if (!w) return false;
  if (w.category === "Simple") return t.simple;
  if (t.martial) return true;
  const props = (w.properties ?? []).map((p) => p.name);
  return (t.martialProperties ?? []).some((p) => props.includes(p));
}

/** Keys of the weapons (in `rules`) the build is proficient with, e.g. for choosing masteries. */
export function proficientWeapons(build: Dnd5eCharacterBuild, rules: Rules): Set<string> {
  const classes = build.classes.flatMap((c) => {
    const cls = rules.classes.get(c.key);
    return cls ? [{ cls, ...(c.choices ? { choices: c.choices } : {}) }] : [];
  });
  const train = training(classes);
  return new Set([...rules.items.values()].filter((i) => weaponProficient(i, train)).map((i) => i.key));
}

/**
 * A magic weapon's or armor's bonus: its "+N" variant, or the "+N bonus to ..." its text gives
 * (e.g. a Sun Blade, Elven Chain). 0 when it has none.
 */
export function magicBonus(item: Dnd5eMagicItem, variant?: string): number {
  const fromVariant = /^\+(\d)$/.exec(variant ?? "");
  if (fromVariant) return Number(fromVariant[1]);
  if (item.rules?.bonus) return item.rules.bonus;
  const fromText = /\+(\d) bonus to (?:attack (?:rolls )?and damage rolls|(?:your )?Armor Class)/.exec(item.description ?? "");
  return fromText ? Number(fromText[1]) : 0;
}

/** A weapon, armor or Shield the character has equipped, with its magic (if any). */
interface Gear {
  index: number;
  item: Dnd5eItem;
  magic?: { entry: Dnd5eMagicItem; bonus: number; variant?: string };
}

/**
 * Calculate the character sheet for `build` against `rules`. Pure: same inputs, same sheet.
 * `state` (what changes in play) adds Exhaustion and conditions to the numbers.
 */
export function deriveSheet(build: Dnd5eCharacterBuild, rules: Rules, state?: CharacterState): CharacterSheet {
  const issues: Issue[] = [];
  const unknown = (path: string, key: string) => issues.push({ code: "unknown-content", path, params: { key } });

  // --- Content -------------------------------------------------------------------------------
  const species = build.species ? rules.species.get(build.species.key) : undefined;
  if (build.species && !species) unknown("/species/key", build.species.key);
  const background = build.background ? rules.backgrounds.get(build.background.key) : undefined;
  if (build.background && !background) unknown("/background/key", build.background.key);
  const classes = build.classes.flatMap((c, i) => {
    const cls = rules.classes.get(c.key);
    if (!cls) {
      unknown(`/classes/${i}/key`, c.key);
      return [];
    }
    const subclass = c.subclass ? rules.subclasses.get(c.subclass) : undefined;
    if (c.subclass && !subclass) unknown(`/classes/${i}/subclass`, c.subclass);
    return [{ build: c, cls, subclass, index: i }];
  });
  const feats = (build.feats ?? []).flatMap((f, i) => {
    const feat = rules.feats.get(f.key);
    if (!feat) {
      unknown(`/feats/${i}/key`, f.key);
      return [];
    }
    return [{ build: f, feat }];
  });
  const featEffects = feats.map((f) => featEffect(f.feat));

  const level = build.classes.reduce((sum, c) => sum + c.level, 0);
  if (level < 1 || level > 20) issues.push({ code: "level-out-of-range", path: "/classes", params: { level } });
  const pb = proficiencyBonus(Math.min(level, 20));

  // --- Equipment and magic items ----------------------------------------------------------------
  const gear: Gear[] = [];
  const activeMagic: { entry: Dnd5eMagicItem; variant?: string; index: number }[] = [];
  let attuned = 0;
  (build.equipment ?? []).forEach((e, i) => {
    if (!e.item) return;
    const mundane = rules.items.get(e.item);
    const magic = rules.magicItems.get(e.item);
    if (!mundane && !magic) {
      if (e.equipped) unknown(`/equipment/${i}/item`, e.item);
      return;
    }
    if (magic && e.attuned) attuned++;
    if (!e.equipped) return;
    if (mundane) {
      gear.push({ index: i, item: mundane });
      return;
    }
    // A magic item that needs attunement does nothing until it is attuned.
    if (!magic || (magic.attunement.required && !e.attuned)) return;
    activeMagic.push({ entry: magic, index: i, ...(e.variant ? { variant: e.variant } : {}) });
    const base = e.base ? rules.items.get(e.base) : undefined;
    if (e.base && !base) unknown(`/equipment/${i}/base`, e.base);
    if (base) gear.push({ index: i, item: base, magic: { entry: magic, bonus: magicBonus(magic, e.variant), ...(e.variant ? { variant: e.variant } : {}) } });
  });
  if (attuned > ATTUNEMENT_LIMIT) {
    issues.push({ code: "attunement-limit", path: "/equipment", params: { count: attuned, limit: ATTUNEMENT_LIMIT } });
  }
  const magicEffects = activeMagic.map((m) => ({ ...m, effect: magicItemEffect(m.entry) }));
  const exhaustion = Math.min(Math.max(state?.exhaustion ?? 0, 0), 6);
  // Exhaustion: every D20 Test is reduced by 2 per level.
  const exhaustionPart = (): Part[] => (exhaustion ? [{ source: { type: "condition", name: "Exhaustion" }, amount: -2 * exhaustion }] : []);

  // --- Ability scores ------------------------------------------------------------------------
  const increases: { source: Source; amounts: Partial<Record<Ability, number>>; max: number }[] = [];
  if (build.background?.abilityIncreases) {
    const inc = build.background.abilityIncreases;
    const allowed = new Set((background?.abilityScores ?? []).map(abilityFromName));
    const amounts = Object.values(inc).sort();
    const shapeOk = JSON.stringify(amounts) === "[1,2]" || JSON.stringify(amounts) === "[1,1,1]";
    if (!shapeOk || (background && Object.keys(inc).some((a) => !allowed.has(a as Ability)))) {
      issues.push({ code: "background-increases", path: "/background/abilityIncreases" });
    }
    increases.push({ source: { type: "background", key: build.background.key }, amounts: inc, max: 20 });
  }
  for (const f of feats) {
    if (f.build.abilityIncreases) {
      // Epic Boons raise a score up to 30; everything else up to 20.
      const max = f.feat.category === "Epic Boon" ? 30 : 20;
      increases.push({ source: { type: "feat", key: f.feat.key }, amounts: f.build.abilityIncreases, max });
    }
  }
  const scores = {} as Record<Ability, Value>;
  for (const a of ABILITIES) {
    const base = build.abilityScores.base[a];
    const parts: Part[] = [{ source: { type: "base" }, amount: base }];
    let score = base;
    for (const inc of increases) {
      const wanted = inc.amounts[a] ?? 0;
      const applied = Math.max(0, Math.min(wanted, inc.max - score));
      if (applied) parts.push({ source: inc.source, amount: applied });
      score += applied;
    }
    // Items that set a score (Gauntlets of Ogre Power: Strength 19) only help a lower score.
    for (const m of magicEffects) {
      const set = m.effect.setScore ?? (m.effect.setScoreByVariant ? ([m.effect.setScoreByVariant[0], m.effect.setScoreByVariant[1][m.variant ?? ""] ?? 0] as const) : undefined);
      if (set && set[0] === a && set[1] > score) {
        parts.push({ source: { type: "item", key: m.entry.key }, amount: set[1] - score });
        score = set[1];
      }
    }
    scores[a] = value(parts);
  }
  const mod = (a: Ability) => abilityModifier(scores[a].total);
  const modPart = (a: Ability): Part => ({ source: { type: "ability", ability: a }, amount: mod(a) });
  const pbPart = (multiplier = 1): Part => ({ source: { type: "proficiency", ...(multiplier !== 1 ? { multiplier } : {}) }, amount: pb * multiplier });

  // --- Saving throws (from the starting class only) ---------------------------------------------
  const saveProficiencies = new Set(
    (classes[0]?.cls.coreTraits.savingThrows.abilities ?? []).map(abilityFromName).filter(Boolean) as Ability[],
  );
  const abilities = {} as Record<Ability, AbilityLine>;
  for (const a of ABILITIES) {
    const proficient = saveProficiencies.has(a);
    abilities[a] = {
      score: scores[a],
      modifier: mod(a),
      save: value([
        modPart(a),
        ...(proficient ? [pbPart()] : []),
        ...magicEffects.flatMap((m) => (m.effect.saves ? [{ source: { type: "item" as const, key: m.entry.key }, amount: m.effect.saves }] : [])),
        ...exhaustionPart(),
      ]),
      saveProficient: proficient,
    };
  }

  // --- Skills ----------------------------------------------------------------------------------
  const proficient = new Map<SkillId, number>(); // skill -> number of sources (duplicates are flagged)
  const addSkill = (skill: SkillId | undefined, path: string) => {
    if (!skill) return;
    const n = proficient.get(skill) ?? 0;
    if (n > 0) issues.push({ code: "duplicate-proficiency", path, params: { skill } });
    proficient.set(skill, n + 1);
  };
  for (const name of background?.skills ?? []) addSkill(skillFromName(name), "/background/key");
  (build.species?.skills ?? []).forEach((s) => addSkill(s, "/species/skills"));
  classes.forEach(({ build: c, cls, index }) => {
    const offered = new Set((cls.coreTraits.skillProficiencies.options ?? []).map(skillFromName));
    const chosen = c.skills ?? [];
    // Only the starting class grants its full skill choice; Bard, Ranger and Rogue grant one when multiclassing.
    const expected = index === 0 ? (cls.coreTraits.skillProficiencies.choose ?? 0) : /proficiency in one skill/i.test(cls.asMulticlassCharacter ?? "") ? 1 : 0;
    if (chosen.length !== expected) {
      issues.push({ code: "class-skill-count", path: `/classes/${index}/skills`, params: { expected, chosen: chosen.length } });
    }
    chosen.forEach((s, j) => {
      // Bard multiclassing allows any skill.
      if (offered.size && !offered.has(s) && !(index > 0 && slugOf(cls.key) === "bard")) {
        issues.push({ code: "class-skill-not-offered", path: `/classes/${index}/skills/${j}`, params: { skill: s } });
      }
      addSkill(s, `/classes/${index}/skills/${j}`);
    });
  });
  feats.forEach((f, i) => (f.build.skills ?? []).forEach((s, j) => addSkill(s, `/feats/${i}/skills/${j}`)));
  const expertise = new Set(build.classes.flatMap((c) => c.expertise ?? []));

  // Bard Jack of All Trades: half the Proficiency Bonus (rounded down) on skills you lack.
  const jack = classes.find(({ build: c, cls }) => hasFeature(cls, "Jack of All Trades", c.level));
  // Cleric Thaumaturge and Druid Magician: Wisdom (minimum +1) on two Intelligence skills.
  const orderBonus = new Map<SkillId, Part>();
  for (const { build: c, cls } of classes) {
    const order = c.choices?.["divine-order"] ?? c.choices?.["primal-order"];
    const bonusSkills = ORDER_SKILL_BONUS[order ?? ""];
    if (!bonusSkills) continue;
    for (const skill of bonusSkills) {
      orderBonus.set(skill, { source: { type: "feature", key: cls.key, name: order! }, amount: Math.max(1, mod("wis")) });
    }
  }

  const skills = {} as Record<SkillId, SkillLine>;
  for (const s of SKILLS) {
    const level: ProficiencyLevel = expertise.has(s.id) && proficient.has(s.id) ? "expertise" : proficient.has(s.id) ? "proficient" : "none";
    const parts = [modPart(s.ability)];
    if (level !== "none") parts.push(pbPart(level === "expertise" ? 2 : 1));
    else if (jack) parts.push({ source: { type: "feature", key: jack.cls.key, name: "Jack of All Trades" }, amount: Math.floor(pb / 2) });
    const order = orderBonus.get(s.id);
    if (order) parts.push(order);
    parts.push(...exhaustionPart());
    skills[s.id] = { ability: s.ability, proficiency: level, bonus: value(parts) };
  }
  // A passive score isn't a roll, so Exhaustion (which reduces D20 rolls) leaves it alone.
  const passivePerception = value([
    { source: { type: "base" }, amount: 10 },
    ...skills.perception.bonus.parts.filter((p) => p.source.type !== "condition"),
  ]);

  // --- Initiative ------------------------------------------------------------------------------
  const initiativeParts = [modPart("dex"), ...exhaustionPart()];
  feats.forEach((f, i) => {
    if (featEffects[i]?.initiativeAddsProficiency) initiativeParts.push({ source: { type: "feat", key: f.feat.key }, amount: pb });
  });

  // --- Hit Points ------------------------------------------------------------------------------
  const hitDice = new Map<number, number>();
  let dieTotal = 0;
  let minimumBonus = 0;
  const conMod = mod("con");
  classes.forEach(({ build: c, cls, index }) => {
    const die = cls.coreTraits.hitPointDie.die;
    hitDice.set(die, (hitDice.get(die) ?? 0) + c.level);
    const rolls = c.hitPointRolls ?? [];
    for (let l = 1; l <= c.level; l++) {
      const first = index === 0 && l === 1;
      // Rolls cover this class's levels in order, leaving out the character's very first level.
      const roll = rolls[index === 0 ? l - 2 : l - 1];
      const gained = first ? die : Math.min(roll ?? die / 2 + 1, die);
      dieTotal += gained;
      if (gained + conMod < 1) minimumBonus += 1 - (gained + conMod); // at least 1 HP per level
    }
  });
  const hpParts: Part[] = classes.length
    ? [{ source: { type: "class", key: classes[0]!.cls.key }, amount: dieTotal }, { source: { type: "ability", ability: "con" }, amount: conMod * level }]
    : [];
  const speciesEffect = species
    ? (species.rules ?? (species.key.startsWith("srd-5.2:species:") ? SPECIES_EFFECTS[slugOf(species.key)] : undefined))
    : undefined;
  if (species && speciesEffect?.hitPointsPerLevel) {
    hpParts.push({ source: { type: "species", key: species.key }, amount: speciesEffect.hitPointsPerLevel * level });
  }
  feats.forEach((f, i) => {
    const perLevel = featEffects[i]?.hitPointsPerLevel;
    if (perLevel) hpParts.push({ source: { type: "feat", key: f.feat.key }, amount: perLevel * level });
  });
  // Draconic Resilience (Draconic Sorcery, level 3): +1 Hit Point per Sorcerer level.
  const draconic = classes.find(({ build: c, subclass }) => subclass?.features.some((f) => f.name === "Draconic Resilience" && f.level <= c.level));
  if (draconic?.subclass) {
    hpParts.push({ source: { type: "feature", key: draconic.subclass.key, name: "Draconic Resilience" }, amount: draconic.build.level });
  }
  if (minimumBonus) hpParts.push({ source: { type: "minimum" }, amount: minimumBonus });

  // --- Size and speed --------------------------------------------------------------------------
  const sizes: string[] = species?.size.options ?? [];
  const size = build.species?.size ?? (sizes.length === 1 ? sizes[0] : undefined);
  if (build.species?.size && sizes.length && !sizes.includes(build.species.size)) {
    issues.push({ code: "species-size", path: "/species/size", params: { size: build.species.size } });
  }
  const speedParts: Part[] = species ? [{ source: { type: "species", key: species.key }, amount: species.speed.feet ?? 30 }] : [{ source: { type: "base" }, amount: 30 }];

  // --- Equipment, armor and Armor Class -----------------------------------------------------------
  const train = training(classes.map((c) => ({ cls: c.cls, ...(c.build.choices ? { choices: c.build.choices } : {}) })));
  const armor = gear.find((e) => e.item.armor && e.item.armor.category !== "Shield");
  const shield = gear.find((e) => e.item.armor?.category === "Shield");
  for (const e of [armor, shield]) {
    const category = e?.item.armor?.category.toLowerCase();
    const needed = category === "shield" ? "shields" : category;
    if (e && needed && !train.armor.has(needed as "light")) {
      issues.push({ code: "untrained-armor", path: `/equipment/${e.index}`, params: { item: e.item.key } });
    }
  }
  const acCandidates: Part[][] = [];
  if (armor?.item.armor) {
    const ac = armor.item.armor.armorClass;
    const dex = ac.addDex ? Math.min(mod("dex"), ac.maxDex ?? Infinity) : 0;
    acCandidates.push([{ source: { type: "item", key: armor.item.key }, amount: ac.base ?? 10 }, ...(ac.addDex ? [{ source: { type: "ability" as const, ability: "dex" as const }, amount: dex }] : [])]);
  } else {
    acCandidates.push([{ source: { type: "base" }, amount: 10 }, modPart("dex")]);
    for (const { build: c, cls } of classes) {
      const ud = UNARMORED_DEFENSE[slugOf(cls.key)];
      if (ud && hasFeature(cls, "Unarmored Defense", c.level) && (ud.allowsShield || !shield)) {
        acCandidates.push([{ source: { type: "base" }, amount: 10 }, modPart("dex"), { source: { type: "feature", key: cls.key, name: "Unarmored Defense" }, amount: mod(ud.ability) }]);
      }
    }
    if (draconic?.subclass) {
      // 10 + Dex + Cha while not wearing armor (a Shield still adds its bonus).
      acCandidates.push([{ source: { type: "base" }, amount: 10 }, modPart("dex"), { source: { type: "feature", key: draconic.subclass.key, name: "Draconic Resilience" }, amount: mod("cha") }]);
    }
  }
  const bestAc = acCandidates.reduce((best, c) => (value(c).total > value(best).total ? c : best));
  const acParts = [...bestAc];
  if (shield?.item.armor) acParts.push({ source: { type: "item", key: shield.item.key }, amount: shield.item.armor.armorClass.bonus ?? 2 });
  // Magic armor and shields add their bonus; rings, cloaks and bracers theirs.
  for (const g of [armor, shield]) {
    if (g?.magic?.bonus) acParts.push({ source: { type: "item", key: g.magic.entry.key }, amount: g.magic.bonus });
  }
  for (const m of magicEffects) {
    if (m.effect.armorClass) acParts.push({ source: { type: "item", key: m.entry.key }, amount: m.effect.armorClass });
    if (m.effect.unarmoredArmorClass && !armor && !shield) acParts.push({ source: { type: "item", key: m.entry.key }, amount: m.effect.unarmoredArmorClass });
  }
  if (armor) {
    feats.forEach((f, i) => {
      const bonus = featEffects[i]?.armoredAcBonus;
      if (bonus) acParts.push({ source: { type: "feat", key: f.feat.key }, amount: bonus });
    });
  }

  // Monk features that need no armor and no Shield.
  const monk = !armor && !shield ? classes.find(({ cls }) => slugOf(cls.key) === "monk") : undefined;
  const monkRow = monk ? tableRow(monk.cls, monk.build.level) : undefined;
  if (monk && monkRow && hasFeature(monk.cls, "Unarmored Movement", monk.build.level)) {
    const extra = cellNumber(monkRow["Unarmored Movement"]);
    if (extra) speedParts.push({ source: { type: "feature", key: monk.cls.key, name: "Unarmored Movement" }, amount: extra });
  }
  // Martial Arts: the Martial Arts die and Dexterity for Unarmed Strikes and Monk weapons.
  const martialArtsDie = monk && monkRow && hasFeature(monk.cls, "Martial Arts", monk.build.level) ? monkRow["Martial Arts"]?.trim() : undefined;
  const isMonkWeapon = (item: Dnd5eItem) =>
    item.weapon?.type === "Melee" && (item.weapon.category === "Simple" || (item.weapon.properties ?? []).some((p) => p.name === "Light"));

  // --- Attacks ---------------------------------------------------------------------------------
  const masteries = new Set(
    classes.filter(({ build: c, cls }) => hasFeature(cls, "Weapon Mastery", c.level)).flatMap(({ build: c }) => c.weaponMasteries ?? []),
  );
  const attacks: Attack[] = [];
  for (const { item, magic } of gear) {
    const w = item.weapon;
    if (!w) continue;
    const props = (w.properties ?? []).map((p) => p.name);
    const kind = w.type === "Ranged" ? "ranged" : "melee";
    const monkWeapon = Boolean(martialArtsDie) && isMonkWeapon(item);
    const ability: Ability =
      props.includes("Finesse") || monkWeapon ? (mod("dex") > mod("str") ? "dex" : "str") : kind === "ranged" ? "dex" : "str";
    const dice = monkWeapon && martialArtsDie && average(martialArtsDie) > average(w.damage.dice ?? "") ? martialArtsDie : (w.damage.dice ?? "");
    const isProficient = weaponProficient(item, train);
    const toHit: Part[] = [modPart(ability)];
    if (isProficient) toHit.push(pbPart());
    const bonus = magic?.bonus ?? 0;
    if (bonus) toHit.push({ source: { type: "item", key: magic!.entry.key }, amount: bonus });
    toHit.push(...exhaustionPart());
    if (kind === "ranged") {
      feats.forEach((f, i) => {
        const bonus = featEffects[i]?.rangedAttackBonus;
        if (bonus) toHit.push({ source: { type: "feat", key: f.feat.key }, amount: bonus });
      });
    }
    const versatile = w.properties?.find((p) => p.name === "Versatile")?.damage;
    attacks.push({
      // "Longsword +1" for a generic magic weapon, "Sun Blade (Longsword)" for a named one.
      name: magic ? (magic.entry.name.startsWith("Weapon,") ? `${item.name} ${magic.variant ?? ""}`.trim() : `${magic.entry.name} (${item.name})`) : item.name,
      item: magic?.entry.key ?? item.key,
      kind,
      ability,
      proficient: isProficient,
      toHit: value(toHit),
      damage: damageText(dice, mod(ability) + bonus, w.damage.type ?? ""),
      ...(versatile ? { versatileDamage: damageText(versatile, mod(ability) + bonus, w.damage.type ?? "") } : {}),
      properties: props,
      ...(w.mastery && masteries.has(item.key) ? { mastery: w.mastery } : {}),
    });
  }
  const unarmedAbility: Ability = martialArtsDie && mod("dex") > mod("str") ? "dex" : "str";
  attacks.push({
    name: "Unarmed Strike",
    kind: "melee",
    ability: unarmedAbility,
    proficient: true,
    toHit: value([modPart(unarmedAbility), pbPart(), ...exhaustionPart()]),
    damage: martialArtsDie
      ? damageText(martialArtsDie, mod(unarmedAbility), "Bludgeoning")
      : `${Math.max(1 + mod("str"), 1)} Bludgeoning`,
    properties: [],
  });

  // --- Spellcasting ----------------------------------------------------------------------------
  const spellAttackBonus: Part[] = magicEffects.flatMap((m) => {
    const amount = m.effect.spellAttack ?? (m.effect.spellAttackFromVariant ? magicBonus(m.entry, m.variant) : 0);
    return amount ? [{ source: { type: "item" as const, key: m.entry.key }, amount }] : [];
  });
  const spellcasting: Spellcasting[] = [];
  let casterLevel = 0;
  const slotClasses: { cls: Dnd5eClass; level: number }[] = [];
  let pactMagic: CharacterSheet["pactMagic"];
  for (const { build: c, cls } of classes) {
    const casting = SPELLCASTING[slugOf(cls.key)];
    if (!casting || !(hasFeature(cls, "Spellcasting", c.level) || hasFeature(cls, "Pact Magic", c.level))) continue;
    const row = tableRow(cls, c.level);
    spellcasting.push({
      class: cls.key,
      ability: casting.ability,
      saveDc: value([{ source: { type: "base" }, amount: 8 }, pbPart(), modPart(casting.ability)]),
      attack: value([pbPart(), modPart(casting.ability), ...spellAttackBonus, ...exhaustionPart()]),
      ...(row.Cantrips !== undefined
        ? { cantrips: cellNumber(row.Cantrips) + (EXTRA_CANTRIP_ORDERS.has(c.choices?.["divine-order"] ?? c.choices?.["primal-order"] ?? "") ? 1 : 0) }
        : {}),
      ...(row["Prepared Spells"] !== undefined ? { preparedSpells: cellNumber(row["Prepared Spells"]) } : {}),
      ...(hasFeature(cls, "Spellcasting", c.level) && SPELLBOOK_CLASSES.has(slugOf(cls.key)) ? { spellbook: 6 + 2 * (c.level - 1) } : {}),
    });
    if (casting.progression === "pact") {
      pactMagic = { slots: cellNumber(row["Spell Slots"]), slotLevel: cellNumber(row["Slot Level"]) };
    } else {
      casterLevel += casting.progression === "full" ? c.level : Math.ceil(c.level / 2);
      slotClasses.push({ cls, level: c.level });
    }
  }
  let spellSlots = Array<number>(9).fill(0);
  if (slotClasses.length === 1) {
    // A single spellcasting class uses its own table.
    const { cls, level: l } = slotClasses[0]!;
    const row = tableRow(cls, l);
    spellSlots = spellSlots.map((_, i) => cellNumber(row[`Spell Slots per Spell Level:${i + 1}`]));
  } else if (slotClasses.length > 1) {
    const row = rules.multiclassSlots.find((r) => cellNumber(r[0]) === casterLevel) ?? [];
    spellSlots = spellSlots.map((_, i) => cellNumber(row[i + 1]));
  }

  // --- Spell choices --------------------------------------------------------------------------
  // Each class prepares from its own list, up to the highest level its own table gives slots for.
  const highestSpellLevel = (cls: Dnd5eClass, classLevel: number) => {
    const row = tableRow(cls, classLevel);
    let highest = cellNumber(row["Slot Level"]);
    for (let l = 1; l <= 9; l++) if (cellNumber(row[`Spell Slots per Spell Level:${l}`]) > 0) highest = Math.max(highest, l);
    return highest;
  };
  const spellsOf = (build.spells ?? []).map((sp, index) => ({ sp, index, spell: rules.spells.get(sp.key) }));
  for (const { sp, index, spell } of spellsOf) {
    const path = `/spells/${index}`;
    if (!spell) {
      unknown(`${path}/key`, sp.key);
      continue;
    }
    if (sp.class) {
      const entry = classes.find((c) => c.cls.key === sp.class);
      const casting = spellcasting.find((c) => c.class === sp.class);
      if (!entry || !casting) {
        issues.push({ code: "spell-class-cannot-cast", path, params: { spell: spell.key, class: sp.class } });
      } else if (!spell.classes.includes(entry.cls.name)) {
        issues.push({ code: "spell-not-on-list", path, params: { spell: spell.key, list: entry.cls.name } });
      } else if (spell.level > highestSpellLevel(entry.cls, entry.build.level)) {
        issues.push({ code: "spell-level-too-high", path, params: { spell: spell.key, level: spell.level } });
      }
    }
  }
  for (const casting of spellcasting) {
    const mine = spellsOf.filter((x) => x.sp.class === casting.class && x.spell);
    const cantrips = mine.filter((x) => x.spell?.level === 0).length;
    const wizard = casting.spellbook !== undefined;
    // A Wizard prepares from their spellbook (prepared: true); other classes from their whole list.
    const prepared = mine.filter((x) => (x.spell?.level ?? 0) > 0 && (!wizard || x.sp.prepared)).length;
    if (casting.cantrips !== undefined && cantrips > casting.cantrips) {
      issues.push({ code: "too-many-cantrips", path: "/spells", params: { class: casting.class, count: cantrips, max: casting.cantrips } });
    }
    if (casting.preparedSpells !== undefined && prepared > casting.preparedSpells) {
      issues.push({ code: "too-many-prepared", path: "/spells", params: { class: casting.class, count: prepared, max: casting.preparedSpells } });
    }
  }
  // Magic Initiate: two cantrips and one level 1 spell from one list.
  feats.forEach(({ build: f, feat }) => {
    if (slugOf(feat.key) !== "magic-initiate") return;
    const list = f.source === "background" ? background?.feat.option : f.choices?.["spell-list"];
    const mine = spellsOf.filter((x) => x.sp.feat === feat.key && x.spell);
    for (const { index, spell } of mine) {
      if (list && !spell?.classes.includes(list)) issues.push({ code: "spell-not-on-list", path: `/spells/${index}`, params: { spell: spell!.key, list } });
      else if ((spell?.level ?? 0) > 1) issues.push({ code: "spell-level-too-high", path: `/spells/${index}`, params: { spell: spell!.key, level: spell!.level } });
    }
    const cantrips = mine.filter((x) => x.spell?.level === 0).length;
    const levelOne = mine.length - cantrips;
    if (cantrips > 2 || levelOne > 1) issues.push({ code: "feat-spell-count", path: "/spells", params: { feat: feat.key } });
  });

  // --- Speed in play, and what the character carries --------------------------------------------
  const walking = value(speedParts).total;
  if (exhaustion) speedParts.push({ source: { type: "condition", name: "Exhaustion" }, amount: -Math.min(5 * exhaustion, walking) });
  const stopped = (state?.conditions ?? []).find((c) => SPEED_ZERO_CONDITIONS.has(c));
  if (stopped) speedParts.push({ source: { type: "condition", name: stopped }, amount: -value(speedParts).total });

  let weight = 0;
  for (const e of build.equipment ?? []) {
    const lb = e.item ? (rules.items.get(e.item)?.weight?.lb ?? 0) : 0;
    weight += e.item ? lb * e.quantity : COIN_NAMES.has((e.name ?? "").trim().toUpperCase()) ? e.quantity / 50 : 0;
  }
  const carrying = {
    weight: Math.round(weight * 100) / 100,
    capacity: scores.str.total * 15 * (CARRY_MULTIPLIER[size ?? "Medium"] ?? 1),
  };

  // --- Class resources (Rages, Sneak Attack, Focus Points...): the class table's other columns ------
  const resources: ClassResource[] = [];
  for (const { build: c, cls } of classes) {
    const row = tableRow(cls, c.level);
    for (const column of cls.featuresTable.columns) {
      if (column.group || NOT_RESOURCES.has(column.name)) continue;
      const cell = (row[column.name] ?? "").trim();
      if (!cell || /^[—–-]$/.test(cell)) continue; // not yet at this level
      resources.push({ class: cls.key, name: column.name, value: cell });
    }
  }

  // --- Features --------------------------------------------------------------------------------
  const features: Feature[] = [];
  for (const { build: c, cls, subclass } of classes) {
    for (const f of cls.features) {
      if (f.level <= c.level) features.push({ source: { type: "class", key: cls.key }, name: f.name, level: f.level, description: f.description });
    }
    for (const f of subclass?.features ?? []) {
      if (f.level <= c.level) features.push({ source: { type: "class", key: subclass!.key }, name: f.name, level: f.level, description: f.description });
    }
  }
  for (const t of species?.traits ?? []) features.push({ source: { type: "species", key: species!.key }, name: t.name, description: t.description });
  for (const { feat } of feats) features.push({ source: { type: "feat", key: feat.key }, name: feat.name, description: feat.description ?? "" });

  const armorNames = { light: "Light armor", medium: "Medium armor", heavy: "Heavy armor", shields: "Shields" } as const;
  const weapons = [
    ...(train.simple ? ["Simple weapons"] : []),
    ...(train.martial ? ["Martial weapons"] : train.martialProperties?.length ? [`Martial weapons (${train.martialProperties.join(" or ")})`] : []),
  ];

  return {
    level,
    proficiencyBonus: pb,
    abilities,
    skills,
    passivePerception,
    initiative: value(initiativeParts),
    armorClass: value(acParts),
    speed: value(speedParts),
    ...(size ? { size } : {}),
    hitPoints: value(hpParts),
    hitDice: [...hitDice].sort((a, b) => b[0] - a[0]).map(([die, count]) => ({ die, count })),
    attacks,
    spellcasting,
    spellSlots,
    ...(pactMagic ? { pactMagic } : {}),
    proficiencies: {
      armor: (["light", "medium", "heavy", "shields"] as const).filter((a) => train.armor.has(a)).map((a) => armorNames[a]),
      weapons,
      tools: [...(background?.tool ? [background.tool] : []), ...(build.tools ?? [])],
      languages: build.languages ?? [],
    },
    resources,
    attunement: { count: attuned, limit: ATTUNEMENT_LIMIT },
    carrying,
    exhaustion,
    features,
    issues,
  };
}

/**
 * A memoised calculator for one set of rules: the same build object returns the same sheet, so
 * React views can recompute cheaply on every render (PLANNING.md §8.2: < 16 ms per edit).
 */
export function createCalculator(rules: Rules): (build: Dnd5eCharacterBuild, state?: CharacterState) => CharacterSheet {
  const plain = new WeakMap<Dnd5eCharacterBuild, CharacterSheet>();
  const withState = new WeakMap<Dnd5eCharacterBuild, WeakMap<CharacterState, CharacterSheet>>();
  return (build, state) => {
    if (!state) {
      let sheet = plain.get(build);
      if (!sheet) plain.set(build, (sheet = deriveSheet(build, rules)));
      return sheet;
    }
    let byState = withState.get(build);
    if (!byState) withState.set(build, (byState = new WeakMap()));
    let sheet = byState.get(state);
    if (!sheet) byState.set(state, (sheet = deriveSheet(build, rules, state)));
    return sheet;
  };
}
