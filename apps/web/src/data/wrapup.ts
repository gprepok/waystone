import type { QuestReward, SessionAward, StashCoins } from "@waystone/schema";
import { useEffect, useRef, useState } from "react";
import { type LoggedEvent, storage } from "../storage";
import type { Character } from "./characters";
import { type Encounter, bonusXp } from "./encounters";
import { mentionText } from "./entities";
import { useEventsChanged } from "./events";
import type { Quest } from "./quests";
import { type Session, idBefore } from "./sessions";
import { coinsText } from "./stash";

/**
 * Wrap-up (PLANNING.md Phase 3.10): what a played session leaves behind, read from its log. The
 * XP of its fights, encounters and quests, the loot to hand out (the treasure of an encounter won,
 * resolved or found, a completed quest's rewards), and a recap drafted from what happened.
 */

/** The campaign's logged events while the session ran (all of them since it started, while it runs). */
export function useSessionEvents(session: Session, stream: string): LoggedEvent[] | null {
  const [events, setEvents] = useState<LoggedEvent[] | null>(null);
  const { startedAt, endedAt } = session;
  const reload = useRef(() => {});
  useEffect(() => {
    if (!startedAt) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    const load = () =>
      storage.readEvents(stream, { after: idBefore(startedAt), limit: 5000 }).then(
        (list) => !cancelled && setEvents(list.filter((e) => !endedAt || e.ts <= endedAt)),
        () => !cancelled && setEvents([]),
      );
    void load();
    reload.current = () => void load();
    return () => {
      cancelled = true;
    };
  }, [stream, startedAt, endedAt]);
  useEventsChanged(startedAt && !endedAt ? stream : undefined, () => reload.current());
  return events;
}

export interface LootSource {
  kind: "encounter" | "quest";
  /** How it came: a fight won, an encounter resolved without one, loot found in play, a quest. */
  how: "fight" | "resolved" | "found" | "quest";
  id: string;
  name: string;
}

/** One reward to hand out, and where it comes from. */
export interface Loot {
  source: LootSource;
  reward: Exclude<QuestReward, { type: "xp" }>;
}

/** Quests the session completed: their last status change in it was to "completed". */
function completedQuests(events: LoggedEvent[], quests: Quest[]): Quest[] {
  const last = new Map<string, string>();
  for (const e of events) if (e.type === "quest.status") last.set(String(e.data.questId), String(e.data.to));
  return quests.filter((q) => last.get(q.id) === "completed");
}

/** Encounters that bring their treasure: fights won, encounters resolved without one, and loot found, in the session. */
function rewardingEncounters(events: LoggedEvent[], encounters: Encounter[]): { encounter: Encounter; how: "fight" | "resolved" | "found" }[] {
  const how = new Map<string, "fight" | "resolved" | "found">();
  for (const e of events) {
    const id = e.data.encounterId ? String(e.data.encounterId) : undefined;
    if (!id) continue;
    if (e.type === "fight.ended" && e.data.outcome === "won") how.set(id, "fight");
    if (e.type === "encounter.resolved" && (e.data.outcome === "resolved" || e.data.outcome === "found")) how.set(id, e.data.outcome);
  }
  return encounters.flatMap((encounter) => (how.has(encounter.id) ? [{ encounter, how: how.get(encounter.id)! }] : []));
}

/** The loot the session brought: won encounters' treasure and completed quests' rewards (XP apart). */
export function sessionLoot(events: LoggedEvent[], encounters: Encounter[], quests: Quest[]): Loot[] {
  const from = (source: LootSource, rewards: QuestReward[] | undefined): Loot[] =>
    (rewards ?? []).flatMap((reward) => (reward.type === "xp" ? [] : [{ source, reward }]));
  return [
    ...rewardingEncounters(events, encounters).flatMap(({ encounter: e, how }) => from({ kind: "encounter", how, id: e.id, name: e.name }, e.treasure)),
    ...completedQuests(events, quests).flatMap((q) => from({ kind: "quest", how: "quest", id: q.id, name: q.name }, q.rewards)),
  ];
}

export type XpSource = { kind: "fight" | "resolved" | "found" | "quest"; name: string; xp: number };

/**
 * The XP the session earned: each fight's (its creatures', as logged when it ended, and a won
 * encounter's own XP on top), encounters resolved without a fight or found, and completed quests'
 * XP rewards.
 */
export function sessionXp(events: LoggedEvent[], quests: Quest[], encounters: Encounter[] = []): XpSource[] {
  const byId = new Map(encounters.map((e) => [e.id, e]));
  const bonus = (id: unknown) => (id ? bonusXp(byId.get(String(id)) ?? ({} as Encounter)) : 0);
  const fights = events
    .filter((e) => e.type === "fight.ended")
    .map((e) => ({ kind: "fight" as const, name: String(e.data.name ?? ""), xp: Number(e.data.xp ?? 0) + (e.data.outcome === "won" ? bonus(e.data.encounterId) : 0) }))
    .filter((x) => x.xp > 0);
  const resolved = events
    .filter((e) => e.type === "encounter.resolved" && (e.data.outcome === "resolved" || e.data.outcome === "found"))
    .map((e) => ({ kind: e.data.outcome as "resolved" | "found", name: String(e.data.name ?? ""), xp: bonus(e.data.encounterId) }))
    .filter((x) => x.xp > 0);
  const questXp = completedQuests(events, quests).flatMap((q) =>
    (q.rewards ?? []).flatMap((r) => (r.type === "xp" ? [{ kind: "quest" as const, name: q.name, xp: r.amount }] : [])),
  );
  return [...fights, ...resolved, ...questXp];
}

