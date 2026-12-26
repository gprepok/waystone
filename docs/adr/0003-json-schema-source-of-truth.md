# ADR 0003 — JSON Schema as the single source of truth, validated directly on both sides

- **Status:** Accepted
- **Date:** 2026-12-26

## Context
Documents are written by the UI (TypeScript) and checked by the server (Python). The plan called for JSON Schema as the source of truth, with Pydantic models and Zod schemas generated from it. Generated validation models in two languages are two more things that can drift or fail to express a schema feature.

## Decision
- Schemas live in `packages/schema/schemas/*.schema.json` (draft 2020-12). A document schema is any schema with `properties.kind.const`. Its `properties.schemaVersion.const` is the kind's **current version**, which drives migrations on the server.
- **TypeScript types** are generated with `json-schema-to-typescript` (`pnpm --filter @waystone/schema generate`) and committed. CI fails if they are stale.
- **The UI validates** with Ajv (compiled once per kind, `allErrors`, strict mode), via `validateDocument(kind, data)`. Results carry JSON-Pointer paths for form errors.
- **The server validates** every write of a known kind with `jsonschema`, using the same files (bundled into the executable). It returns `422 invalid_document` with per-field `issues`.
- Kinds without a schema (for example those a system module defines later) pass through. System modules will ship their own schemas the same way.
- `$id`s use the reserved `.invalid` TLD (`https://waystone.invalid/schemas/...`), so nothing ever tries to fetch them.
- To keep behaviour identical across both validators, schemas use only portable keywords. No `format` (patterns instead), and no custom keywords.
- Core documents use `additionalProperties: false` to catch typos. A namespaced `ext` object holds free-form plug-in data.

## Consequences
- Changing a document format means editing the schema, bumping `schemaVersion`, registering a server migration and regenerating the types.
- Validation messages from the two libraries differ in wording. The UI should map issues to translated messages by path and keyword, not show raw text.
- Zod and generated Pydantic models are not used. Pydantic stays for API request bodies.
