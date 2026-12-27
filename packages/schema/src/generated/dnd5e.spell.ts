/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A D&D 5e spell (2024 rules), from a content pack (SRD, homebrew). The *text* fields are the authoritative wording; the structured fields beside them are derived for filtering and automation.
 */
export interface Dnd5ESpell {
  kind: "dnd5e.spell";
  schemaVersion: 1;
  /**
   * Stable reference '<pack>:spell:<slug>', e.g. 'srd-5.2:spell:fireball'.
   */
  key: string;
  name: Name;
  /**
   * 0 = cantrip.
   */
  level: number;
  school:
    | "Abjuration"
    | "Conjuration"
    | "Divination"
    | "Enchantment"
    | "Evocation"
    | "Illusion"
    | "Necromancy"
    | "Transmutation";
  /**
   * Classes whose spell list includes this spell, as printed.
   */
  classes: string[];
  castingTime: SpellCastingTime;
  range: SpellRange;
  components: SpellComponents;
  duration: SpellDuration;
  /**
   * Markdown. *Italics* name other spells, ***bold italics*** label sub-effects.
   */
  description?: string;
  /**
   * 'Using a Higher-Level Spell Slot.' text (Markdown).
   */
  higherLevels?: string;
  /**
   * 'Cantrip Upgrade.' text (Markdown).
   */
  cantripUpgrade?: string;
  /**
   * Stat blocks of creatures the spell summons or creates (values often depend on the caster).
   */
  statBlocks?: Dnd5EMonster[];
  source: ContentSource1;
  /**
   * Homebrew only: whether the published player view includes it (DM-only by default).
   */
  visibility?: Visibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ext?: Extensions;
}
export interface SpellCastingTime {
  text: string;
  ritual: boolean;
  unit: "action" | "bonus-action" | "reaction" | "minute" | "hour" | "special";
  amount?: number;
  /**
   * For reactions: when it is taken.
   */
  trigger?: string;
}
export interface SpellRange {
  text: string;
  kind: "self" | "touch" | "distance" | "sight" | "unlimited" | "special";
  feet?: number;
  miles?: number;
  /**
   * For Self ranges with an area, e.g. '15-foot Cone'.
   */
  area?: string;
}
export interface SpellComponents {
  text: string;
  verbal: boolean;
  somatic: boolean;
  material: string | null;
  materialCostGp?: number;
  materialConsumed?: boolean;
}
export interface SpellDuration {
  text: string;
  concentration: boolean;
  unit: "instantaneous" | "round" | "minute" | "hour" | "day" | "until-dispelled" | "special";
  amount?: number;
  /**
   * 'Up to 1 hour': can end earlier.
   */
  upTo?: boolean;
  /**
   * 'Until dispelled or triggered'.
   */
  orTriggered?: boolean;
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
export interface ContentSource1 {
  pack: string;
  /**
   * Page in the source document.
   */
  page?: number;
}
