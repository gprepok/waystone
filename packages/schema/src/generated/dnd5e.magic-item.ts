/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
export type AbilityId = "str" | "dex" | "con" | "int" | "wis" | "cha";
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A D&D 5e magic item (2024 rules). metaText is the printed category line; the fields beside it are derived from it.
 */
export interface Dnd5EMagicItem {
  kind: "dnd5e.magic-item";
  schemaVersion: 1;
  key: string;
  name: Name;
  /**
   * e.g. 'Weapon (Any Sword), Rare (Requires Attunement)'.
   */
  metaText: string;
  category:
    "Armor" | "Potion" | "Ring" | "Rod" | "Scroll" | "Staff" | "Wand" | "Weapon" | "Wondrous Item";
  /**
   * Base item or restriction in brackets, e.g. 'Longsword', 'Any Medium or Heavy, Except Hide Armor'.
   */
  subtype?: string;
  rarityText: string;
  /**
   * One entry per rarity; variant says which version has it ('+1', 'Silver or Brass').
   *
   * @minItems 1
   */
  rarities: [
    {
      rarity: "Common" | "Uncommon" | "Rare" | "Very Rare" | "Legendary" | "Artifact" | "Varies";
      variant?: string;
    },
    ...{
      rarity: "Common" | "Uncommon" | "Rare" | "Very Rare" | "Legendary" | "Artifact" | "Varies";
      variant?: string;
    }[]
  ];
  attunement: {
    required: boolean;
    /**
     * Restriction, e.g. 'a Wizard', 'a Sorcerer, Warlock, or Wizard'.
     */
    by?: string;
  };
  /**
   * Markdown, including tables.
   */
  description?: string;
  rules?: MagicItemRules;
  /**
   * Creatures the item creates or summons.
   */
  statBlocks?: Dnd5EMonster[];
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
/**
 * What a homebrew magic item changes on the character sheet while equipped (and attuned, if it needs it). The SRD's items are described by the engine itself; other effects stay as text.
 */
export interface MagicItemRules {
  /**
   * A magic weapon's bonus to attack and damage rolls, or magic armor's to Armor Class.
   */
  bonus?: number;
  /**
   * Bonus to Armor Class (Ring of Protection: 1).
   */
  armorClass?: number;
  /**
   * Bonus to Armor Class without armor or a Shield (Bracers of Defense: 2).
   */
  unarmoredArmorClass?: number;
  /**
   * Bonus to every saving throw.
   */
  saves?: number;
  /**
   * Bonus to spell attack rolls.
   */
  spellAttack?: number;
  /**
   * Sets an ability score, unless it is already higher (Gauntlets of Ogre Power: Strength 19).
   */
  setScore?: {
    ability: AbilityId;
    score: number;
  };
}
/**
 * A D&D 5e stat block (2024 rules). Every *text* field holds the printed value; numbers beside it are derived for the combat tracker. Printed values are never corrected (see the pack's REVIEW.md for known errata).
 */
export interface Dnd5EMonster {
  kind: "dnd5e.monster";
  schemaVersion: 1;
  key: string;
  name: Name;
  /**
   * Section the stat block appears in, e.g. 'Black Dragons', 'Animals'.
   */
  group?: string;
  meta: MonsterMeta;
  armorClass: {
    text: string;
    value?: number;
    note?: string;
  };
  initiative: {
    text: string;
    bonus?: number;
    score?: number;
  };
  hitPoints: {
    text: string;
    average?: number;
    dice?: number;
    die?: number;
    bonus?: number;
  };
  speed: {
    text: string;
    walk?: number;
    burrow?: number;
    climb?: number;
    fly?: number;
    swim?: number;
    hover?: boolean;
  };
  abilities: {
    str: MonsterAbility;
    dex: MonsterAbility;
    con: MonsterAbility;
    int: MonsterAbility;
    wis: MonsterAbility;
    cha: MonsterAbility;
  };
  skills?: {
    text: string;
    entries: {
      name: string;
      bonus: number;
    }[];
  };
  resistances?: string;
  vulnerabilities?: string;
  immunities?: string;
  gear?: string;
  languages?: string;
  senses: {
    text: string;
    passivePerception?: number;
  };
  challenge: {
    text: string;
    /**
     * '0', '1/8', '1/4', '1/2', '1'…'30'.
     */
    rating?: string;
    xpText?: string;
    xp?: number;
    xpInLair?: number;
    proficiencyBonus?: number;
  };
  traits?: StatBlockEntry[];
  actions?: StatBlockEntry[];
  bonusActions?: StatBlockEntry[];
  reactions?: StatBlockEntry[];
  legendaryActions?: {
    intro: string;
    uses?: number;
    usesInLair?: number;
    entries: StatBlockEntry[];
  };
  source: ContentSource;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
export interface MonsterMeta {
  text: string;
  sizes?: ("Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan")[];
  type?: string;
  /**
   * When the creature can be one of several types.
   */
  typeOptions?: string[];
  tags?: string[];
  /**
   * Size of the individual creatures in a swarm.
   */
  swarmOf?: string;
  alignment: string;
}
export interface MonsterAbility {
  score: number;
  mod: number;
  save: number;
}
export interface StatBlockEntry {
  name: string;
  /**
   * Markdown, as printed.
   */
  description: string;
  /**
   * 'Recharge 5–6', '3/Day', '2/Day Each'…
   */
  usage?: string;
  attack?: StatBlockAttack;
  save?: {
    ability: string;
    dc: number;
  };
}
export interface StatBlockAttack {
  type: "melee" | "ranged" | "melee-or-ranged";
  bonus: number;
  condition?: string;
  reach?: number;
  range?: {
    normal: number;
    long?: number;
  };
  damage?: {
    average: number;
    formula?: string;
    type: string;
  };
}
export interface ContentSource {
  pack: string;
  /**
   * Page in the source document.
   */
  page?: number;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}
