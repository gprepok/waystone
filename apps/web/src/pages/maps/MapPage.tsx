import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, cn } from "@waystone/ui";
import { Brush, Map as MapIcon, Maximize2, Pencil, Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { ancestors, useLocations } from "../../data/locations";
import { mapsOf, surfaceOf, trashMap, useMaps } from "../../data/maps";
import { useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { FullScreen } from "../FullScreen";
import { MapWorkspace } from "./MapWorkspace";
import { MapForm } from "./components";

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
  const full = (route.useSearch() as { full?: string }).full === "1";
  const setFull = (on: boolean) =>
    void navigate({
      to: "/maps/$mapId",
      params: { mapId },
      search: (prev: Record<string, string | undefined>) => {
        const { full: _, ...rest } = prev;
        return on ? { ...rest, full: "1" } : rest;
      },
      replace: true,
    });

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

  if (full && surfaceOf(m)) {
    return (
      <FullScreen title={m.name} {...(place ? { subtitle: place.data.name } : {})} onExit={() => setFull(false)}>
        <MapWorkspace map={map} editable={editable} tall />
      </FullScreen>
    );
  }

  return (
    <article className="grid gap-5">
      <PageHeader
        back={back}
        title={m.name}
        subtitle={m.summary ?? (place ? t("maps.mapOf", { name: place.data.name }) : undefined)}
        actions={
          <>
            {surfaceOf(m) && (
              <Button variant="ghost" onClick={() => setFull(true)}>
                <Maximize2 />
                {t("play.fullScreen.enter")}
              </Button>
            )}
            {surfaceOf(m) && (
              <Link to="/maps/$mapId/print" params={{ mapId: m.id }} className="inline-flex h-10 items-center gap-2 rounded-md px-4 text-ink hover:bg-raised [&_svg]:size-4.5">
                <Printer />
                {t("maps.print.print")}
              </Link>
            )}
            {editable && (
            <>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                <Trash2 />
                {t("common.delete")}
              </Button>
              <Link to="/maps/$mapId/draw" params={{ mapId: m.id }} className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-raised px-4 text-ink hover:border-arcane/60 [&_svg]:size-4.5">
                <Brush />
                {m.drawing ? t("maps.draw.open") : m.picture ? t("maps.draw.over") : t("maps.draw.open")}
              </Link>
              <Button onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
            )}
          </>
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
      {surfaceOf(m) ? <MapWorkspace map={map} editable={editable} /> : <p className="text-faint">{t("maps.noPicture")}</p>}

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
