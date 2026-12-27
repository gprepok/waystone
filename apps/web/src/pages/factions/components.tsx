import { Link, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Checkbox, Dialog, Select, TextArea, TextField } from "@waystone/ui";
import { BookOpenText, Flag } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { MentionTextArea } from "../mentions";
import {
  type Faction,
  LORE_CATEGORIES,
  type Lore,
  type LoreCategory,
  type StoredFaction,
  type StoredLore,
  createFaction,
  createLore,
} from "../../data/factions";
import { useLocations } from "../../data/locations";
import { diff, parseList } from "../../data/merge";
import { ATTITUDES, type Attitude, useNpcs } from "../../data/npcs";
import type { StoredWorld } from "../../data/worlds";
import { StorageError } from "../../storage";
import { VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";
import { AttitudeBadge } from "../npcs/components";

export function FactionCard({ faction, memberCount }: { faction: StoredFaction; memberCount?: number }) {
  const { t } = useTranslation();
  const f = faction.data;
  return (
    <Link to="/factions/$factionId" params={{ factionId: f.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-2">
        <span className="flex items-center gap-2 font-display text-xl text-ink group-hover:text-arcane-ink">
          <Flag className="size-4 shrink-0 text-arcane" aria-hidden />
          {f.name}
        </span>
        {f.summary && <p className="line-clamp-2 text-muted">{f.summary}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm text-faint">
          <AttitudeBadge attitude={f.attitude} />
          {memberCount !== undefined && memberCount > 0 && <span>{t("factions.memberCount", { count: memberCount })}</span>}
          <VisibilityBadge visibility={f.visibility} />
        </div>
      </Card>
    </Link>
  );
}

export function LoreRow({ lore }: { lore: StoredLore }) {
  const { t } = useTranslation();
  const l = lore.data;
  return (
    <Link to="/lore/$loreId" params={{ loreId: l.id }} className="group flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 hover:bg-raised/70">
      <BookOpenText className="size-4 shrink-0 text-arcane" aria-hidden />
      <span className="text-ink group-hover:text-arcane-ink">{l.name}</span>
      <Badge>{t(`lore.categories.${l.category}`)}</Badge>
      {l.visibility === "players" && <VisibilityBadge visibility="players" />}
      {l.summary && <span className="w-full truncate pl-6 text-sm text-faint sm:w-auto sm:pl-0">{l.summary}</span>}
    </Link>
  );
}

/** One dialog for both: a faction needs a name; a lore entry a name and a category. */
export function CreateEntityDialog({ world, kind, onClose }: { world: StoredWorld; kind: "faction" | "lore"; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<LoreCategory>("history");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ns = kind === "faction" ? "factions" : "lore";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (kind === "faction") {
        const f = await createFaction(world, { name: name.trim() });
        onClose();
        void navigate({ to: "/factions/$factionId", params: { factionId: f.data.id } });
      } else {
        const l = await createLore(world, { name: name.trim(), category });
        onClose();
        void navigate({ to: "/lore/$loreId", params: { loreId: l.data.id } });
      }
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t(`${ns}.createTitle`)} description={t(`${ns}.createDescription`)}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField label={t("fields.name")} placeholder={t(`${ns}.namePlaceholder`)} value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} required maxLength={200} autoFocus />
        {kind === "lore" && (
          <Select label={t("lore.category")} value={category} onChange={(e) => setCategory(e.target.value as LoreCategory)} options={LORE_CATEGORIES.map((c) => ({ value: c, label: t(`lore.categories.${c}`) }))} />
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {t(`${ns}.create`)}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const sharedDraft = (d: { summary?: string; description?: string; tags?: string[]; visibility: "dm" | "players"; dmNotes?: string; name: string }) => ({
  name: d.name,
  summary: d.summary ?? "",
  description: d.description ?? "",
  tags: (d.tags ?? []).join(", "),
  players: d.visibility === "players",
  dmNotes: d.dmNotes ?? "",
});

function sharedChanges(draft: ReturnType<typeof sharedDraft>) {
  return {
    name: draft.name.trim(),
    summary: draft.summary.trim(),
    description: draft.description,
    tags: parseList(draft.tags),
    visibility: draft.players ? ("players" as const) : ("dm" as const),
    dmNotes: draft.dmNotes,
  };
}

function SharedFields({ draft, set, children }: { draft: ReturnType<typeof sharedDraft>; set: (key: keyof ReturnType<typeof sharedDraft>, value: string | boolean) => void; children?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <TextArea label={t("fields.summary")} hint={t("fields.summaryHint")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={500} />
      {children}
      <MentionTextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={draft.description} onChange={(e) => set("description", e.target.value)} rows={8} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("fields.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
      <MentionTextArea label={t("fields.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={4} />
    </>
  );
}

export function FactionForm({ faction, onClose }: { faction: StoredFaction; onClose: () => void }) {
  const { t } = useTranslation();
  const npcs = useNpcs(faction.data.worldId);
  const locations = useLocations(faction.data.worldId);
  const f = faction.data;
  const [draft, setDraft] = useState(() => ({
    ...sharedDraft(f),
    goals: f.goals ?? "",
    attitude: (f.attitude ?? "") as Attitude | "",
    leaderId: f.leaderId ?? "",
    headquartersId: f.headquartersId ?? "",
  }));
  const set = (key: string, value: string | boolean) => setDraft((d) => ({ ...d, [key]: value }));
  const changes = diff<Faction>(f, {
    ...sharedChanges(draft),
    goals: draft.goals,
    attitude: draft.attitude || undefined,
    leaderId: draft.leaderId || undefined,
    headquartersId: draft.headquartersId || undefined,
  });
  return (
    <DocumentEditor stored={faction} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={!draft.name.trim()}>
      <SharedFields draft={draft} set={set}>
        <MentionTextArea label={t("factions.goals")} hint={t("factions.goalsHint")} value={draft.goals} onChange={(e) => set("goals", e.target.value)} rows={4} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label={t("npcs.attitude")}
            value={draft.attitude}
            onChange={(e) => set("attitude", e.target.value)}
            options={[{ value: "", label: t("npcs.notSet") }, ...ATTITUDES.map((a) => ({ value: a, label: t(`npcs.attitudes.${a}`) }))]}
          />
          <Select
            label={t("factions.leader")}
            value={draft.leaderId}
            onChange={(e) => set("leaderId", e.target.value)}
            options={[{ value: "", label: t("npcs.notSet") }, ...(npcs.status === "ready" ? npcs.docs.map((n) => ({ value: n.data.id, label: n.data.name })) : [])]}
          />
          <Select
            label={t("factions.headquarters")}
            value={draft.headquartersId}
            onChange={(e) => set("headquartersId", e.target.value)}
            options={[{ value: "", label: t("npcs.notSet") }, ...(locations.status === "ready" ? locations.docs.map((l) => ({ value: l.data.id, label: l.data.name })) : [])]}
          />
        </div>
      </SharedFields>
    </DocumentEditor>
  );
}

export function LoreForm({ lore, onClose }: { lore: StoredLore; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => ({ ...sharedDraft(lore.data), category: lore.data.category }));
  const set = (key: string, value: string | boolean) => setDraft((d) => ({ ...d, [key]: value }));
  const changes = diff<Lore>(lore.data, { ...sharedChanges(draft), category: draft.category });
  return (
    <DocumentEditor stored={lore} changes={changes} onClose={onClose} fieldLabel={(k) => k} invalid={!draft.name.trim()}>
      <SharedFields draft={draft} set={set}>
        <Select label={t("lore.category")} value={draft.category} onChange={(e) => set("category", e.target.value)} options={LORE_CATEGORIES.map((c) => ({ value: c, label: t(`lore.categories.${c}`) }))} />
      </SharedFields>
    </DocumentEditor>
  );
}
