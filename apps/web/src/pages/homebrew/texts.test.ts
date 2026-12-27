import type { Dnd5eItem, Dnd5eMonster, Dnd5eSpell } from "@waystone/schema";
import { describe, expect, it } from "vitest";
import { srdEntries } from "../../test/srdPack";
import * as T from "./texts";

const spells = srdEntries("spells") as unknown as Dnd5eSpell[];
const items = srdEntries("equipment") as unknown as Dnd5eItem[];
const monsters = srdEntries("monsters") as unknown as Dnd5eMonster[];

/** The share of entries whose printed text the function reproduces, and the first misses. */
function check<E>(list: E[], printed: (e: E) => string | undefined, made: (e: E) => string | undefined) {
  const relevant = list.filter((e) => printed(e) !== undefined);
  const misses = relevant.filter((e) => printed(e) !== made(e)).map((e) => `${printed(e)} ≠ ${made(e)}`);
  return { share: 1 - misses.length / relevant.length, misses: misses.slice(0, 5) };
}

describe("homebrew texts read like the SRD", () => {
  it("spells", () => {
    // A few are one-offs ("Action (Overgrowth) or 8 hours (Enrichment)") or carry the PDF's hyphenation.
    expect(check(spells, (s) => s.castingTime.text, (s) => T.castingTimeText(s.castingTime)).share).toBeGreaterThan(0.98);
    expect(check(spells, (s) => s.range.text, (s) => T.rangeText(s.range))).toEqual({ share: 1, misses: [] });
    expect(check(spells, (s) => s.components.text, (s) => T.componentsText(s.components))).toEqual({ share: 1, misses: [] });
    // One SRD spell prints "Concentration up to 10 minutes", without the comma.
    expect(check(spells, (s) => s.duration.text, (s) => T.durationText(s.duration)).misses).toEqual(["Concentration up to 10 minutes ≠ Concentration, up to 10 minutes"]);
  });

  it("equipment", () => {
    const weapons = items.filter((i) => i.weapon);
    const plainWeapons = weapons.filter((i) => !i.weapon?.propertiesText.includes("unless")); // Lance: "(unless mounted)"
    expect(check(plainWeapons, (i) => i.weapon?.propertiesText, (i) => T.propertiesText(i.weapon!.properties))).toEqual({ share: 1, misses: [] });
    const armor = items.filter((i) => i.armor);
    expect(
      check(armor, (i) => i.armor?.armorClass.text, (i) => T.armorClass(i.armor!.category, i.armor!.armorClass.base ?? i.armor!.armorClass.bonus ?? 0, i.armor!.armorClass.maxDex).text),
    ).toEqual({ share: 1, misses: [] });
    expect(check(armor, (i) => i.armor?.donDoff, (i) => T.DON_DOFF[i.armor!.category])).toEqual({ share: 1, misses: [] });
    const priced = items.filter((i) => /^[\d,]+ (GP|SP|CP)$/.test(i.cost.text));
    expect(check(priced, (i) => i.cost.text, (i) => { const p = T.costParts(i.cost); return T.cost(Number(p.amount), p.coin).text; })).toEqual({ share: 1, misses: [] });
    const weighed = items.filter((i) => i.weight?.lb && !i.weight.text.includes("("));  // "5 lb. (full)"
    expect(check(weighed, (i) => i.weight?.text, (i) => T.weight(i.weight!.lb!).text)).toEqual({ share: 1, misses: [] });
  });

  it("magic items", () => {
    const magic = srdEntries("magic-items") as unknown as import("@waystone/schema").Dnd5eMagicItem[];
    const single = magic.filter((m) => m.rarities.length === 1);
    expect(check(single, (m) => m.metaText, (m) => T.magicItemMeta(m.category, m.subtype ?? "", m.rarities[0]!.rarity, m.attunement)).share).toBeGreaterThan(0.97);
  });

  it("monsters", () => {
    const simple = monsters.filter((m) => m.hitPoints.dice && m.hitPoints.die);
    expect(check(simple, (m) => m.hitPoints.text, (m) => T.hitPoints(m.hitPoints.dice!, m.hitPoints.die!, m.abilities.con.score).text)).toEqual({ share: 1, misses: [] });
    // Two stat blocks print an initiative score that isn't 10 + the bonus.
    expect(check(monsters, (m) => m.initiative.text, (m) => T.initiative(m.initiative.bonus ?? 0).text).misses).toHaveLength(2);
    expect(check(monsters, (m) => m.speed.text, (m) => T.speed({ walk: m.speed.walk ?? 0, ...m.speed }).text).share).toBeGreaterThan(0.9);
    expect(check(monsters, (m) => m.senses.text, (m) => T.senses(T.senseRanges(m.senses.text), m.senses.passivePerception ?? 10).text).share).toBeGreaterThan(0.95);
    expect(check(monsters.filter((m) => m.meta.sizes?.length === 1 && !m.meta.tags && !m.meta.swarmOf), (m) => m.meta.text, (m) => T.meta(m.meta.sizes as T.MonsterSize[], m.meta.type ?? "", m.meta.alignment).text).share).toBeGreaterThan(0.95);
    expect(check(monsters.filter((m) => m.skills), (m) => m.skills?.text, (m) => T.skills(m.skills!.entries)?.text)).toEqual({ share: 1, misses: [] });
    const plain = monsters.filter((m) => !/lair/.test(m.challenge.text) && m.challenge.rating !== "12"); // the SRD prints CR 12 as 8,000 XP
    // The SRD itself varies a little ("2 (450 XP; ...)", "0 (XP 0; ...)").
    expect(check(plain, (m) => m.challenge.text, (m) => T.challenge(m.challenge.rating!).text).share).toBeGreaterThan(0.97);
  });
});
