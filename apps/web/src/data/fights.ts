import type { Combatant, Dnd5eMonster, Dnd5eSpell, SessionFight } from "@waystone/schema";
import { type CharacterSheet, type Rules, xpFromChallenge } from "@waystone/system-dnd5e-2024";
import { damageDice } from "../dice/dice";
import type { Character } from "./characters";
import type { Encounter } from "./encounters";
import { groupId, groupInfo } from "./encounters";
import { nowTimestamp } from "./ids";
import type { Npc } from "./npcs";
import { saveChanges } from "./save";
import type { StoredSession } from "./sessions";

/**
 * The combat tracker's rules (PLANNING.md Phase 3.8): building the turn order, moving through
 * turns and rounds, creatures' Hit Points, and a fight's XP. Pure functions over `session.fight`;
 * characters' own state (HP, conditions, death saves) is changed on their sheets instead.
 */

export type Fight = SessionFight;
export type { Combatant };

/** A rollable line of a stat block: an action with its attack bonus and damage dice, when it has them. */
export interface CreatureAction {
  name: string;
  text: string;
  /** "Bonus Action", "Reaction"… (none for an action). */
  kind?: "bonus" | "reaction" | "legendary";
  attack?: number;
  damage?: string;
  /** A saving throw the target makes instead of an attack roll; `half`: half the damage on a success. */
  save?: { ability: string; dc?: number; half: boolean };
  /** Healing dice, e.g. "2d8 + 3". */
  heal?: string;
  /** A character's: a weapon, or a spell of this level (0 for a cantrip; 1+ spends a slot). */
  weapon?: boolean;
  spellLevel?: number;
}

export interface CreatureStats {
  armorClass?: number;
  hitPoints?: number;
  initiative: number;
  xp?: number;
  actions: CreatureAction[];
  traits: { name: string; text: string }[];
}

const leadingInt = (text: string | undefined) => {
  const m = /^\s*([+-]?\d+)/.exec(text ?? "");
  return m ? Number(m[1]) : undefined;
};

/** Attack bonus and damage dice from a printed action: "*Melee Attack Roll:* +3, … *Hit:* 4 (1d6 + 1) Slashing damage." */
export function actionFrom(name: string, text: string, kind?: CreatureAction["kind"]): CreatureAction {
  const attack = /Attack Roll:\**\s*([+-]\d+)/i.exec(text);
  // "*Dexterity Saving Throw:* DC 12, … *Failure:* 10 (3d6) Fire damage. *Success:* Half damage."
  const save = attack ? null : /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:\**\s*DC (\d+)/i.exec(text);
  const damage = (save ? /Failure:\**\s*\d+\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)/i : /Hit:\**\s*\d+\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)/i).exec(text);
  return {
    name,
    text,
    ...(kind ? { kind } : {}),
    ...(attack ? { attack: Number(attack[1]) } : {}),
    ...(save ? { save: { ability: save[1]!, dc: Number(save[2]), half: /Success:\**\s*Half/i.test(text) } } : {}),
    ...(damage ? { damage: damage[1]!.replace(/\s+/g, " ") } : {}),
  };
}

const ABILITY_NAMES = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";

/**
 * What a spell does in a fight, read from its description: a spell attack, a saving throw (and
 * whether a success halves the damage), damage dice (a cantrip's grown with the character's level),
 * or healing (plus the spellcasting modifier when it says so).
 */
