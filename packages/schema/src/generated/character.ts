/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

/**
 * 26-character ULID (time-sortable unique id).
 */
export type Ulid = string;
export type Name = string;
/**
 * Key of a content pack entry, e.g. 'srd-5.2:class:wizard'.
 */
export type ContentKey = string;
export type SkillId =
  | "acrobatics"
  | "animal-handling"
  | "arcana"
  | "athletics"
  | "deception"
  | "history"
  | "insight"
  | "intimidation"
  | "investigation"
  | "medicine"
  | "nature"
  | "perception"
  | "performance"
  | "persuasion"
  | "religion"
  | "sleight-of-hand"
  | "stealth"
  | "survival";
export type BuildItem = (
  | {
      item: ContentKey;
    }
  | {
      name: string;
    }
) & {
  item?: ContentKey;
  /**
   * For items that aren't in a content pack.
   */
  name?: string;
  quantity: number;
  /**
   * Worn, wielded or held: what counts for Armor Class, attacks and item effects.
   */
  equipped?: boolean;
  attuned?: boolean;
  /**
   * For a magic item that is a weapon or armor of a chosen kind (e.g. 'Weapon, +1, +2, or +3'): the item it is, e.g. 'srd-5.2:item:longsword'.
   */
  base?: ContentKey;
  /**
   * Which version of the magic item, e.g. '+2', or 'fire' for a Belt of Giant Strength.
   */
  variant?: string;
};
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;
/**
 * Markdown text.
 */
export type RichText = string;
/**
 * @maxItems 100
 */
export type Tags = string[];
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * Markdown notes that are never published to players, regardless of visibility.
 */
export type DmNotes = string;
/**
 * @maxItems 1000
 */
export type Links = Link[];

/**
 * `worlds/<world>/campaigns/<campaign>/characters/<id>.json`: a player character. The sheet is calculated from `build` by the campaign's game system; `state` is what changes in play.
 */
export interface CharacterDocument {
  kind: "character";
  schemaVersion: 1;
  id: Ulid;
  campaignId: Ulid;
  /**
   * The player (real person) who plays this character, if assigned.
   */
  playerId?: Ulid;
  name: Name;
  system: GameSystemRef;
  build: Dnd5ECharacterBuild;
  state?: CharacterState;
  /**
   * Experience points, in a campaign that advances by XP. Absent: the least for the character's level.
   */
  xp?: number;
  /**
   * Where the XP came from, newest last: a session's award (Wrap-up), a story award or a correction.
   *
   * @maxItems 2000
   */
  xpHistory?: XpEntry[];
  details?: CharacterDetails;
  tags?: Tags;
  visibility: Visibility;
  dmNotes?: DmNotes;
  links?: Links;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  ext?: Extensions;
}
/**
 * Game system module and ruleset this campaign uses.
 */
export interface GameSystemRef {
  /**
   * System module id, e.g. 'dnd5e'.
   */
  id: string;
  /**
   * Ruleset within the system, e.g. '2024' (SRD 5.2) or '2014' (SRD 5.1).
   */
  ruleset: string;
}
/**
 * The choices that make a D&D 2024 character: everything on the sheet is calculated from these and the rules content (packages/system-dnd5e-2024). Derived numbers are never stored, so a rules fix can't leave stale values behind.
 */
export interface Dnd5ECharacterBuild {
  abilityScores: BuildAbilityScores;
  species?: BuildSpecies;
  background?: BuildBackground;
  /**
   * Classes in the order they were taken; the first is the starting class.
   *
   * @minItems 1
   */
  classes: [BuildClass, ...BuildClass[]];
  feats?: BuildFeat[];
  equipment?: BuildItem[];
  spells?: BuildSpell[];
  languages?: string[];
  tools?: string[];
}
export interface BuildAbilityScores {
  method: "standard-array" | "point-buy" | "rolled" | "manual";
  base: AbilityScores;
}
export interface AbilityScores {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
}
export interface BuildSpecies {
  key: ContentKey;
  size?: "Tiny" | "Small" | "Medium" | "Large";
  /**
   * Skills granted by species traits (e.g. Human Skillful, Elf Keen Senses).
   */
  skills?: SkillId[];
  choices?: BuildChoices;
}
/**
 * Other named choices (e.g. { "elven-lineage": "high-elf" }); kept for the sheet and future rules.
 */
