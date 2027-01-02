import type { PartyStash, StashCoins, StashEntry, StashItem } from "@waystone/schema";
import type { Character, StoredCharacter } from "./characters";
import { nowTimestamp } from "./ids";
import { COIN_UNITS, itemId } from "./quests";
import { saveChanges } from "./save";
import type { StoredCampaign } from "./worlds";

/**
 * The party stash (#30): what the party owns together, on the campaign. Coins by kind, items
 * nobody has taken yet (each perhaps carried by a character, which counts on their sheet, or by
 * the cart), and the history of what came in and went out. The changes are pure functions; one
 * save applies them to the latest campaign, so changes made at the same time all count.
 */

export type Coin = (typeof COIN_UNITS)[number];
export { COIN_UNITS };

/** Coins added together (or taken away with `sign` -1), never below nothing. */
export function addCoins(a: StashCoins | undefined, b: StashCoins | undefined, sign: 1 | -1 = 1): StashCoins {
  const out: StashCoins = {};
  for (const c of COIN_UNITS) {
    const n = (a?.[c] ?? 0) + sign * (b?.[c] ?? 0);
    if (n > 0) out[c] = n;
  }
  return out;
}

/** Whether `have` holds at least `need` of every kind. */
export const canPay = (have: StashCoins | undefined, need: StashCoins) => COIN_UNITS.every((c) => (have?.[c] ?? 0) >= (need[c] ?? 0));

export const noCoins = (coins: StashCoins | undefined) => COIN_UNITS.every((c) => !coins?.[c]);

/** "312 gp, 125 sp", biggest first. */
export const coinsText = (coins: StashCoins | undefined) =>
  [...COIN_UNITS]
    .reverse()
    .filter((c) => coins?.[c])
    .map((c) => `${coins![c]!.toLocaleString()} ${c}`)
    .join(", ");

/** What to call an item: a DM-only one by its real name (the cover is for players). */
export const itemName = (item: Pick<StashItem, "item" | "name">, names: Map<string, string>) => (item.item ? (names.get(item.item) ?? item.item.slice(item.item.lastIndexOf(":") + 1)) : (item.name ?? "?"));

