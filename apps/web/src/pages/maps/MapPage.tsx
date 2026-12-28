import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, cn } from "@waystone/ui";
import { Map as MapIcon, MapPin, MousePointer2, Pencil, Trash2, Type } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { ancestors, useLocations } from "../../data/locations";
import { type StoredWorldMap, itemId, mapsOf, trashMap, updateMapItems, useMaps } from "../../data/maps";
import { useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MapViewer } from "./MapViewer";
import { MapForm } from "./components";
import { LabelInspector, LabelMark, OnThisMap, PinInspector, PinMarker, type Selected, pinLabel, usePinTargets } from "./pins";

const route = getRouteApi("/maps/$mapId");

/** A map on its own page (PLANNING.md Phase 3b, M2): the viewer, and the place's other maps a click away. */
export function MapPage() {
  const { t } = useTranslation();
  const { mapId } = route.useParams();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const maps = useMaps();
  const worlds = useWorlds();
  const locations = useLocations();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (maps.status === "loading") return <CardGridSkeleton count={1} />;
  if (maps.status === "error") return <LoadError error={maps.error} />;
  const map = maps.docs.find((m) => m.data.id === mapId);
  if (!map) return <EmptyState icon={<MapIcon />} title={t("maps.title")} body={t("maps.notFound")} />;
  const m = map.data;
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === m.worldId) : undefined;
  const places = locations.status === "ready" ? locations.docs : [];
  const place = places.find((l) => l.data.id === m.locationId);
  const siblings = mapsOf(
    maps.docs.filter((x) => x.data.worldId === m.worldId),
    m.locationId,
  );
  const editable = canEdit && !map.readOnly;

  const back = world && (
    <nav aria-label={t("maps.where")} className="flex flex-wrap items-center gap-1 text-sm text-muted">
      <Link to="/worlds/$worldId" params={{ worldId: world.data.id }} search={{ tab: "maps" }} className="hover:text-arcane-ink">
        {world.data.name}
      </Link>
      {place &&
        [...ancestors(place, places), place].map((l) => (
          <span key={l.path} className="flex items-center gap-1">
            <span aria-hidden>›</span>
            <Link to="/locations/$locationId" params={{ locationId: l.data.id }} className="hover:text-arcane-ink">
              {l.data.name}
            </Link>
          </span>
        ))}
    </nav>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={m.name} back={back} />
        <Card>
          <MapForm map={map} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  return (
    <article className="grid gap-5">
      <PageHeader
        back={back}
        title={m.name}
        subtitle={m.summary ?? (place ? t("maps.mapOf", { name: place.data.name }) : undefined)}
        actions={
          editable && (
            <>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                <Trash2 />
                {t("common.delete")}
              </Button>
              <Button onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        {siblings.length > 1 && siblings[0]?.path === map.path && <Badge tone="success">{t("maps.default")}</Badge>}
        <VisibilityBadge visibility={m.visibility} />
        <Tags tags={m.tags} />
      </div>
      {siblings.length > 1 && (
        <nav aria-label={t("maps.otherMaps")} className="flex w-fit flex-wrap gap-1 rounded-lg border border-line bg-night p-1">
          {siblings.map((s) => (
            <Link
              key={s.path}
              to="/maps/$mapId"
              params={{ mapId: s.data.id }}
              aria-current={s.path === map.path ? "page" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm", s.path === map.path ? "bg-raised text-ink shadow-[0_0_0_1px_var(--color-line-strong)]" : "text-muted hover:text-ink")}
            >
              {s.data.name}
            </Link>
          ))}
        </nav>
      )}
      {m.picture ? <MapWithPins map={map} editable={editable} /> : <p className="text-faint">{t("maps.noPicture")}</p>}

      {m.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={m.dmNotes} />
          </Card>
        </Section>
      )}

      {deleting && (
        <ConfirmDialog
          title={t("maps.deleteTitle", { name: m.name })}
          body={t("maps.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashMap(map);
            void navigate(
              place
                ? { to: "/locations/$locationId", params: { locationId: place.data.id } }
                : world
                  ? { to: "/worlds/$worldId", params: { worldId: world.data.id }, search: { tab: "maps" } }
                  : { to: "/worlds" },
            );
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}

type Tool = "select" | "pin" | "label";

/** The map with its pins and labels, and editing them (PLANNING.md Phase 3b, M3). */
function MapWithPins({ map, editable }: { map: StoredWorldMap; editable: boolean }) {
  const { t } = useTranslation();
  const search = route.useSearch() as { pin?: string };
  const m = map.data;
  const picture = m.picture!;
  const targets = usePinTargets(m.worldId);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<Selected>(search.pin ? { kind: "pin", id: search.pin } : null);
  const [focus, setFocus] = useState<{ x: number; y: number; key: string } | undefined>(() => {
    const pin = (m.pins ?? []).find((p) => p.id === search.pin);
    return pin ? { x: pin.x, y: pin.y, key: pin.id } : undefined;
  });
  const pins = m.pins ?? [];
  const labels = m.labels ?? [];
  const unnamed = t("maps.pins.unnamed");

  const select = (s: Selected) => {
    setSelected(s);
    const pin = s?.kind === "pin" ? pins.find((p) => p.id === s.id) : undefined;
    if (pin && !editing) setFocus({ x: pin.x, y: pin.y, key: `${pin.id}-${Date.now()}` });
  };
  const pick = (point: { x: number; y: number }) => {
    if (!editing || tool === "select") return setSelected(null);
    const id = itemId();
    if (tool === "pin") {
      void updateMapItems(map, "pins", (list) => [...list, { id, x: point.x, y: point.y, visibility: "dm" }]);
      setSelected({ kind: "pin", id });
    } else {
      void updateMapItems(map, "labels", (list) => [...list, { id, x: point.x, y: point.y, text: t("maps.labels.new"), visibility: "players" }]);
      setSelected({ kind: "label", id });
    }
    setTool("select");
  };
  const tools: { id: Tool; label: string; icon: ReactNode }[] = [
    { id: "select", label: t("maps.edit.select"), icon: <MousePointer2 /> },
    { id: "pin", label: t("maps.edit.pin"), icon: <MapPin /> },
    { id: "label", label: t("maps.edit.label"), icon: <Type /> },
  ];
  const selectedPin = selected?.kind === "pin" ? pins.find((p) => p.id === selected.id) : undefined;
  const selectedLabel = selected?.kind === "label" ? labels.find((l) => l.id === selected.id) : undefined;

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="grid min-w-0 flex-[999_1_36rem] gap-2">
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {editing ? (
              <>
                <div role="group" aria-label={t("maps.edit.tools")} className="flex gap-1 rounded-lg border border-line bg-night p-1">
                  {tools.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={tool === x.id}
                      onClick={() => setTool(x.id)}
                      className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm [&_svg]:size-4", tool === x.id ? "bg-raised text-ink shadow-[0_0_0_1px_var(--color-line-strong)]" : "text-muted hover:text-ink")}
                    >
                      {x.icon}
                      {x.label}
                    </button>
                  ))}
                </div>
                <span role="status" className="text-sm text-muted">
                  {t(`maps.edit.hints.${tool}`)}
                </span>
                <Button size="sm" variant="primary" className="ml-auto" onClick={() => (setEditing(false), setTool("select"))}>
                  {t("maps.edit.done")}
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setEditing(true)}>
                <MapPin />
                {t("maps.edit.start")}
              </Button>
            )}
          </div>
        )}
        <MapViewer
          key={picture.asset}
          picture={picture}
          label={t("maps.viewer.label", { name: m.name })}
          onPick={pick}
          {...(focus ? { focus } : {})}
          className={editing && tool !== "select" ? "cursor-crosshair" : undefined}
          overlay={(o) => (
            <>
              {labels.map((l) => (
                <LabelMark
                  key={l.id}
                  label={l}
                  overlay={o}
                  pictureWidth={picture.width}
                  editing={editing}
                  selected={selected?.kind === "label" && selected.id === l.id}
                  onSelect={() => setSelected({ kind: "label", id: l.id })}
                  onMove={(to) => void updateMapItems(map, "labels", (list) => list.map((x) => (x.id === l.id ? { ...x, ...to } : x)))}
                />
              ))}
              {pins.map((p) => (
                <PinMarker
                  key={p.id}
                  pin={p}
                  label={pinLabel(p, targets, unnamed)}
                  overlay={o}
                  editing={editing}
                  selected={selected?.kind === "pin" && selected.id === p.id}
                  onSelect={() => select({ kind: "pin", id: p.id })}
                  onMove={(to) => void updateMapItems(map, "pins", (list) => list.map((x) => (x.id === p.id ? { ...x, ...to } : x)))}
                />
              ))}
            </>
          )}
        />
      </div>
      <aside aria-label={t("maps.pins.panel")} className="grid min-w-0 flex-[1_1_18rem] gap-4 rounded-xl border border-line bg-surface p-4 md:max-w-[22rem]">
        {editing && selectedPin ? (
          <PinInspector key={selectedPin.id} map={map} pin={selectedPin} targets={targets} onDone={() => setSelected(null)} />
        ) : editing && selectedLabel ? (
          <LabelInspector key={selectedLabel.id} map={map} label={selectedLabel} onDone={() => setSelected(null)} />
        ) : (
          <OnThisMap map={map} targets={targets} selected={selected} onSelect={select} />
        )}
      </aside>
    </div>
  );
}
