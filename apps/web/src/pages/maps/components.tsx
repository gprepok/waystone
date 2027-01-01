import { Link, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Checkbox, Dialog, Select, TextArea, TextField, cn } from "@waystone/ui";
import { ArrowDown, ArrowUp, Map as MapIcon, Plus } from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type LocationNode, type StoredLocation, locationTree, placeOptions, useLocations } from "../../data/locations";
import { type StoredWorldMap, type WorldMap, createMap, mapsOf, moveMap, useMaps } from "../../data/maps";
import { diff, parseList } from "../../data/merge";
import { worldFolder } from "../../data/paths";
import type { StoredWorld } from "../../data/worlds";
import { StorageError } from "../../storage";
import { EmptyState, LoadError, Section, SectionEmpty, VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";
import { MentionTextArea } from "../mentions";
import type { MapDrawing } from "@waystone/schema";
import { PictureField, PictureView, usePictureDraft } from "../pictures";
import { DrawingView, drawingDefaults } from "./drawing";

/** Sizes a drawn map can start at, in its own pixels. */
export const DRAWING_SIZES = { landscape: [2000, 1250], square: [1600, 1600], portrait: [1250, 2000], large: [4000, 2500] } as const;

/** The world's places as select options, indented by how deep they sit. */
export function MapCard({ map, isDefault, actions }: { map: StoredWorldMap; isDefault?: boolean; actions?: ReactNode }) {
  const { t } = useTranslation();
  const m = map.data;
  return (
    <Card className="flex flex-wrap items-center gap-3 p-3">
      <Link to="/maps/$mapId" params={{ mapId: m.id }} className="block w-36 shrink-0" aria-hidden tabIndex={-1}>
        {m.picture ? (
          <PictureView picture={m.picture} alt="" sizes="9rem" className="aspect-[16/10] w-36" />
        ) : m.drawing ? (
          <div className="aspect-[16/10] w-36 overflow-hidden rounded-lg border border-line">
            <DrawingView drawing={m.drawing} className="object-cover" />
          </div>
        ) : (
          <div className="aspect-[16/10] w-36 rounded-lg border border-dashed border-line" />
        )}
      </Link>
      <div className="grid min-w-0 flex-1 gap-1">
        <Link to="/maps/$mapId" params={{ mapId: m.id }} className="font-display text-lg text-ink hover:text-arcane-ink">
          {m.name}
        </Link>
        {m.summary && <p className="line-clamp-2 text-sm text-muted">{m.summary}</p>}
        <span className="flex flex-wrap items-center gap-1.5">
          {isDefault && <Badge tone="success">{t("maps.default")}</Badge>}
          <VisibilityBadge visibility={m.visibility} />
          {m.drawing && <span className="text-xs text-faint">{t("maps.drawn")}</span>}
          {m.picture && <span className="text-xs text-faint">{t("maps.size", { width: m.picture.width, height: m.picture.height })}</span>}
        </span>
      </div>
      {actions}
    </Card>
  );
}

/** Upload a picture and make it a map of a place (or of the whole world). */
export function NewMapDialog({ world, locationId, onClose }: { world: StoredWorld; locationId?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const locations = useLocations(world.data.id);
  const maps = useMaps(world.data.id);
  const pictures = usePictureDraft(undefined);
  const [place, setPlace] = useState(locationId ?? "");
  const [name, setName] = useState("");
  const [how, setHow] = useState<"upload" | "draw">("upload");
  const [kind, setKind] = useState<NonNullable<MapDrawing["kind"]>>("outdoor");
  const [size, setSize] = useState<keyof typeof DRAWING_SIZES>("landscape");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const placeName = locations.status === "ready" ? locations.docs.find((l) => l.data.id === place)?.data.name : undefined;

  const close = () => {
    pictures.settle(false);
    onClose();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ((how === "upload" && !pictures.picture) || maps.status !== "ready") return;
    setBusy(true);
    try {
      const [width, height] = DRAWING_SIZES[size];
      const drawing: MapDrawing = { width, height, ...drawingDefaults(kind), shapes: [] };
      const map = await createMap(
        { folder: worldFolder(world.path), id: world.data.id },
        {
          name: name.trim() || placeName || world.data.name,
          ...(place ? { locationId: place } : {}),
          ...(how === "upload" && pictures.picture ? { picture: pictures.picture } : { drawing }),
        },
        maps.docs,
      );
      pictures.settle(how === "upload");
      onClose();
      void navigate(how === "draw" ? { to: "/maps/$mapId/draw", params: { mapId: map.data.id } } : { to: "/maps/$mapId", params: { mapId: map.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()} title={t("maps.newTitle")} description={t("maps.newDescription")}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-4">
        <Select
          label={t("maps.of")}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          options={placeOptions(locations.status === "ready" ? locations.docs : [], t("maps.wholeWorld", { name: world.data.name }))}
        />
        <TextField label={t("fields.name")} placeholder={placeName ?? t("maps.namePlaceholder")} hint={t("maps.nameHint")} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} error={error ?? undefined} />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">{t("maps.how")}</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2">
              <input type="radio" name="how" checked={how === "upload"} onChange={() => setHow("upload")} className="size-4 accent-arcane" />
              {t("maps.upload")}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="how" checked={how === "draw"} onChange={() => setHow("draw")} className="size-4 accent-arcane" />
              {t("maps.drawIt")}
            </label>
          </div>
        </fieldset>
        {how === "upload" ? (
          <PictureField draft={pictures} world={worldFolder(world.path)} label={t("maps.picture")} alt={name || placeName || world.data.name} />
        ) : (
          <div className="grid gap-4">
            <MapKindField value={kind} onChange={setKind} />
            <Select
              label={t("maps.drawingSize")}
              value={size}
              onChange={(e) => setSize(e.target.value as typeof size)}
              options={(Object.keys(DRAWING_SIZES) as (keyof typeof DRAWING_SIZES)[]).map((k) => ({ value: k, label: t(`maps.sizes.${k}`, { width: DRAWING_SIZES[k][0], height: DRAWING_SIZES[k][1] }) }))}
            />
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || pictures.busy || (how === "upload" && !pictures.picture)}>
            <MapIcon />
            {how === "draw" ? t("maps.createAndDraw") : t("maps.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A place's maps in their order (the first is its default), on the place's page. */
export function PlaceMaps({ world, location, editable }: { world: StoredWorld; location: StoredLocation; editable: boolean }) {
  const { t } = useTranslation();
  const maps = useMaps(world.data.id);
  const [creating, setCreating] = useState(false);
  if (maps.status === "error") return <LoadError error={maps.error} />;
  const mine = maps.status === "ready" ? mapsOf(maps.docs, location.data.id) : [];
  return (
    <Section
      title={t("maps.ofThisPlace")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("maps.new")}
          </Button>
        )
      }
    >
      {maps.status === "ready" && mine.length === 0 && <SectionEmpty>{t("maps.noneHere")}</SectionEmpty>}
      <div className="grid gap-2">
        {mine.map((m, i) => (
          <MapCard
            key={m.path}
            map={m}
            isDefault={i === 0}
            actions={
              editable &&
              mine.length > 1 && (
                <span className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label={t("maps.moveUp", { name: m.data.name })} disabled={i === 0} onClick={() => void moveMap(m, mine, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={t("maps.moveDown", { name: m.data.name })} disabled={i === mine.length - 1} onClick={() => void moveMap(m, mine, 1)}>
                    <ArrowDown />
                  </Button>
                </span>
              )
            }
          />
        ))}
      </div>
      {creating && <NewMapDialog world={world} locationId={location.data.id} onClose={() => setCreating(false)} />}
    </Section>
  );
}

/** The world's Maps tab: its maps by the places they show, as the places nest. */
export function WorldMapsSection({ world, editable }: { world: StoredWorld; editable: boolean }) {
  const { t } = useTranslation();
  const maps = useMaps(world.data.id);
  const locations = useLocations(world.data.id);
  const [creating, setCreating] = useState(false);
  if (maps.status === "error") return <LoadError error={maps.error} />;
  const all = maps.status === "ready" ? maps.docs : [];
  const tree = locationTree(locations.status === "ready" ? locations.docs : []);
  // A place shows if it, or a place inside it, has a map.
  const hasMaps = (n: LocationNode): boolean => mapsOf(all, n.location.data.id).length > 0 || n.children.some(hasMaps);
  const whole = mapsOf(all, undefined);

  const renderNode = (n: LocationNode, depth: number) => {
    const own = mapsOf(all, n.location.data.id);
    return (
      <li key={n.location.path} className="grid gap-2">
        <Link to="/locations/$locationId" params={{ locationId: n.location.data.id }} className="w-fit font-display text-xl text-ink hover:text-arcane-ink">
          {n.location.data.name}
        </Link>
        {own.map((m, i) => (
          <MapCard key={m.path} map={m} isDefault={own.length > 1 && i === 0} />
        ))}
        {n.children.some(hasMaps) && (
          <ul className="grid gap-4 border-l-2 border-line pl-4" style={{ marginLeft: depth ? 0 : "0.5rem" }}>
            {n.children.filter(hasMaps).map((c) => renderNode(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Section
      title={t("maps.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("maps.new")}
          </Button>
        )
      }
    >
      <p className="text-muted">{t("maps.intro")}</p>
      {maps.status === "ready" && all.length === 0 && <EmptyState icon={<MapIcon />} title={t("maps.empty.title")} body={t("maps.empty.body")} />}
      {whole.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-display text-xl text-ink">{t("maps.wholeWorld", { name: world.data.name })}</h3>
          {whole.map((m) => (
            <MapCard key={m.path} map={m} />
          ))}
        </div>
      )}
      <ul className="grid gap-6">{tree.filter(hasMaps).map((n) => renderNode(n, 0))}</ul>
      {creating && <NewMapDialog world={world} onClose={() => setCreating(false)} />}
    </Section>
  );
}

export function MapForm({ map, onClose }: { map: StoredWorldMap; onClose: () => void }) {
  const { t } = useTranslation();
  const m = map.data;
  const locations = useLocations(m.worldId);
  const pictures = usePictureDraft(m.picture);
  const saved = useRef(false);
  const [draft, setDraft] = useState(() => ({
    name: m.name,
    summary: m.summary ?? "",
    locationId: m.locationId ?? "",
    tags: (m.tags ?? []).join(", "),
    players: m.visibility === "players",
    dmNotes: m.dmNotes ?? "",
  }));
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const changes = diff<WorldMap>(m, {
    name: draft.name.trim(),
    summary: draft.summary.trim(),
    locationId: draft.locationId || undefined,
    picture: pictures.picture,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
  });
  return (
    <DocumentEditor
      stored={map}
      changes={changes}
      onSaved={() => {
        saved.current = true;
        pictures.settle(true);
      }}
      onClose={() => {
        if (!saved.current) pictures.settle(false);
        onClose();
      }}
      fieldLabel={(f) => (f === "picture" ? t("maps.picture") : f)}
      invalid={!draft.name.trim() || (!pictures.picture && !m.drawing) || pictures.busy}
    >
      <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("maps.of")}
          value={draft.locationId}
          onChange={(e) => set("locationId", e.target.value)}
          options={placeOptions(locations.status === "ready" ? locations.docs : [], t("maps.wholeWorldShort"))}
        />
        <TextArea label={t("fields.summary")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={500} />
      </div>
      <PictureField draft={pictures} world={worldFolder(map.path)} label={t("maps.picture")} alt={draft.name} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("maps.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
      <MentionTextArea label={t("fields.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={4} />
    </DocumentEditor>
  );
}

/** What a drawn map is of: outdoors, inside a building, or a dungeon; it sets the tools and defaults it starts with. */
export function MapKindField({ value, onChange }: { value: NonNullable<MapDrawing["kind"]>; onChange: (kind: NonNullable<MapDrawing["kind"]>) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-ink">{t("maps.kind.label")}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {(["outdoor", "interior", "dungeon"] as const).map((k) => (
          <label key={k} className={cn("grid cursor-pointer gap-1 rounded-lg border p-3", value === k ? "border-arcane bg-arcane/8" : "border-line bg-night hover:border-line-strong")}>
            <span className="flex items-center gap-2 text-ink">
              <input type="radio" name="map-kind" value={k} checked={value === k} onChange={() => onChange(k)} className="size-4 accent-arcane" />
              {t(`maps.kind.${k}`)}
            </span>
            <span className="text-xs text-muted">{t(`maps.kind.${k}Hint`)}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-faint">{t("maps.kind.note")}</p>
    </fieldset>
  );
}
