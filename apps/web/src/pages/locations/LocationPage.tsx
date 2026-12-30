import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card } from "@waystone/ui";
import { ChevronRight, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { useFactions } from "../../data/factions";
import { ancestors, locationTree, trashLocation, useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { PictureView } from "../pictures";
import { PlaceMaps } from "../maps/components";
import { PinnedOn } from "../maps/pins";
import { CardGrid, CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, SectionEmpty, Tags, VisibilityBadge } from "../common";
import { chipLink } from "../styles";
import { NpcCard } from "../npcs/components";
import { FactionCard, PlaceLore } from "../factions/components";
import { MentionedIn } from "../mentions";
import { LinkedQuests } from "../quests/components";
import { CreateLocationDialog, LocationCard, LocationForm, LocationTypeBadge } from "./components";

const route = getRouteApi("/locations/$locationId");

export function LocationPage() {
  const { t } = useTranslation();
  const { locationId } = route.useParams();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const locations = useLocations();
  const worlds = useWorlds();
  const npcs = useNpcs();
  const factions = useFactions();
  const campaigns = useCampaigns();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (locations.status === "loading") return <CardGridSkeleton count={1} />;
  if (locations.status === "error") return <LoadError error={locations.error} />;
  const location = locations.docs.find((l) => l.data.id === locationId);
  if (!location) return <EmptyState icon={<MapPin />} title={t("locations.title")} body={t("locations.notFound")} />;
  const l = location.data;
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === l.worldId) : undefined;
  const inWorld = locations.docs.filter((x) => x.data.worldId === l.worldId);
  const children = locationTree(inWorld).flatMap(function find(n): typeof n.children {
    return n.location.data.id === l.id ? n.children : n.children.flatMap(find);
  });
  const here = npcs.status === "ready" ? npcs.docs.filter((n) => n.data.locationId === l.id) : [];
  const involvedIn = campaigns.status === "ready" ? campaigns.docs.filter((c) => c.data.involves?.locations?.includes(l.id)) : [];
  const editable = canEdit && !location.readOnly;

  const breadcrumb = (
    <nav aria-label={t("locations.breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm text-muted">
      {world && (
        <Link to="/worlds/$worldId" params={{ worldId: world.data.id }} search={{ tab: "locations" }} className="hover:text-arcane-ink">
          {world.data.name}
        </Link>
      )}
      {ancestors(location, inWorld).map((a) => (
        <span key={a.path} className="inline-flex items-center gap-1">
          <ChevronRight className="size-3.5" aria-hidden />
          <Link to="/locations/$locationId" params={{ locationId: a.data.id }} className="hover:text-arcane-ink">
            {a.data.name}
          </Link>
        </span>
      ))}
    </nav>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={l.name} back={breadcrumb} />
        <Card>
          <LocationForm location={location} locations={inWorld} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  return (
    <article className="grid gap-8">
      <PageHeader
        back={breadcrumb}
        title={l.name}
        subtitle={l.summary}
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
        <LocationTypeBadge type={l.type} />
        <VisibilityBadge visibility={l.visibility} />
        <Tags tags={l.tags} />
      </div>
      {l.picture && <PictureView picture={l.picture} alt={l.name} className="w-full max-w-2xl" sizes="(min-width: 768px) 42rem, 100vw" />}
      {l.description && <Prose text={l.description} />}
      <PinnedOn id={l.id} />
      {world && <PlaceMaps world={world} location={location} editable={editable} />}

      {/* Lore about the place: the entries that mention it (they leave "Mentioned in", below). */}
      <PlaceLore world={world} place={l} editable={editable} />

      <Section
        title={t("locations.placesHere")}
        actions={
          editable &&
          world && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus />
              {t("locations.newHere")}
            </Button>
          )
        }
      >
        {children.length ? (
          <CardGrid>
            {children.map((n) => (
              <LocationCard key={n.location.path} node={n} />
            ))}
          </CardGrid>
        ) : (
          <SectionEmpty>{t("locations.noPlacesHere")}</SectionEmpty>
        )}
      </Section>

      <Section title={t("locations.npcsHere")}>
        {here.length ? (
          <CardGrid>
            {here.map((n) => (
              <NpcCard key={n.path} npc={n} />
            ))}
          </CardGrid>
        ) : (
          <SectionEmpty>{t("locations.noNpcsHere")}</SectionEmpty>
        )}
      </Section>

      {factions.status === "ready" && factions.docs.some((f) => f.data.headquartersId === l.id) && (
        <Section title={t("factions.basedHere")}>
          <CardGrid>
            {factions.docs
              .filter((f) => f.data.headquartersId === l.id)
              .map((f) => (
                <FactionCard key={f.path} faction={f} />
              ))}
          </CardGrid>
        </Section>
      )}

      <MentionedIn id={l.id} exclude={["lore"]} />

      <LinkedQuests title={t("quests.questsHere")} filter={(q) => q.data.locationIds?.includes(l.id) ?? false} />

      {involvedIn.length > 0 && (
        <Section title={t("locations.inCampaigns")}>
          <ul className="flex flex-wrap gap-2">
            {involvedIn.map((c) => (
              <li key={c.path}>
                <Link to="/campaigns/$campaignId" params={{ campaignId: c.data.id }} className={chipLink}>
                  {c.data.name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {l.readAloud && (
        <Section title={t("locations.readAloud")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <blockquote className="rounded-lg border border-dashed border-line-strong bg-night/60 px-4 py-3 italic">
            <Prose text={l.readAloud} />
          </blockquote>
        </Section>
      )}
      {l.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={l.dmNotes} />
          </Card>
        </Section>
      )}

      {adding && world && <CreateLocationDialog world={world} locations={inWorld} parentId={l.id} onClose={() => setAdding(false)} />}
      {deleting && (
        <ConfirmDialog
          title={t("locations.deleteTitle", { name: l.name })}
          body={children.length ? t("locations.deleteBodyChildren") : t("locations.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashLocation(location);
            void navigate(world ? { to: "/worlds/$worldId", params: { worldId: world.data.id }, search: { tab: "locations" } } : { to: "/worlds" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}