export function spellAction(spell: Dnd5eSpell, caster: { attack: number; dc: number; modifier: number; level: number }): CreatureAction {
  const text = spell.description ?? "";
  const save = new RegExp(`(${ABILITY_NAMES}) saving throw`, "i").exec(text);
  const attack = /spell attack/i.test(text);
  let damage = /(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+[A-Za-z]+\s+damage/i.exec(text)?.[1]?.replace(/\s+/g, " ");
  // "The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10)."
  const grows = spell.level === 0 ? /damage increases by (\d+)d(\d+)/i.exec(spell.cantripUpgrade ?? "") : null;
  if (damage && grows) {
    const tiers = [5, 11, 17].filter((l) => caster.level >= l).length;
    damage = damage.replace(/^(\d+)d(\d+)/, (_, n: string, d: string) => (d === grows[2] ? `${Number(n) + tiers * Number(grows[1])}d${d}` : `${n}d${d}`));
  }
  const heal = /regains? (?:a number of )?Hit Points equal to (\d+d\d+)( plus your spellcasting ability modifier)?/i.exec(text);
  const healing = heal ? `${heal[1]}${heal[2] && caster.modifier ? ` ${caster.modifier < 0 ? "-" : "+"} ${Math.abs(caster.modifier)}` : ""}` : undefined;
  return {
    name: spell.name,
    text,
    spellLevel: spell.level,
    ...(attack ? { attack: caster.attack } : {}),
    ...(!attack && save ? { save: { ability: save[1]!.replace(/^./, (c) => c.toUpperCase()), dc: caster.dc, half: /half as much/i.test(text) } } : {}),
    ...(damage && !healing ? { damage } : {}),
    ...(healing ? { heal: healing } : {}),
  };
}

/**
 * A character's weapon attacks and the spells they can cast in a fight (cantrips and prepared
 * spells: not a Wizard's unprepared spellbook spells). Spells that roll nothing aren't listed.
 */
export function characterActions(sheet: CharacterSheet, build: Character["build"], rules: Rules): CreatureAction[] {
  const weapons = sheet.attacks.flatMap((a): CreatureAction[] => {
    const one = (name: string, damage: string): CreatureAction => ({
      name,
      text: [a.damage, ...a.properties].join(" · "),
      weapon: true,
      attack: a.toHit.total,
      ...(damageDice(damage) ? { damage: damageDice(damage)! } : {}),
    });
    return a.versatileDamage ? [one(a.name, a.damage), { ...one(`${a.name} (two-handed)`, a.versatileDamage), text: a.versatileDamage }] : [one(a.name, a.damage)];
  });
  const spells = (build.spells ?? []).flatMap((entry): CreatureAction[] => {
    const spell = rules.spells.get(entry.key);
    const casting = sheet.spellcasting.find((c) => c.class === entry.class) ?? sheet.spellcasting[0];
    if (!spell || !casting) return [];
    if (casting.spellbook !== undefined && !entry.prepared && spell.level > 0) return [];
    const action = spellAction(spell, { attack: casting.attack.total, dc: casting.saveDc.total, modifier: sheet.abilities[casting.ability].modifier, level: sheet.level });
    return action.attack !== undefined || action.save || action.damage || action.heal ? [action] : [];
  });
  return [...weapons, ...spells.sort((a, b) => (a.spellLevel ?? 0) - (b.spellLevel ?? 0) || a.name.localeCompare(b.name))];
}

/** The slot a spell of `level` uses: the lowest free one at that level or above ("pact" for Pact Magic). */
export function slotFor(sheet: CharacterSheet, spent: Partial<Record<string, number>> | undefined, level: number): { key: string; level: number; left: number } | undefined {
  const free = [
    ...sheet.spellSlots.map((total, i) => ({ key: String(i + 1), level: i + 1, left: total - (spent?.[String(i + 1)] ?? 0) })),
    ...(sheet.pactMagic?.slots ? [{ key: "pact", level: sheet.pactMagic.slotLevel, left: sheet.pactMagic.slots - (spent?.pact ?? 0) }] : []),
  ].filter((s) => s.level >= level && s.left > 0);
  return free.sort((a, b) => a.level - b.level)[0];
}

/** "***Claw.*** Melee Attack Roll…\n\n***Bite.*** …" (an NPC's stat block text) as named entries. */
export function namedEntries(text: string | undefined): { name: string; text: string }[] {
  return (text ?? "")
    .split(/\n\s*\n/)
    .map((block) => {
      const m = /^\s*\*{2,3}([^*]+?)\.?\*{2,3}\s*([\s\S]*)$/.exec(block);
      return m ? { name: m[1]!.trim(), text: m[2]!.trim() } : { name: "", text: block.trim() };
    })
    .filter((e) => e.text || e.name);
}

/** What the tracker needs to know about a creature, from the compendium or an NPC's stat block. */
export function creatureStats(c: Pick<Combatant, "monster" | "npcId">, monsters: Map<string, Dnd5eMonster>, npcs: Map<string, Npc>): CreatureStats {
  if (c.monster) {
    const m = monsters.get(c.monster);
    if (!m) return { initiative: 0, actions: [], traits: [] };
    const entries = (list: { name: string; description: string }[] | undefined, kind?: CreatureAction["kind"]) =>
      (list ?? []).map((a) => actionFrom(a.name, a.description, kind));
    return {
      armorClass: m.armorClass.value,
      hitPoints: m.hitPoints.average,
      initiative: m.initiative.bonus ?? 0,
      ...(m.challenge.xp !== undefined ? { xp: m.challenge.xp } : {}),
      actions: [...entries(m.actions), ...entries(m.bonusActions, "bonus"), ...entries(m.reactions, "reaction"), ...entries(m.legendaryActions?.entries, "legendary")],
      traits: (m.traits ?? []).map((t) => ({ name: t.name, text: t.description })),
    };
  }
  const npc = npcs.get(c.npcId ?? "");
  const stats = npc?.stats;
  const from = npc?.source ? monsters.get(npc.source) : undefined;
  if (!stats) return from ? creatureStats({ monster: from.key }, monsters, npcs) : { initiative: 0, actions: [], traits: [] };
  const entries = (text: string | undefined, kind?: CreatureAction["kind"]) => namedEntries(text).map((e) => actionFrom(e.name, e.text, kind));
  const xp = from?.challenge.xp ?? xpFromChallenge(stats.challenge);
  const armorClass = leadingInt(stats.armorClass);
  const hitPoints = leadingInt(stats.hitPoints);
  return {
    ...(armorClass !== undefined ? { armorClass } : {}),
    ...(hitPoints !== undefined ? { hitPoints } : {}),
    initiative: leadingInt(stats.initiative) ?? Math.floor(((stats.abilities?.dex ?? 10) - 10) / 2),
    ...(xp !== undefined ? { xp } : {}),
    actions: [...entries(stats.actions), ...entries(stats.bonusActions, "bonus"), ...entries(stats.reactions, "reaction"), ...entries(stats.legendaryActions, "legendary")],
    traits: namedEntries(stats.traits),
  };
}

/** One creature joining a fight; `suffix` tells apart several of the same ("Sahuagin Warrior B"). */
export function creatureCombatant(
  source: { monster: string } | { npcId: string },
  name: string,
  stats: CreatureStats,
  initiative: number,
): Combatant {
  return {
    id: groupId(),
    ...source,
    name,
    initiative,
    ...(stats.hitPoints ? { hitPoints: stats.hitPoints, maxHitPoints: stats.hitPoints } : {}),
    ...(stats.armorClass !== undefined ? { armorClass: stats.armorClass } : {}),
  };
}

/** Each of an encounter's monsters as a combatant, initiative rolled with `rollD20`. */
export function encounterCombatants(
  encounter: Encounter,
  monsters: Map<string, Dnd5eMonster>,
  npcs: Map<string, Npc>,
  rollD20: (bonus: number) => number,
): Combatant[] {
  return (encounter.monsters ?? []).flatMap((group) => {
    const info = groupInfo(group, monsters, npcs);
    const stats = creatureStats(group, monsters, npcs);
    const source = group.monster ? { monster: group.monster } : { npcId: group.npcId! };
    return Array.from({ length: group.count }, (_, i) =>
      creatureCombatant(source, group.count > 1 ? `${info.name} ${letter(i)}` : info.name, stats, rollD20(stats.initiative)),
    );
  });
}

/** A, B, … Z, AA, AB… */
export function letter(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + letter(i % 26);
}

export function newFight(name: string, combatants: Combatant[], encounterId?: string): Fight {
  return { ...(encounterId ? { encounterId } : {}), name, startedAt: nowTimestamp(), round: 0, combatants };
}

/** Highest initiative first; those without one (not rolled yet) last. Ties keep the order they joined in. */
export function turnOrder(fight: Fight): Combatant[] {
  return fight.combatants
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.initiative ?? -Infinity) - (a.c.initiative ?? -Infinity) || a.i - b.i)
    .map((x) => x.c);
}