export interface BuildChoices {
  [k: string]: string | undefined;
}
export interface BuildBackground {
  key: ContentKey;
  abilityIncreases?: AbilityIncreases;
  /**
   * Starting equipment option, e.g. 'A'.
   */
  equipment?: string;
}
/**
 * Increases to ability scores, e.g. { "str": 2, "con": 1 }.
 */
export interface AbilityIncreases {
  [k: string]: number | undefined;
}
export interface BuildClass {
  key: ContentKey;
  level: number;
  subclass?: ContentKey;
  /**
   * Skill proficiencies chosen from this class's list.
   */
  skills?: SkillId[];
  expertise?: SkillId[];
  /**
   * Rolled Hit Points for the levels of this class in order, leaving out the character's very first level (it always takes the maximum). Missing rolls use the fixed value.
   *
   * @maxItems 20
   */
  hitPointRolls?:
    | []
    | [number]
    | [number, number]
    | [number, number, number]
    | [number, number, number, number]
    | [number, number, number, number, number]
    | [number, number, number, number, number, number]
    | [number, number, number, number, number, number, number]
    | [number, number, number, number, number, number, number, number]
    | [number, number, number, number, number, number, number, number, number]
    | [number, number, number, number, number, number, number, number, number, number]
    | [number, number, number, number, number, number, number, number, number, number, number]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ]
    | [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number
      ];
  /**
   * Weapons (item keys) whose mastery property this class's Weapon Mastery feature unlocks.
   */
  weaponMasteries?: ContentKey[];
  choices?: BuildChoices;
}
export interface BuildFeat {
  key: ContentKey;
  /**
   * What granted it: the background, a species trait (Human Versatile), or a class feature (Fighting Style, Ability Score Improvement...).
   */
  source: "background" | "species" | "class";
  class?: ContentKey;
  /**
   * Class level it was gained at.
   */
  level?: number;
  abilityIncreases?: AbilityIncreases;
  /**
   * Skills chosen through the feat (e.g. Skilled).
   */
  skills?: SkillId[];
  choices?: BuildChoices;
}
export interface BuildSpell {
  key: ContentKey;
  /**
   * The class it is prepared or known for.
   */
  class?: ContentKey;
  /**
   * The feat it comes from (e.g. Magic Initiate), instead of a class.
   */
  feat?: ContentKey;
  prepared?: boolean;
}
/**
 * What changes during play. Absent values mean 'fresh': full Hit Points, no slots spent.
 */
export interface CharacterState {
  hitPoints?: number;
  tempHitPoints?: number;
  /**
   * Hit Point Dice spent, by die size, e.g. { "10": 2 }.
   */
  hitDiceSpent?: {
    [k: string]: number | undefined;
  };
  /**
   * Spell slots spent, by slot level ('pact' for Pact Magic).
   */
  spellSlotsSpent?: {
    [k: string]: number | undefined;
  };
  conditions?: string[];
  exhaustion?: number;
  heroicInspiration?: boolean;
  /**
   * The spell (or effect) the character is concentrating on.
   */
  concentration?: string;
  deathSaves?: {
    successes?: number;
    failures?: number;
  };
}
export interface XpEntry {
  at: Timestamp;
  /**
   * XP added (negative: taken away).
   */
  amount: number;
  reason?: string;
  /**
   * The session whose Wrap-up awarded it.
   */
  sessionId?: Ulid;
  /**
   * Fights in the session's award.
   */
  fights?: number;
  /**
   * Completed quests in the session's award.
   */
  quests?: number;
}
export interface CharacterDetails {
  alignment?: string;
  appearance?: RichText;
  personality?: RichText;
  backstory?: RichText;
  notes?: RichText;
}
/**
 * Typed reference to another entity (basis for the relationship map).
 */
export interface Link {
  /**
   * Relationship, e.g. 'ally', 'member-of', 'located-in'.
   */
  type: string;
  target: Ulid;
  note?: string;
  visibility?: Visibility;
}
/**
 * Free-form data for plug-ins and future features, keyed by namespace. Preserved as-is.
 */
export interface Extensions {
  [k: string]: unknown | undefined;
}