/** Items, in words: "3 × Potion of Healing, Rope". */
export const itemsText = (items: Pick<StashItem, "item" | "name" | "quantity">[], names: Map<string, string>) => items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${itemName(i, names)}`).join(", ");

/** Put items and coins in: an item like one already there (the same thing, carried the same way, not secret) is counted up. */
export function putIn(stash: PartyStash, items: Omit<StashItem, "id">[], coins?: StashCoins): PartyStash {
  const list = [...(stash.items ?? [])];
  for (const it of items) {
    const same = list.findIndex(
      (x) => x.item === it.item && x.name === it.name && x.carriedBy === it.carriedBy && x.carrier === it.carrier && x.visibility !== "dm" && it.visibility !== "dm" && x.weight === it.weight,
    );
    if (same >= 0) list[same] = { ...list[same]!, quantity: list[same]!.quantity + it.quantity };
    else list.push({ id: itemId(), ...it } as StashItem);
  }
  return { ...stash, items: list, coins: addCoins(stash.coins, coins) };
}

/** Take `quantity` of an item out (all of it, or some). */
export function takeOut(stash: PartyStash, id: string, quantity: number): PartyStash {
  return { ...stash, items: (stash.items ?? []).flatMap((x) => (x.id !== id ? [x] : x.quantity > quantity ? [{ ...x, quantity: x.quantity - quantity }] : [])) };
}

/** An item's weight in pounds (each): its own, or the compendium's. */
export type WeightOf = (key: string) => number | undefined;
export const itemWeight = (item: StashItem, weightOf: WeightOf) => (item.item ? (weightOf(item.item) ?? 0) : (item.weight ?? 0));

/** How much of the stash a character carries, in pounds. */
export const carriedBy = (stash: PartyStash | undefined, characterId: string, weightOf: WeightOf) =>
  Math.round((stash?.items ?? []).filter((x) => x.carriedBy === characterId).reduce((n, x) => n + itemWeight(x, weightOf) * x.quantity, 0) * 100) / 100;

/** Who carries what, in pounds: each character and each named carrier. */
export function carriers(stash: PartyStash | undefined, weightOf: WeightOf): { character?: string; carrier?: string; weight: number }[] {
  const out = new Map<string, { character?: string; carrier?: string; weight: number }>();
  for (const x of stash?.items ?? []) {
    const key = x.carriedBy ? `c:${x.carriedBy}` : x.carrier ? `n:${x.carrier}` : null;
    if (!key) continue;
    const row = out.get(key) ?? (x.carriedBy ? { character: x.carriedBy, weight: 0 } : { carrier: x.carrier!, weight: 0 });
    row.weight = Math.round((row.weight + itemWeight(x, weightOf) * x.quantity) * 100) / 100;
    out.set(key, row);
  }
  return [...out.values()];
}

/** The carriers already named (the cart, the mule), to offer again. */
export const namedCarriers = (stash: PartyStash | undefined) => [...new Set((stash?.items ?? []).flatMap((x) => (x.carrier ? [x.carrier] : [])))];

/** `amount` of one coin split as evenly as it goes: the odd coins to the first ones. */
export function splitEvenly(amount: number, ways: number): number[] {
  if (ways <= 0) return [];
  const each = Math.floor(amount / ways);
  return Array.from({ length: ways }, (_, i) => each + (i < amount % ways ? 1 : 0));
}

/** Coins of several kinds split between `ways`: each share, in order. */
export function splitCoins(coins: StashCoins, ways: number): StashCoins[] {
  const shares: StashCoins[] = Array.from({ length: ways }, () => ({}));
  for (const c of COIN_UNITS) splitEvenly(coins[c] ?? 0, ways).forEach((n, i) => n && (shares[i]![c] = n));
  return shares;
}

export type Entry = Omit<StashEntry, "id" | "at">;

/**
 * Change the stash: `change` is applied to the latest saved stash, and `entry` (what happened, for
 * the history) is added with the time and the session it happened in.
 */
export async function updateStash(campaign: StoredCampaign, change: (stash: PartyStash) => PartyStash, entry?: Entry): Promise<void> {
  let target = campaign;
  for (let attempt = 0; attempt < 3; attempt++) {
    const stash = change(target.data.stash ?? {});
    const history = entry ? [...(stash.history ?? []), { id: itemId(), at: nowTimestamp(), ...entry }].slice(-2000) : stash.history;
    const result = await saveChanges(target, { stash: { ...stash, ...(history ? { history } : {}) } });
    if (result.status !== "conflict") return;
    target = result.latest as StoredCampaign;
  }
}

type Build = Character["build"];
type BuildItem = NonNullable<Build["equipment"]>[number];

/** An item into a character's equipment: more of one they already carry (unworn), or a new entry; attuned if asked. */
export function giveItem(build: Build, item: Pick<StashItem, "item" | "name">, quantity: number, attune = false, endAttunement?: number): Build {
  let equipment = [...(build.equipment ?? [])];
  if (endAttunement !== undefined && equipment[endAttunement]) {
    const { attuned: _, ...rest } = equipment[endAttunement]!;
    equipment[endAttunement] = rest;
  }
  if (attune) equipment.push({ ...(item.item ? { item: item.item } : { name: item.name! }), quantity, attuned: true } as BuildItem);
  else {
    const same = equipment.findIndex((e) => (item.item ? e.item === item.item : !e.item && e.name === item.name) && !e.equipped && !e.attuned && !e.variant && !e.base);
    if (same >= 0) equipment[same] = { ...equipment[same]!, quantity: (equipment[same]!.quantity ?? 1) + quantity };
    else equipment = [...equipment, { ...(item.item ? { item: item.item } : { name: item.name! }), quantity } as BuildItem];
  }
  return { ...build, equipment };
}

/** Coins into a character's purses (kept as e.g. "GP" in their equipment). */
export function giveCoins(build: Build, coins: StashCoins): Build {
  const equipment = [...(build.equipment ?? [])];
  for (const c of COIN_UNITS) {
    const n = coins[c];
    if (!n) continue;
    const unit = c.toUpperCase();
    const purse = equipment.findIndex((e) => !e.item && e.name?.trim().toUpperCase() === unit);
    if (purse >= 0) equipment[purse] = { ...equipment[purse]!, quantity: (equipment[purse]!.quantity ?? 0) + n };
    else equipment.push({ name: unit, quantity: n });
  }
  return { ...build, equipment };
}

/** Take `quantity` of an equipment entry out of a character's build (to put it in the stash). */
export function takeFromBuild(build: Build, index: number, quantity: number): Build {
  const equipment = (build.equipment ?? []).flatMap((e, i) => (i !== index ? [e] : e.quantity > quantity ? [{ ...e, quantity: e.quantity - quantity }] : []));
  return { ...build, equipment };
}

/** Save a change to a character's build, re-applied to the latest version if it changed meanwhile. */
export async function updateBuild(character: StoredCharacter, update: (build: Build) => Build): Promise<void> {
  const result = await saveChanges(character, { build: update(character.data.build) });
  if (result.status === "conflict") {
    const latest = result.latest as StoredCharacter;
    await saveChanges(latest, { build: update(latest.data.build) });
  }
}