/** Round 1, the first one still standing to act. */
export function beginFight(fight: Fight): Fight {
  const first = turnOrder(fight).find((c) => !c.defeated);
  return { ...fight, round: 1, ...(first ? { turn: first.id } : {}) };
}

/** The next one still in the fight; past the last, a new round begins. */
export function nextTurn(fight: Fight): Fight {
  const order = turnOrder(fight);
  const at = order.findIndex((c) => c.id === fight.turn);
  for (let step = 1; step <= order.length; step++) {
    const i = at + step;
    const c = order[i % order.length]!;
    if (c.defeated) continue;
    return { ...fight, turn: c.id, round: fight.round + Math.floor(i / order.length) };
  }
  return fight;
}

export function updateCombatant(fight: Fight, id: string, update: (c: Combatant) => Combatant | null): Fight {
  const combatants = fight.combatants.flatMap((c) => (c.id === id ? [update(c)].filter((x): x is Combatant => x !== null) : [c]));
  // A combatant taken out on its own turn: the turn passes on.
  if (fight.turn === id && !combatants.some((c) => c.id === id)) {
    const moved = nextTurn(fight);
    return { ...fight, combatants, ...(moved.turn !== id ? { turn: moved.turn, round: moved.round } : {}) };
  }
  return { ...fight, combatants };
}