export const awardOf = (awarded: SessionAward[] | undefined, loot: Loot) => awarded?.find((a) => a.source === loot.source.id && a.reward === loot.reward.id);

/** `amount` split as evenly as it goes: the odd coins to the first ones. */
export function splitCoins(amount: number, ways: number): number[] {
  if (ways <= 0) return [];
  const each = Math.floor(amount / ways);
  return Array.from({ length: ways }, (_, i) => each + (i < amount % ways ? 1 : 0));
}

type Build = Character["build"];

/**
 * A reward added to a character's equipment: an item (more of one they already carry, unworn), or
 * coins (added to their coins of that kind, kept as e.g. "GP").
 */
export function addLoot(build: Build, reward: Loot["reward"], coins?: number): Build {
  const equipment = [...(build.equipment ?? [])];
  if (reward.type === "item") {
    const same = equipment.findIndex((e) => e.item === reward.item && !e.equipped && !e.attuned && !e.variant && !e.base);
    if (same >= 0) equipment[same] = { ...equipment[same]!, quantity: (equipment[same]!.quantity ?? 1) + reward.quantity };
    else equipment.push({ item: reward.item, quantity: reward.quantity });
  } else if (reward.type === "coins") {
    const amount = coins ?? reward.amount;
    if (amount <= 0) return build;
    const unit = reward.unit.toUpperCase();
    const purse = equipment.findIndex((e) => !e.item && e.name?.trim().toUpperCase() === unit);
    if (purse >= 0) equipment[purse] = { ...equipment[purse]!, quantity: (equipment[purse]!.quantity ?? 0) + amount };
    else equipment.push({ name: unit, quantity: amount });
  } else {
    return build;
  }
  return { ...build, equipment };
}

/** Names to write the recap with, as they are now. */
export interface RecapNames {
  place: (id: string) => string | undefined;
  npc: (id: string) => string | undefined;
  quest: (id: string) => string | undefined;
  character: (id: string) => string | undefined;
  attitude: (attitude: string) => string;
}

export type RecapText = (key: string, values: Record<string, unknown>) => string;

/**
 * A first draft of the recap from the log, for the DM to edit: where the party went (a new
 * paragraph for each place), who they met, what they found, the fights and quests, the level-ups.
 * Names are @mentions, so they link. The DM's notes and rolls are left out.
 */
export function draftRecap(events: LoggedEvent[], names: RecapNames, text: RecapText): string {
  const paragraphs: string[][] = [[]];
  const say = (line: string) => paragraphs[paragraphs.length - 1]!.push(line);
  const link = (kind: "location" | "npc" | "quest" | "character", id: unknown, fallback: unknown) => {
    const name = { location: names.place, npc: names.npc, quest: names.quest, character: names.character }[kind](String(id)) ?? (fallback ? String(fallback) : undefined);
    return name ? mentionText({ kind, id: String(id), name }) : text("someone", {});
  };
  const met = new Set<string>();
  for (const e of events) {
    const d = e.data;
    switch (e.type) {
      case "scene.enter":
        if (paragraphs[paragraphs.length - 1]!.length) paragraphs.push([]);
        say(text("entered", { place: link("location", d.locationId, d.name) }));
        break;
      case "npc.met":
        if (met.has(String(d.npcId))) break;
        met.add(String(d.npcId));
        say(text("met", { name: link("npc", d.npcId, d.name) }));
        break;
      case "npc.attitude":
        if (d.to) say(text("attitude", { name: link("npc", d.npcId, d.name), attitude: names.attitude(String(d.to)) }));
        break;
      case "secret.found":
        say(text("learned", { text: String(d.text ?? "").replace(/\.$/, "") }));
        break;
      case "quest.status":
        if (d.to === "active" || d.to === "completed" || d.to === "failed") say(text(`quest.${String(d.to)}`, { quest: link("quest", d.questId, d.name) }));
        break;
      case "quest.objective":
        if (d.done) say(text("objective", { text: String(d.text ?? "").replace(/\.$/, ""), quest: link("quest", d.questId, d.name) }));
        break;
      case "fight.ended":
        say(text(d.outcome === "won" ? "fightWon" : "fightEnded", { name: String(d.name ?? "") }));
        break;
      case "encounter.resolved":
        if (d.outcome === "resolved") say(text("resolved", { name: String(d.name ?? "") }));
        if (d.outcome === "found" && d.what) say(d.locationId ? text("foundAt", { place: link("location", d.locationId, undefined), what: String(d.what) }) : text("found", { what: String(d.what) }));
        break;
      case "stash.changed": {
        const coins = coinsText(d.coins as StashCoins | undefined);
        if (d.kind === "sold" && d.what) say(text(coins ? "sold" : "soldFree", { what: String(d.what), coins }));
        if (d.kind === "spent" && coins) say(d.note ? text("spentOn", { coins, note: String(d.note) }) : text("spent", { coins }));
        break;
      }
      case "character.levelUp":
        say(text("levelUp", { name: link("character", d.characterId, undefined), level: d.level }));
        break;
      case "rest.long":
        say(text("longRest", {}));
        break;
      case "rest.short":
        say(text("shortRest", {}));
        break;
    }
  }
  return paragraphs
    .filter((p) => p.length)
    .map((p) => p.join(" "))
    .join("\n\n");
}
