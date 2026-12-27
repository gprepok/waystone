/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;
export type Ability =
  "Strength" | "Dexterity" | "Constitution" | "Intelligence" | "Wisdom" | "Charisma";
/**
 * Who can see this: only the DM, or also players (included in the published player view).
 */
export type Visibility = "dm" | "players";
/**
 * UTC date-time in ISO 8601, e.g. 2026-12-26T21:00:00Z.
 */
export type Timestamp = string;

/**
 * A piece of D&D 5e equipment, mount, vehicle or purchasable service. Text fields hold the printed values; cp/lb and the typed blocks are derived for inventory maths and the character sheet.
 */
export interface Dnd5EItem {
  kind: "dnd5e.item";
  schemaVersion: 1;
  key: string;
  name: Name;
  category:
    | "weapon"
    | "armor"
    | "tool"
    | "gear"
    | "ammunition"
    | "arcane-focus"
    | "druidic-focus"
    | "holy-symbol"
    | "mount"
    | "tack"
    | "vessel"
    | "lifestyle"
    | "food"
    | "lodging"
    | "service"
    | "poison";
  cost: ItemCost;
  weight?: ItemWeight;
  /**
   * Markdown.
   */
  description?: string;
  weapon?: WeaponStats;
  armor?: ArmorStats;
  tool?: ToolDetails;
  ammunition?: {
    amount: number;
    storage: string;
  };
  mount?: {
    carryingCapacity: ItemWeight;
  };
  vessel?: VesselStats;
  poison?: {
    type: "Contact" | "Ingested" | "Inhaled" | "Injury";
  };
  service?: {
    availability?: string;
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
export interface ItemCost {
  text: string;
  /**
   * Value in copper pieces (1 GP = 100 cp).
   */
  cp?: number;
  /**
   * 'day', 'mile'… for recurring costs.
   */
  per?: string;
}
export interface ItemWeight {
  text: string;
  /**
   * Pounds; 0 when printed as '—' (negligible).
   */
  lb?: number;
  note?: string;
}
export interface WeaponStats {
  category: "Simple" | "Martial";
  type: "Melee" | "Ranged";
  damage: {
    text: string;
    dice?: string;
    type?: string;
  };
  propertiesText: string;
  properties: WeaponPropertyUse[];
  mastery: string;
}
export interface WeaponPropertyUse {
  name: string;
  range?: {
    normal: number;
    long: number;
  };
  ammunition?: string;
  /**
   * Versatile two-handed damage dice.
   */
  damage?: string;
}
export interface ArmorStats {
  category: "Light" | "Medium" | "Heavy" | "Shield";
  donDoff: string;
  armorClass: {
    text: string;
    base?: number;
    addDex?: boolean;
    maxDex?: number;
    /**
     * Shields: added to AC.
     */
    bonus?: number;
  };
  strength: {
    text: string;
    minimum?: number;
  };
  stealthDisadvantage: boolean;
}
export interface ToolDetails {
  type: "artisan" | "other";
  ability: Ability;
  utilize: string;
  craft?: string[];
  variants?: string;
}
/**
 * Values as printed ('—' where not applicable).
 */
export interface VesselStats {
  speed: string;
  crew: string;
  passengers: string;
  cargoTons: string;
  armorClass: string;
  hitPoints: string;
  damageThreshold: string;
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
