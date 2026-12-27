/* Generated from packages/schema/schemas — do not edit.
 * Run `pnpm --filter @waystone/schema generate` after changing a schema. */

export type Name = string;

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
  description: string;
  /**
   * 'Using a Higher-Level Spell Slot.' text (Markdown).
   */
  higherLevels?: string;
  /**
   * 'Cantrip Upgrade.' text (Markdown).
   */
  cantripUpgrade?: string;
  source: ContentSource;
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
