import { POINT_BUY_BUDGET, STANDARD_ARRAY, classLevelOneChoices, pointBuySpent, slugOf, featChoices, speciesChoices } from "@waystone/system-dnd5e-2024";
import type { Draft, StepProps } from "./parts";

export type TodoStep = "class" | "origin" | "abilities" | "equipment" | "spells" | "details";

/** A choice the builder still needs (unlike `sheet.issues`, which are rule problems). */
export interface Todo {
  step: TodoStep;
  key:
    | "classSkills"
    | "fightingStyle"
    | "weaponMasteries"
    | "expertise"
    | "classChoice"
    | "background"
    | "increases"
    | "species"
    | "size"
    | "speciesSkills"
    | "speciesChoice"
    | "originFeat"
    | "featSkills"
    | "standardArray"
    | "pointBuy"
    | "startingEquipment"
    | "cantrips"
    | "preparedSpells"
    | "spellbook"
    | "featSpells"
    | "name";
  params?: Record<string, string | number>;
}

export function todos(draft: Draft, rules: StepProps["rules"], sheet: StepProps["sheet"]): Todo[] {
  const out: Todo[] = [];
  const b = draft.build;
  const first = b.classes[0];
  const cls = rules.classes.get(first.key);
  if (cls) {
    const c = classLevelOneChoices(cls);
    const chosen = (first.skills ?? []).length;
    if (chosen < c.skills.count) out.push({ step: "class", key: "classSkills", params: { left: c.skills.count - chosen } });
    if (c.fightingStyle && !(b.feats ?? []).some((f) => f.source === "class" && rules.feats.get(f.key)?.category === "Fighting Style")) {
      out.push({ step: "class", key: "fightingStyle" });
    }
    if (c.weaponMasteries && (first.weaponMasteries ?? []).length < c.weaponMasteries) {
      out.push({ step: "class", key: "weaponMasteries", params: { left: c.weaponMasteries - (first.weaponMasteries ?? []).length } });
    }
    if (c.expertise && (first.expertise ?? []).length < c.expertise) out.push({ step: "class", key: "expertise" });
    for (const choice of c.choices) if (!first.choices?.[choice.id]) out.push({ step: "class", key: "classChoice", params: { name: choice.feature } });
  }

  const bg = b.background ? rules.backgrounds.get(b.background.key) : undefined;
  if (!bg) out.push({ step: "origin", key: "background" });
  else if (Object.values(b.background?.abilityIncreases ?? {}).reduce<number>((n, v) => n + (v ?? 0), 0) !== 3) out.push({ step: "origin", key: "increases" });
  const species = b.species ? rules.species.get(b.species.key) : undefined;
  if (!species) out.push({ step: "origin", key: "species" });
  else {
    if (species.size.options.length > 1 && !b.species?.size) out.push({ step: "origin", key: "size" });
    const sc = speciesChoices(species);
    if (sc.skills && (b.species?.skills ?? []).length < sc.skills.count) out.push({ step: "origin", key: "speciesSkills", params: { name: sc.skills.feature } });
    for (const choice of sc.choices) if (!b.species?.choices?.[choice.id]) out.push({ step: "origin", key: "speciesChoice", params: { name: choice.feature } });
    const originFeat = (b.feats ?? []).find((f) => f.source === "species");
    if (sc.originFeat && !originFeat) out.push({ step: "origin", key: "originFeat" });
  }
  // Feats that ask for skills (Skilled, homebrew), from the background or the species.
  for (const f of (b.feats ?? []).filter((x) => x.source === "background" || x.source === "species")) {
    const entry = rules.feats.get(f.key);
    const skills = entry && featChoices(entry).skills;
    if (entry && skills && (f.skills ?? []).length < skills.count) out.push({ step: "origin", key: "featSkills", params: { name: entry.name, count: skills.count } });
  }

  const { method, base } = b.abilityScores;
  if (method === "standard-array" && Object.values(base).sort((x, y) => y - x).join() !== STANDARD_ARRAY.join()) {
    out.push({ step: "abilities", key: "standardArray" });
  }
  if (method === "point-buy") {
    const spent = pointBuySpent(base);
    if (spent === null || spent > POINT_BUY_BUDGET) out.push({ step: "abilities", key: "pointBuy" });
  }

  if (!first.choices?.["starting-equipment"] && !(b.equipment ?? []).length) out.push({ step: "equipment", key: "startingEquipment" });

  for (const casting of sheet.spellcasting) {
    const forClass = (b.spells ?? []).filter((s) => s.class === casting.class);
    const cantrips = forClass.filter((s) => rules.spells.get(s.key)?.level === 0).length;
    const inBook = forClass.length - cantrips;
    // A Wizard prepares from the spellbook; other classes' chosen spells are all prepared.
    const prepared = casting.spellbook !== undefined ? forClass.filter((s) => s.prepared && (rules.spells.get(s.key)?.level ?? 0) > 0).length : inBook;
    const name = rules.classes.get(casting.class)?.name ?? "";
    if (casting.spellbook !== undefined && inBook < casting.spellbook) out.push({ step: "spells", key: "spellbook", params: { left: casting.spellbook - inBook } });
    if (casting.cantrips && cantrips < casting.cantrips) out.push({ step: "spells", key: "cantrips", params: { name, left: casting.cantrips - cantrips } });
    if (casting.preparedSpells && prepared < casting.preparedSpells) out.push({ step: "spells", key: "preparedSpells", params: { name, left: casting.preparedSpells - prepared } });
  }
  for (const f of (b.feats ?? []).filter((f) => slugOf(f.key) === "magic-initiate")) {
    if ((b.spells ?? []).filter((s) => s.feat === f.key).length < 3) out.push({ step: "spells", key: "featSpells" });
  }

  if (!draft.name.trim()) out.push({ step: "details", key: "name" });
  return out;
}
