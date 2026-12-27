import type { BuildFeat, BuildSpell, Dnd5eCharacterBuild, SkillId } from "@waystone/schema";
import { type Ability, type LevelUpPlan, applyLevelUp, featChoices } from "@waystone/system-dnd5e-2024";

/** The player's answers to a level's choices (see `LevelUpPlan`). */
export interface LevelChoices {
  hitPoints: { mode: "fixed" | "rolled"; roll: string };
  subclass: string;
  /** Ability Score Improvement as such ("asi"), or a feat instead ("feat"). */
  improvement: { mode: "asi" | "feat"; feat: string; increases: Partial<Record<Ability, number>>; skills?: SkillId[] };
  epicBoon: { feat: string; ability: Ability | "" };
  fightingStyle: string;
  expertise: SkillId[];
  masteries: string[];
  invocations: string[];
  metamagic: string[];
  skills: SkillId[];
  classChoices: Record<string, string>;
  /** The whole spell list after the level, once the Spells step has been visited. */
  spells?: BuildSpell[];
}

export const emptyChoices = (): LevelChoices => ({
  hitPoints: { mode: "fixed", roll: "" },
  subclass: "",
  improvement: { mode: "asi", feat: "", increases: {} },
  epicBoon: { feat: "", ability: "" },
  fightingStyle: "",
  expertise: [],
  masteries: [],
  invocations: [],
  metamagic: [],
  skills: [],
  classChoices: {},
});

const ASI_FEAT = "srd-5.2:feat:ability-score-improvement";

/** Count the `prefix`, `prefix-2`, ... choices a class already has. */
const countChoices = (choices: Record<string, string | undefined> | undefined, prefix: string) =>
  Object.keys(choices ?? {}).filter((k) => k === prefix || k.startsWith(`${prefix}-`)).length;

/** The build after the level, with the player's choices applied. */
export function composeLevelUp(original: Dnd5eCharacterBuild, plan: LevelUpPlan, c: LevelChoices): Dnd5eCharacterBuild {
  const roll = Number.parseInt(c.hitPoints.roll, 10);
  const rolled = c.hitPoints.mode === "rolled" && roll >= 1 && roll <= plan.hitDie ? roll : undefined;
  const levelled = applyLevelUp(original, plan.classKey, { fixed: plan.fixedHitPoints, ...(rolled !== undefined ? { rolled } : {}) });

  const classes = levelled.classes.map((entry) => {
    if (entry.key !== plan.classKey) return entry;
    const choices: Record<string, string | undefined> = { ...entry.choices, ...c.classChoices };
    const nInvocations = countChoices(entry.choices, "eldritch-invocation");
    c.invocations.forEach((name, i) => {
      const n = nInvocations + i + 1;
      choices[n === 1 ? "eldritch-invocation" : `eldritch-invocation-${n}`] = name;
    });
    const nMetamagic = countChoices(entry.choices, "metamagic");
    c.metamagic.forEach((name, i) => {
      choices[`metamagic-${nMetamagic + i + 1}`] = name;
    });
    return {
      ...entry,
      ...(plan.subclass && c.subclass ? { subclass: c.subclass } : {}),
      ...(c.expertise.length ? { expertise: [...(entry.expertise ?? []), ...c.expertise] } : {}),
      ...(c.masteries.length ? { weaponMasteries: [...(entry.weaponMasteries ?? []), ...c.masteries] } : {}),
      ...(plan.multiclassSkills && c.skills.length ? { skills: c.skills } : {}),
      ...(Object.keys(choices).length ? { choices } : {}),
    };
  }) as Dnd5eCharacterBuild["classes"];

  const feat = (key: string, abilityIncreases?: Partial<Record<Ability, number>>, skills?: SkillId[]): BuildFeat => ({
    key,
    source: "class",
    class: plan.classKey,
    level: plan.classLevel,
    ...(abilityIncreases && Object.keys(abilityIncreases).length ? { abilityIncreases } : {}),
    ...(skills?.length ? { skills } : {}),
  });
  const newFeats: BuildFeat[] = [];
  if (plan.abilityScoreImprovement) {
    if (c.improvement.mode === "asi") newFeats.push(feat(ASI_FEAT, c.improvement.increases));
    else if (c.improvement.feat) newFeats.push(feat(c.improvement.feat, c.improvement.increases, c.improvement.skills));
  }
  if (plan.epicBoon && c.epicBoon.feat) newFeats.push(feat(c.epicBoon.feat, c.epicBoon.ability ? { [c.epicBoon.ability]: 1 } : {}));
  if (plan.fightingStyle && c.fightingStyle) newFeats.push(feat(c.fightingStyle));

  return {
    ...levelled,
    classes,
    ...(newFeats.length ? { feats: [...(levelled.feats ?? []), ...newFeats] } : {}),
    ...(c.spells ? { spells: c.spells } : {}),
  };
}

/** The level's choices still to make (spells are checked by the builder's own to-do list). */
export function levelTodos(plan: LevelUpPlan, c: LevelChoices): string[] {
  const out: string[] = [];
  if (c.hitPoints.mode === "rolled") {
    const roll = Number.parseInt(c.hitPoints.roll, 10);
    if (!(roll >= 1 && roll <= plan.hitDie)) out.push("hitPoints");
  }
  if (plan.subclass && !c.subclass) out.push("subclass");
  if (plan.abilityScoreImprovement) {
    const total = Object.values(c.improvement.increases).reduce<number>((n, v) => n + (v ?? 0), 0);
    // A feat that grants skills (a homebrew one) asks for them too.
    const chosen = plan.generalFeats.find((f) => f.key === c.improvement.feat);
    const skills = chosen && featChoices(chosen).skills;
    const skillsLeft = c.improvement.mode === "feat" && skills && (c.improvement.skills ?? []).length < skills.count;
    if ((c.improvement.mode === "asi" ? total !== 2 : !c.improvement.feat) || skillsLeft) out.push("improvement");
  }
  if (plan.epicBoon && (!c.epicBoon.feat || !c.epicBoon.ability)) out.push("epicBoon");
  if (plan.fightingStyle && !c.fightingStyle) out.push("fightingStyle");
  if (c.expertise.length < plan.expertise) out.push("expertise");
  if (c.masteries.length < plan.weaponMasteries) out.push("masteries");
  if (c.invocations.length < plan.invocations) out.push("invocations");
  if (c.metamagic.length < plan.metamagic) out.push("metamagic");
  if (plan.multiclassSkills && c.skills.length < plan.multiclassSkills.count) out.push("skills");
  for (const choice of plan.classChoices) if (!c.classChoices[choice.id]) out.push("classChoice");
  return out;
}
