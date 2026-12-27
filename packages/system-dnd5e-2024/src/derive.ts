import type { Dnd5eCharacterBuild, Dnd5eClass, Dnd5eItem, SkillId } from "@waystone/schema";
import {
  ABILITIES,
  type Ability,
  FEAT_EFFECTS,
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

/** Calculate the character sheet for `build` against `rules`. Pure: same inputs, same sheet. */
export function deriveSheet(build: Dnd5eCharacterBuild, rules: Rules): CharacterSheet {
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
  const featEffects = feats.map((f) => FEAT_EFFECTS[slugOf(f.feat.key)] ?? {});

  const level = build.classes.reduce((sum, c) => sum + c.level, 0);
  if (level < 1 || level > 20) issues.push({ code: "level-out-of-range", path: "/classes", params: { level } });
  const pb = proficiencyBonus(Math.min(level, 20));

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
      save: value(proficient ? [modPart(a), pbPart()] : [modPart(a)]),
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

  const skills = {} as Record<SkillId, SkillLine>;
  for (const s of SKILLS) {
    const level: ProficiencyLevel = expertise.has(s.id) && proficient.has(s.id) ? "expertise" : proficient.has(s.id) ? "proficient" : "none";
    const parts = [modPart(s.ability)];
    if (level !== "none") parts.push(pbPart(level === "expertise" ? 2 : 1));
    skills[s.id] = { ability: s.ability, proficiency: level, bonus: value(parts) };
  }
  const passivePerception = value([{ source: { type: "base" }, amount: 10 }, ...skills.perception.bonus.parts]);

  // --- Initiative ------------------------------------------------------------------------------
  const initiativeParts = [modPart("dex")];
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
  const speciesEffect = species ? SPECIES_EFFECTS[slugOf(species.key)] : undefined;
  if (species && speciesEffect?.hitPointsPerLevel) {
    hpParts.push({ source: { type: "species", key: species.key }, amount: speciesEffect.hitPointsPerLevel * level });
  }
  if (minimumBonus) hpParts.push({ source: { type: "minimum" }, amount: minimumBonus });

  // --- Size and speed --------------------------------------------------------------------------
  const sizes: string[] = species?.size.options ?? [];
  const size = build.species?.size ?? (sizes.length === 1 ? sizes[0] : undefined);
  if (build.species?.size && sizes.length && !sizes.includes(build.species.size)) {
    issues.push({ code: "species-size", path: "/species/size", params: { size: build.species.size } });
  }
  const speed = value(species ? [{ source: { type: "species", key: species.key }, amount: species.speed.feet ?? 30 }] : [{ source: { type: "base" }, amount: 30 }]);

  // --- Equipment, armor and Armor Class -----------------------------------------------------------
  const train = training(classes.map((c) => ({ cls: c.cls, ...(c.build.choices ? { choices: c.build.choices } : {}) })));
  const equipped = (build.equipment ?? []).flatMap((e, i) => {
    if (!e.item || !e.equipped) return [];
    const item = rules.items.get(e.item);
    if (!item) {
      unknown(`/equipment/${i}/item`, e.item);
      return [];
    }
    return [{ item, index: i }];
  });
  const armor = equipped.find((e) => e.item.armor && e.item.armor.category !== "Shield");
  const shield = equipped.find((e) => e.item.armor?.category === "Shield");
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
  }
  const bestAc = acCandidates.reduce((best, c) => (value(c).total > value(best).total ? c : best));
  const acParts = [...bestAc];
  if (shield?.item.armor) acParts.push({ source: { type: "item", key: shield.item.key }, amount: shield.item.armor.armorClass.bonus ?? 2 });
  if (armor) {
    feats.forEach((f, i) => {
      const bonus = featEffects[i]?.armoredAcBonus;
      if (bonus) acParts.push({ source: { type: "feat", key: f.feat.key }, amount: bonus });
    });
  }

  // --- Attacks ---------------------------------------------------------------------------------
  const masteries = new Set(
    classes.filter(({ build: c, cls }) => hasFeature(cls, "Weapon Mastery", c.level)).flatMap(({ build: c }) => c.weaponMasteries ?? []),
  );
  const attacks: Attack[] = [];
  for (const { item } of equipped) {
    const w = item.weapon;
    if (!w) continue;
    const props = (w.properties ?? []).map((p) => p.name);
    const kind = w.type === "Ranged" ? "ranged" : "melee";
    const ability: Ability = props.includes("Finesse") ? (mod("dex") > mod("str") ? "dex" : "str") : kind === "ranged" ? "dex" : "str";
    const isProficient = weaponProficient(item, train);
    const toHit: Part[] = [modPart(ability)];
    if (isProficient) toHit.push(pbPart());
    if (kind === "ranged") {
      feats.forEach((f, i) => {
        const bonus = featEffects[i]?.rangedAttackBonus;
        if (bonus) toHit.push({ source: { type: "feat", key: f.feat.key }, amount: bonus });
      });
    }
    const versatile = w.properties?.find((p) => p.name === "Versatile")?.damage;
    attacks.push({
      name: item.name,
      item: item.key,
      kind,
      ability,
      proficient: isProficient,
      toHit: value(toHit),
      damage: damageText(w.damage.dice ?? "", mod(ability), w.damage.type ?? ""),
      ...(versatile ? { versatileDamage: damageText(versatile, mod(ability), w.damage.type ?? "") } : {}),
      properties: props,
      ...(w.mastery && masteries.has(item.key) ? { mastery: w.mastery } : {}),
    });
  }
  attacks.push({
    name: "Unarmed Strike",
    kind: "melee",
    ability: "str",
    proficient: true,
    toHit: value([modPart("str"), pbPart()]),
    damage: `${Math.max(1 + mod("str"), 1)} Bludgeoning`,
    properties: [],
  });

  // --- Spellcasting ----------------------------------------------------------------------------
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
      attack: value([pbPart(), modPart(casting.ability)]),
      ...(row.Cantrips !== undefined ? { cantrips: cellNumber(row.Cantrips) } : {}),
      ...(row["Prepared Spells"] !== undefined ? { preparedSpells: cellNumber(row["Prepared Spells"]) } : {}),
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
  for (const { feat } of feats) features.push({ source: { type: "feat", key: feat.key }, name: feat.name, description: feat.description });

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
    speed,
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
    features,
    issues,
  };
}

/**
 * A memoised calculator for one set of rules: the same build object returns the same sheet, so
 * React views can recompute cheaply on every render (PLANNING.md §8.2: < 16 ms per edit).
 */
export function createCalculator(rules: Rules): (build: Dnd5eCharacterBuild) => CharacterSheet {
  const cache = new WeakMap<Dnd5eCharacterBuild, CharacterSheet>();
  return (build) => {
    let sheet = cache.get(build);
    if (!sheet) {
      sheet = deriveSheet(build, rules);
      cache.set(build, sheet);
    }
    return sheet;
  };
}
