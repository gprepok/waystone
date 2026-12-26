"""Validate documents against the shared JSON Schemas in packages/schema (single source of truth).

The same files generate the UI's TypeScript types and validators, so both sides always agree.
"""

import json
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from ..resources import schema_dir
from .migrations import MigrationRegistry, registry

Issue = dict[str, str]  # {"path": JSON Pointer, "message": ...}


class SchemaSet:
    def __init__(self, directory: Path) -> None:
        schemas = [
            json.loads(f.read_text(encoding="utf-8"))
            for f in sorted(directory.glob("*.schema.json"))
        ]
        if not schemas:
            raise FileNotFoundError(f"No schemas found in {directory}")
        reg: Registry = Registry().with_resources(
            (s["$id"], Resource.from_contents(s)) for s in schemas
        )
        self.versions: dict[str, int] = {}
        self._validators: dict[str, Draft202012Validator] = {}
        for schema in schemas:
            props = schema.get("properties", {})
            kind = props.get("kind", {}).get("const")
            if kind is None:
                continue  # building blocks or non-document records (common, event)
            Draft202012Validator.check_schema(schema)
            self.versions[kind] = props["schemaVersion"]["const"]
            self._validators[kind] = Draft202012Validator(schema, registry=reg)

    def knows(self, kind: str) -> bool:
        return kind in self._validators

    def issues(self, doc: dict[str, Any]) -> list[Issue]:
        """Validation problems for a document of a known kind ([] = valid or unknown kind)."""
        validator = self._validators.get(doc.get("kind", ""))
        if validator is None:
            return []
        return [
            {"path": "".join(f"/{p}" for p in err.absolute_path), "message": err.message}
            for err in sorted(validator.iter_errors(doc), key=lambda e: list(e.absolute_path))
        ]


@cache
def core_schemas() -> SchemaSet:
    return SchemaSet(schema_dir())


@cache
def core_migrations() -> MigrationRegistry:
    """The global migration registry, with current versions taken from the schemas."""
    for kind, version in core_schemas().versions.items():
        registry.define(kind, version)
    return registry
