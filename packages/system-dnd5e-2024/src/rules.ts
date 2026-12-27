import type {
  Dnd5eBackground,
  Dnd5eClass,
  Dnd5eFeat,
  Dnd5eItem,
  Dnd5eMagicItem,
  Dnd5eSpecies,
  Dnd5eSpell,
  Dnd5eSubclass,
  Dnd5eTable,
} from "@waystone/schema";

/** The rules content a character is calculated against (from one or more content packs). */
export interface Rules {
  classes: ReadonlyMap<string, Dnd5eClass>;
  subclasses: ReadonlyMap<string, Dnd5eSubclass>;
  species: ReadonlyMap<string, Dnd5eSpecies>;
  backgrounds: ReadonlyMap<string, Dnd5eBackground>;
  feats: ReadonlyMap<string, Dnd5eFeat>;
  items: ReadonlyMap<string, Dnd5eItem>;
  magicItems: ReadonlyMap<string, Dnd5eMagicItem>;
  spells: ReadonlyMap<string, Dnd5eSpell>;
  /** Rows of the Multiclass Spellcaster table: [caster level, slots for levels 1..9]. */
  multiclassSlots: string[][];
}

export interface RulesContent {
  classes?: Dnd5eClass[];
  subclasses?: Dnd5eSubclass[];
  species?: Dnd5eSpecies[];
  backgrounds?: Dnd5eBackground[];
  feats?: Dnd5eFeat[];
  equipment?: Dnd5eItem[];
  "magic-items"?: Dnd5eMagicItem[];
  spells?: Dnd5eSpell[];
  tables?: Dnd5eTable[];
}

const byKey = <T extends { key: string }>(entries: T[] = []) => new Map(entries.map((e) => [e.key, e]));

/** Index a pack's entries (arrays per kind, as served by /api/packs/<id>/kinds/<kind>). */
export function makeRules(content: RulesContent): Rules {
  const table = content.tables?.find((t) => t.key.endsWith(":multiclass-spellcaster-spell-slots-per-spell-level"));
  return {
    classes: byKey(content.classes),
    subclasses: byKey(content.subclasses),
    species: byKey(content.species),
    backgrounds: byKey(content.backgrounds),
    feats: byKey(content.feats),
    items: byKey(content.equipment),
    magicItems: byKey(content["magic-items"]),
    spells: byKey(content.spells),
    multiclassSlots: table?.rows ?? [],
  };
}

/** The kinds of pack entries `makeRules` needs. */
export const RULES_KINDS = ["classes", "subclasses", "species", "backgrounds", "feats", "equipment", "magic-items", "spells", "tables"] as const;
