import type { Dnd5eItem, Dnd5eMonster, Dnd5eSpell } from "@waystone/schema";

/**
 * The printed text of homebrew entries, written the way the SRD prints it ("Concentration, up to
 * 1 minute", "52 (8d8 + 16)"), from the numbers the editors ask for. The compendium shows the
 * text; the structured values beside it feed the rules engine (ADR 0004, 0008).
 */

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`); // the SRD's minus sign

// --- Spells ---------------------------------------------------------------------------------

export function castingTimeText(t: Omit<Dnd5eSpell["castingTime"], "text">): string {
  const n = t.amount ?? 1;
  const base =
    t.unit === "action" ? "Action"
    : t.unit === "bonus-action" ? `Bonus Action${t.trigger ? `, which you take ${t.trigger}` : ""}`
    : t.unit === "reaction" ? `Reaction${t.trigger ? `, which you take ${t.trigger}` : ""}`
    : t.unit === "minute" ? plural(n, "minute")
    : t.unit === "hour" ? plural(n, "hour")
    : "Special"; // prettier-ignore
  return t.ritual ? `${base} or Ritual` : base;
}

export function rangeText(r: Omit<Dnd5eSpell["range"], "text">): string {
  switch (r.kind) {
    case "self":
      return r.area ? `Self (${r.area})` : "Self";
    case "touch":
      return "Touch";
    case "distance":
      return r.miles ? plural(r.miles, "mile") : `${r.feet ?? 0} feet`;
    case "sight":
      return "Sight";
    case "unlimited":
      return "Unlimited";
    default:
      return "Special";
  }
}

export function componentsText(c: Omit<Dnd5eSpell["components"], "text">): string {
  return [c.verbal && "V", c.somatic && "S", c.material && `M (${c.material})`].filter(Boolean).join(", ") || "None";
}

export function durationText(d: Omit<Dnd5eSpell["duration"], "text">): string {
  const n = d.amount ?? 1;
  const time =
    d.unit === "instantaneous" ? "Instantaneous"
    : d.unit === "until-dispelled" ? (d.orTriggered ? "Until dispelled or triggered" : "Until dispelled")
    : d.unit === "special" ? "Special"
    : plural(n, d.unit); // prettier-ignore
  if (["instantaneous", "until-dispelled", "special"].includes(d.unit)) return time;
  if (d.concentration) return `Concentration, up to ${time}`;
  return d.upTo ? `Up to ${time}` : time;
}

// --- Equipment ------------------------------------------------------------------------------

export const COIN_CP = { PP: 1000, GP: 100, EP: 50, SP: 10, CP: 1 } as const;
export type Coin = keyof typeof COIN_CP;

export function cost(amount: number, coin: Coin): Dnd5eItem["cost"] {
  return { text: `${amount.toLocaleString("en-US")} ${coin}`, cp: Math.round(amount * COIN_CP[coin]) };
}

/** The coin and amount a cost was written in ("15 GP" -> 15, GP). */
export function costParts(c: Dnd5eItem["cost"]): { amount: string; coin: Coin } {
  const m = /^([\d,.]+)\s*(PP|GP|EP|SP|CP)$/.exec(c.text.trim());
  if (m) return { amount: m[1]!.replace(/,/g, ""), coin: m[2] as Coin };
  return { amount: String((c.cp ?? 0) / 100), coin: "GP" };
}

// The SRD writes "1/2 lb." on its own but "1½ lb." after a whole number.
const FRACTIONS: Record<number, [string, string]> = { 0.25: ["1/4", "¼"], 0.5: ["1/2", "½"], 0.75: ["3/4", "¾"] };

export function weight(lb: number): NonNullable<Dnd5eItem["weight"]> {
  if (lb <= 0) return { text: "—", lb: 0 };
  const whole = Math.floor(lb);
  const fraction = FRACTIONS[lb - whole];
  const text = fraction ? (whole ? `${whole}${fraction[1]}` : fraction[0]) : String(lb);
  return { text: `${text} lb.`, lb };
}

type Weapon = NonNullable<Dnd5eItem["weapon"]>;
type Property = Weapon["properties"][number];

/** "Ammunition (Range 150/600; Arrow), Heavy, Two-Handed": by name, as the SRD lists them. */
export function propertiesText(properties: Property[]): string {
  const one = (p: Property) => {
    const range = p.range ? `Range ${p.range.normal}/${p.range.long}` : "";
    if (p.name === "Ammunition") return `Ammunition (${[range, p.ammunition].filter(Boolean).join("; ")})`;
    if (p.name === "Thrown" && range) return `Thrown (${range})`;
    if (p.name === "Versatile" && p.damage) return `Versatile (${p.damage})`;
    return p.name;
  };
  const sorted = [...properties].sort((a, b) => a.name.localeCompare(b.name));
  return sorted.length ? sorted.map(one).join(", ") : "—";
}

type Armor = NonNullable<Dnd5eItem["armor"]>;

export const DON_DOFF: Record<Armor["category"], string> = {
  Light: "1 Minute to Don or Doff",
  Medium: "5 Minutes to Don and 1 Minute to Doff",
  Heavy: "10 Minutes to Don and 5 Minutes to Doff",
  Shield: "Utilize Action to Don or Doff",
};

export function armorClass(category: Armor["category"], value: number, maxDex?: number): Armor["armorClass"] {
  if (category === "Shield") return { text: signed(value), bonus: value };
  if (category === "Heavy") return { text: String(value), base: value, addDex: false };
  return {
    text: `${value} + Dex modifier${maxDex !== undefined ? ` (max ${maxDex})` : ""}`,
    base: value,
    addDex: true,
    ...(maxDex !== undefined ? { maxDex } : {}),
  };
}

// --- Magic items ----------------------------------------------------------------------------

type MagicItem = import("@waystone/schema").Dnd5eMagicItem;
export type Rarity = MagicItem["rarities"][number]["rarity"];

export const rarityText = (rarity: Rarity) => (rarity === "Varies" ? "Rarity Varies" : rarity);

/** "Weapon (Any Sword), Rare (Requires Attunement by a Paladin)". */
export function magicItemMeta(category: MagicItem["category"], subtype: string, rarity: Rarity, attunement: MagicItem["attunement"]): string {
  const kind = subtype ? `${category} (${subtype})` : category;
  const attune = attunement.required ? ` (Requires Attunement${attunement.by ? ` by ${attunement.by}` : ""})` : "";
  return `${kind}, ${rarityText(rarity)}${attune}`;
}

// --- Monsters -------------------------------------------------------------------------------

export const modifier = (score: number) => Math.floor((score - 10) / 2);

/** Challenge rating -> XP and proficiency bonus (2024 rules). */
export const CHALLENGE: Record<string, { xp: number; pb: number }> = {
  "0": { xp: 10, pb: 2 }, "1/8": { xp: 25, pb: 2 }, "1/4": { xp: 50, pb: 2 }, "1/2": { xp: 100, pb: 2 },
  "1": { xp: 200, pb: 2 }, "2": { xp: 450, pb: 2 }, "3": { xp: 700, pb: 2 }, "4": { xp: 1100, pb: 2 },
  "5": { xp: 1800, pb: 3 }, "6": { xp: 2300, pb: 3 }, "7": { xp: 2900, pb: 3 }, "8": { xp: 3900, pb: 3 },
  "9": { xp: 5000, pb: 4 }, "10": { xp: 5900, pb: 4 }, "11": { xp: 7200, pb: 4 }, "12": { xp: 8400, pb: 4 },
  "13": { xp: 10000, pb: 5 }, "14": { xp: 11500, pb: 5 }, "15": { xp: 13000, pb: 5 }, "16": { xp: 15000, pb: 5 },
  "17": { xp: 18000, pb: 6 }, "18": { xp: 20000, pb: 6 }, "19": { xp: 22000, pb: 6 }, "20": { xp: 25000, pb: 6 },
  "21": { xp: 33000, pb: 7 }, "22": { xp: 41000, pb: 7 }, "23": { xp: 50000, pb: 7 }, "24": { xp: 62000, pb: 7 },
  "25": { xp: 75000, pb: 8 }, "26": { xp: 90000, pb: 8 }, "27": { xp: 105000, pb: 8 }, "28": { xp: 120000, pb: 8 },
  "29": { xp: 135000, pb: 9 }, "30": { xp: 155000, pb: 9 },
}; // prettier-ignore

export function challenge(rating: string): Dnd5eMonster["challenge"] {
  const { xp, pb } = CHALLENGE[rating] ?? CHALLENGE["0"]!;
  const xpText = xp.toLocaleString("en-US");
  return { text: `${rating} (XP ${xpText}; PB +${pb})`, rating, xpText, xp, proficiencyBonus: pb };
}

export const MONSTER_SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"] as const;
export type MonsterSize = (typeof MONSTER_SIZES)[number];

export function meta(sizes: MonsterSize[], type: string, alignment: string): Dnd5eMonster["meta"] {
  return { text: `${sizes.join(" or ")} ${type}, ${alignment}`, sizes, type, alignment };
}

export function hitPoints(dice: number, die: number, con: number): Dnd5eMonster["hitPoints"] {
  const bonus = dice * modifier(con);
  const average = Math.max(1, Math.floor((dice * (die + 1)) / 2) + bonus);
  const formula = bonus ? `${dice}d${die} ${bonus < 0 ? "−" : "+"} ${Math.abs(bonus)}` : `${dice}d${die}`; // the SRD's minus sign
  return { text: `${average} (${formula})`, average, dice, die, bonus };
}

export function initiative(bonus: number): Dnd5eMonster["initiative"] {
  return { text: `${signed(bonus)} (${10 + bonus})`, bonus, score: 10 + bonus };
}

export const SPEED_KINDS = ["burrow", "climb", "fly", "swim"] as const;
type Speeds = { walk: number } & Partial<Record<(typeof SPEED_KINDS)[number], number>> & { hover?: boolean };

export function speed(s: Speeds): Dnd5eMonster["speed"] {
  const label = (k: string) => k[0]!.toUpperCase() + k.slice(1);
  const others = SPEED_KINDS.filter((k) => s[k]).map((k) => `${label(k)} ${s[k]} ft.${k === "fly" && s.hover ? " (hover)" : ""}`);
  return {
    text: [`${s.walk} ft.`, ...others].join(", "),
    walk: s.walk,
    ...Object.fromEntries(SPEED_KINDS.filter((k) => s[k]).map((k) => [k, s[k]])),
    ...(s.fly && s.hover ? { hover: true } : {}),
  };
}

export const SENSES = ["Blindsight", "Darkvision", "Tremorsense", "Truesight"] as const;
export type Sense = (typeof SENSES)[number];

export function senses(ranges: Partial<Record<Sense, number>>, passivePerception: number): Dnd5eMonster["senses"] {
  const special = SENSES.filter((s) => ranges[s]).map((s) => `${s} ${ranges[s]} ft.`);
  return { text: [special.join(", "), `Passive Perception ${passivePerception}`].filter(Boolean).join("; "), passivePerception };
}

/** "Blindsight 60 ft., Darkvision 120 ft.; Passive Perception 23" -> the ranges. */
export function senseRanges(text: string): Partial<Record<Sense, number>> {
  const out: Partial<Record<Sense, number>> = {};
  for (const s of SENSES) {
    const m = new RegExp(`${s} (\\d+) ft`).exec(text);
    if (m) out[s] = Number(m[1]);
  }
  return out;
}

export function skills(entries: { name: string; bonus: number }[]): Dnd5eMonster["skills"] | undefined {
  if (!entries.length) return undefined;
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  return { text: sorted.map((e) => `${e.name} ${signed(e.bonus)}`).join(", "), entries: sorted };
}
