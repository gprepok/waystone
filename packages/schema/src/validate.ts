import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import campaignSchema from "../schemas/campaign.schema.json" with { type: "json" };
import characterSchema from "../schemas/character.schema.json" with { type: "json" };
import commonSchema from "../schemas/common.schema.json" with { type: "json" };
import characterBuildSchema from "../schemas/dnd5e.character-build.schema.json" with { type: "json" };
import eventSchema from "../schemas/event.schema.json" with { type: "json" };
import factionSchema from "../schemas/faction.schema.json" with { type: "json" };
import librarySchema from "../schemas/library.schema.json" with { type: "json" };
import locationSchema from "../schemas/location.schema.json" with { type: "json" };
import loreSchema from "../schemas/lore.schema.json" with { type: "json" };
import npcSchema from "../schemas/npc.schema.json" with { type: "json" };
import playerSchema from "../schemas/player.schema.json" with { type: "json" };
import questSchema from "../schemas/quest.schema.json" with { type: "json" };
import sessionSchema from "../schemas/session.schema.json" with { type: "json" };
import encounterSchema from "../schemas/encounter.schema.json" with { type: "json" };
import mapSchema from "../schemas/map.schema.json" with { type: "json" };
import worldSchema from "../schemas/world.schema.json" with { type: "json" };
import type { CampaignDocument } from "./generated/campaign";
import type { CharacterDocument } from "./generated/character";
import type { LoggedEventRecord } from "./generated/event";
import type { FactionDocument } from "./generated/faction";
import type { LibraryDocument } from "./generated/library";
import type { LocationDocument } from "./generated/location";
import type { LoreDocument } from "./generated/lore";
import type { NpcDocument } from "./generated/npc";
import type { PlayerDocument } from "./generated/player";
import type { QuestDocument } from "./generated/quest";
import type { SessionDocument } from "./generated/session";
import type { EncounterDocument } from "./generated/encounter";
import type { MapDocument } from "./generated/map";
import type { WorldDocument } from "./generated/world";

/** Every core document kind, keyed by its `kind` value. */
export interface CoreDocuments {
  library: LibraryDocument;
  world: WorldDocument;
  campaign: CampaignDocument;
  player: PlayerDocument;
  character: CharacterDocument;
  npc: NpcDocument;
  location: LocationDocument;
  quest: QuestDocument;
  session: SessionDocument;
  encounter: EncounterDocument;
  map: MapDocument;
  faction: FactionDocument;
  lore: LoreDocument;
}
export type CoreKind = keyof CoreDocuments;
export type CoreDocument = CoreDocuments[CoreKind];

const documentSchemas = {
  library: librarySchema,
  world: worldSchema,
  campaign: campaignSchema,
  player: playerSchema,
  character: characterSchema,
  npc: npcSchema,
  location: locationSchema,
  quest: questSchema,
  session: sessionSchema,
  encounter: encounterSchema,
  map: mapSchema,
  faction: factionSchema,
  lore: loreSchema,
} as const;

/** Current schemaVersion of each core kind (read from the schemas' `schemaVersion.const`). */
export const CURRENT_SCHEMA_VERSIONS = Object.fromEntries(
  Object.entries(documentSchemas).map(([kind, s]) => [kind, s.properties.schemaVersion.const]),
) as { [K in CoreKind]: CoreDocuments[K]["schemaVersion"] };

const ajv = new Ajv2020({ allErrors: true, strict: true });
ajv.addSchema([commonSchema, eventSchema, characterBuildSchema, ...Object.values(documentSchemas)]);

// Compiled lazily, once per kind (compilation is the expensive part; validation is fast).
const compiled = new Map<string, ValidateFunction>();
function validatorFor(id: string): ValidateFunction {
  let fn = compiled.get(id);
  if (!fn) {
    fn = ajv.getSchema(id);
    if (!fn) throw new Error(`Unknown schema ${id}`);
    compiled.set(id, fn);
  }
  return fn;
}

export interface ValidationIssue {
  /** JSON Pointer to the offending value, e.g. "/levelRange/min" ("" = the document itself). */
  path: string;
  message: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] };

function toIssues(errors: ErrorObject[] | null | undefined): ValidationIssue[] {
  return (errors ?? []).map((e) => ({
    path: e.instancePath,
    message:
      e.keyword === "additionalProperties"
        ? `unknown property "${String(e.params.additionalProperty)}"`
        : (e.message ?? "is invalid"),
  }));
}

export function isCoreKind(kind: unknown): kind is CoreKind {
  return typeof kind === "string" && Object.hasOwn(documentSchemas, kind);
}

/** Validate a core document of the given kind. */
export function validateDocument<K extends CoreKind>(
  kind: K,
  data: unknown,
): ValidationResult<CoreDocuments[K]> {
  const validate = validatorFor(documentSchemas[kind].$id);
  return validate(data)
    ? { ok: true, value: data as CoreDocuments[K] }
    : { ok: false, issues: toIssues(validate.errors) };
}

/** Validate one event-log record. */
export function validateEvent(data: unknown): ValidationResult<LoggedEventRecord> {
  const validate = validatorFor(eventSchema.$id);
  return validate(data)
    ? { ok: true, value: data as LoggedEventRecord }
    : { ok: false, issues: toIssues(validate.errors) };
}
