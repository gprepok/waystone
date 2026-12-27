import { Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKind } from "../../content/api";
import type { StoredEntry, Subclass } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { contentLabel } from "../characters/components";
import { DocumentEditor } from "../editing/DocumentEditor";
import { FeaturesEditor } from "./ClassForm";
import type { ClassFeatureDraft } from "./classParts";
import { FieldGroup } from "./parts";

interface Draft {
  name: string;
  classKey: string;
  tagline: string;
  description: string;
  features: ClassFeatureDraft[];
  players: boolean;
}

export const subclassDraft = (s: Subclass): Draft => ({
  name: s.name,
  classKey: s.class,
  tagline: s.tagline ?? "",
  description: s.description ?? "",
  features: s.features.map((f) => ({ level: f.level, name: f.name, description: f.description })),
  players: s.visibility === "players",
});

export const subclassFields = (d: Draft): Partial<Subclass> => ({
  name: d.name.trim(),
  class: d.classKey,
  tagline: d.tagline.trim(),
  description: d.description,
  features: [...d.features].sort((a, b) => a.level - b.level).map((f) => ({ level: f.level, name: f.name.trim(), description: f.description })),
  visibility: d.players ? "players" : "dm",
});

/** The levels a class gives subclass features at: its subclass level and the table's "Subclass feature" rows. */
function subclassLevels(cls: { name: string; features: { level: number; name: string }[]; featuresTable: { rows: string[][] } } | undefined): number[] {
  if (!cls) return [];
  const first = cls.features.find((f) => f.name === `${cls.name} Subclass`)?.level;
  const later = cls.featuresTable.rows.flatMap((r, i) => ((r[2] ?? "").split(", ").includes("Subclass feature") ? [i + 1] : []));
  return [...(first ? [first] : []), ...later];
}

export function SubclassForm({ entry, onClose }: { entry: StoredEntry<"subclasses">; onClose: () => void }) {
  const { t } = useTranslation();
  const classes = useKind("classes");
  const [d, setDraft] = useState(() => subclassDraft(entry.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const list = classes.status === "ready" ? [...classes.value.values()].sort((a, b) => a.name.localeCompare(b.name)) : [];
  const cls = list.find((c) => c.key === d.classKey) as unknown as Parameters<typeof subclassLevels>[0];
  const levels = subclassLevels(cls);
  const changes = diff<Subclass>(entry.data, subclassFields(d));
  const invalid = !d.name.trim() || !d.classKey || d.features.some((f) => !f.name.trim());

  return (
    <DocumentEditor stored={entry} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={invalid}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("homebrew.subclasses.class")}
          value={d.classKey}
          onChange={(e) => set("classKey", e.target.value)}
          options={list.map((c) => ({ value: c.key, label: contentLabel(c, t) }))}
        />
        <TextField label={t("homebrew.subclasses.tagline")} placeholder="Guard the old words" value={d.tagline} onChange={(e) => set("tagline", e.target.value)} />
      </div>
      <TextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={4} />
      <FieldGroup title={t("homebrew.classes.features")} hint={levels.length ? t("homebrew.subclasses.featuresHint", { levels: levels.join(", ") }) : undefined}>
        <FeaturesEditor features={d.features} onChange={(v) => set("features", v)} levels={levels.length ? levels : undefined} />
      </FieldGroup>
      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