/** A creature takes damage, is healed or gains temporary HP; at 0 HP it is out of the fight. */
export function changeCreatureHp(c: Combatant, kind: "damage" | "heal" | "temp", amount: number): Combatant {
  const max = c.maxHitPoints ?? c.hitPoints ?? 0;
  const hp = c.hitPoints ?? max;
  const tmp = c.tempHitPoints ?? 0;
  const next: Combatant = { ...c };
  if (kind === "heal") next.hitPoints = Math.min(max || hp + amount, hp + amount);
  if (kind === "temp") next.tempHitPoints = Math.max(tmp, amount);
  if (kind === "damage") {
    const fromTemp = Math.min(tmp, amount);
    next.tempHitPoints = tmp - fromTemp;
    next.hitPoints = Math.max(0, hp - (amount - fromTemp));
  }
  if (!next.tempHitPoints) delete next.tempHitPoints;
  if (next.hitPoints === 0) next.defeated = true;
  else if (kind === "heal" && hp === 0) delete next.defeated;
  return next;
}

/** A critical hit's damage: the dice doubled, not the modifier ("1d6 + 1" -> "2d6 + 1"). */
export const criticalDice = (formula: string) => formula.replace(/(\d+)d(\d+)/g, (_, n: string, sides: string) => `${Number(n) * 2}d${sides}`);

/** Which side a combatant fights on: the party (its characters) or their foes. */
export const side = (c: Combatant) => (c.characterId ? "party" : "foes");

/** The one an attacker most likely targets: the first of the other side still standing. */
export function defaultTarget(attacker: Combatant, order: Combatant[]): Combatant | undefined {
  return order.find((c) => !c.defeated && side(c) !== side(attacker)) ?? order.find((c) => !c.defeated && c.id !== attacker.id);
}

/** The Constitution save to keep concentrating after taking damage (2024): DC 10 or half the damage, up to 30. */
export const concentrationDc = (damage: number) => Math.min(30, Math.max(10, Math.floor(damage / 2)));

/** The XP of the creatures defeated (all of them when the party won). */
export function fightXp(fight: Fight, monsters: Map<string, Dnd5eMonster>, npcs: Map<string, Npc>, won: boolean): number {
  return fight.combatants
    .filter((c) => !c.characterId && (won || c.defeated))
    .reduce((sum, c) => sum + (creatureStats(c, monsters, npcs).xp ?? 0), 0);
}

/**
 * Change the session's fight. `update` is applied to the latest saved fight, so quick changes (a
 * second click before the first has saved) all count; `null` ends it.
 */
export async function updateFight(session: StoredSession, update: (fight: Fight | undefined) => Fight | null | undefined): Promise<void> {
  let target = session;
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = update(target.data.fight);
    const result = await saveChanges(target, { fight: next ?? undefined });
    if (result.status !== "conflict") return;
    target = result.latest as StoredSession;
  }
}
