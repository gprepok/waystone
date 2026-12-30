import { Link, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Checkbox, Dialog, Select, TextArea, TextField } from "@waystone/ui";
import { MapPin } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PictureField, usePictureDraft, worldFolder } from "../pictures";
import { MentionTextArea } from "../mentions";
import {
  LOCATION_TYPES,
  type Location,
  type LocationNode,
  type LocationType,
  type StoredLocation,
  createLocation,
  descendantIds,
  placeOptions,
} from "../../data/locations";
import { diff, parseList } from "../../data/merge";
import type { StoredWorld } from "../../data/worlds";
import { StorageError } from "../../storage";
import { VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

export function LocationTypeBadge({ type }: { type: LocationType }) {
  const { t } = useTranslation();
  return <Badge>{t(`locations.types.${type}`)}</Badge>;
}

/** Places as a nested list: a region, its cities, their taverns. */
/** A place as a card: on the page of the place it's in. */
export function LocationCard({ node }: { node: LocationNode }) {
  const { t } = useTranslation();
  const l = node.location.data;
  return (
    <Link to="/locations/$locationId" params={{ locationId: l.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-2">
        <span className="flex items-center gap-2 font-display text-xl text-ink group-hover:text-arcane-ink">
          <MapPin className="size-4 shrink-0 text-arcane" aria-hidden />
          {l.name}
        </span>
        {l.summary && <p className="line-clamp-2 text-sm text-muted">{l.summary}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm text-faint">
          <LocationTypeBadge type={l.type} />
          <VisibilityBadge visibility={l.visibility} />
          {node.children.length > 0 && <span>{t("locations.placesInside", { count: node.children.length })}</span>}
        </div>
      </Card>
    </Link>
  );
}

export function LocationTree({ nodes, depth = 0 }: { nodes: LocationNode[]; depth?: number }) {
  if (nodes.length === 0) return null;
  return (
    <ul className={depth === 0 ? "grid gap-1" : "mt-1 grid gap-1 border-l border-line pl-4"}>
      {nodes.map(({ location, children }) => (
        <li key={location.path}>
          <Link
            to="/locations/$locationId"
            params={{ locationId: location.data.id }}
            className="group flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-raised/70"
          >
            <MapPin className="size-4 shrink-0 text-arcane" aria-hidden />
            <span className="text-ink group-hover:text-arcane-ink">{location.data.name}</span>
            <LocationTypeBadge type={location.data.type} />
            {location.data.visibility === "players" && <VisibilityBadge visibility="players" />}
            {location.data.summary && <span className="w-full truncate pl-6 text-sm text-faint sm:w-auto sm:pl-0">{location.data.summary}</span>}
          </Link>
          <LocationTree nodes={children} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

/**
 * A new place in `world`. It opens the new place's page, or, given `onCreated`, hands it over
 * instead (a map pin or area linking to it stays where it is).
 */
export function CreateLocationDialog({
  world,
  locations,
  parentId: presetParent,
  name: presetName,
  type: presetType,
  onCreated,
  onClose,
}: {
  world: StoredWorld;
  locations: StoredLocation[];
  parentId?: string | undefined;
  name?: string | undefined;
  type?: LocationType | undefined;
  onCreated?: (location: StoredLocation) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState(presetName ?? "");
  const [type, setType] = useState<LocationType>(presetType ?? (presetParent ? "building" : "city"));
  const [parentId, setParentId] = useState(presetParent ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const location = await createLocation(world, { name: name.trim(), type, ...(parentId ? { parentId } : {}) });
      onClose();
      if (onCreated) onCreated(location);
      else void navigate({ to: "/locations/$locationId", params: { locationId: location.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("locations.createTitle")} description={t("locations.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField label={t("fields.name")} placeholder={t("locations.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} required maxLength={200} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t("locations.type")} value={type} onChange={(e) => setType(e.target.value as LocationType)} options={LOCATION_TYPES.map((lt) => ({ value: lt, label: t(`locations.types.${lt}`) }))} />
          <ParentSelect locations={locations} value={parentId} onChange={setParentId} />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {t("locations.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Choose the place a location is in; `exclude` keeps a location out of its own descendants. */
export function ParentSelect({
  locations,
  value,
  onChange,
  exclude,
}: {
  locations: StoredLocation[];
  value: string;
  onChange: (id: string) => void;
  exclude?: Set<string>;
}) {
  const { t } = useTranslation();
  return (
    <Select
      label={t("locations.parent")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={placeOptions(locations, t("locations.topLevel"), exclude)}
    />
  );
}

function draftOf(l: Location) {
  return {
    name: l.name,
    type: l.type,
    parentId: l.parentId ?? "",
    summary: l.summary ?? "",
    description: l.description ?? "",
    tags: (l.tags ?? []).join(", "),
    players: l.visibility === "players",
    dmNotes: l.dmNotes ?? "",
    readAloud: l.readAloud ?? "",
  };
}

export function LocationForm({ location, locations, onClose }: { location: StoredLocation; locations: StoredLocation[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => draftOf(location.data));
  const pictures = usePictureDraft(location.data.picture);
  const saved = useRef(false);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const changes = diff<Location>(location.data, {
    name: draft.name.trim(),
    type: draft.type,
    picture: pictures.picture,
    parentId: draft.parentId || undefined,
    summary: draft.summary.trim(),
    description: draft.description,
    readAloud: draft.readAloud,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
  });
  const labels: Record<string, string> = { name: t("fields.name"), parentId: t("locations.parent"), description: t("fields.description") };
  return (
    <DocumentEditor
      stored={location}
      changes={changes}
      onSaved={() => {
        saved.current = true;
        pictures.settle(true);
      }}
      onClose={() => {
        if (!saved.current) pictures.settle(false);
        onClose();
      }}
      fieldLabel={(f) => labels[f] ?? f}
      invalid={!draft.name.trim() || pictures.busy}
    >
      <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("locations.type")} value={draft.type} onChange={(e) => set("type", e.target.value as LocationType)} options={LOCATION_TYPES.map((lt) => ({ value: lt, label: t(`locations.types.${lt}`) }))} />
        <ParentSelect locations={locations} value={draft.parentId} onChange={(id) => set("parentId", id)} exclude={descendantIds(location.data.id, locations)} />
      </div>
      <TextArea label={t("fields.summary")} hint={t("fields.summaryHint")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={500} />
      <PictureField draft={pictures} world={worldFolder(location.path)} label={t("pictures.ofPlace")} alt={draft.name} />
      <MentionTextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={draft.description} onChange={(e) => set("description", e.target.value)} rows={8} />
      <TextArea label={t("locations.readAloud")} hint={t("locations.readAloudHint")} value={draft.readAloud} onChange={(e) => set("readAloud", e.target.value)} rows={4} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("fields.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
      <MentionTextArea label={t("fields.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={4} />
    </DocumentEditor>
  );
}
