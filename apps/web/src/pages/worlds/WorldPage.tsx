import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, TabPanel, Tabs } from "@waystone/ui";
import { Map as MapIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { WorldMapsSection } from "../maps/components";
import { deleteErrorText } from "../../data/deleteErrors";
import { trashFolderOf } from "../../data/trash";
import { useLocations } from "../../data/locations";
import { useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CampaignCard, CreateCampaignDialog } from "../campaigns/components";
import {
  BackLink,
  CardGrid,
  CardGridSkeleton,
  ConfirmDialog,
  EmptyState,
  LoadError,
  PageHeader,
  Prose,
  Section,
  Tags,
  VisibilityBadge,
} from "../common";
import { MentionedIn } from "../mentions";
import { WorldForm } from "./components";
import { FactionsSection, LoreSection } from "../factions/pages";
import { LocationsSection } from "./locations";
import { NpcsSection } from "./npcs";

const route = getRouteApi("/worlds/$worldId");

export function WorldPage() {
  const { t } = useTranslation();
  const { worldId } = route.useParams();
  const navigate = useNavigate();
  const { tab: tabParam } = route.useSearch();
  const tab = (["overview", "locations", "maps", "npcs", "factions", "lore"] as const).find((x) => x === tabParam) ?? "overview";
  const setTab = (next: string) => void navigate({ to: "/worlds/$worldId", params: { worldId }, search: next === "overview" ? {} : { tab: next }, replace: true });
  const locations = useLocations(worldId);
  const canEdit = useCanEdit();
  const worlds = useWorlds();
  const campaigns = useCampaigns(worldId);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const back = <BackLink to="/worlds">{t("worlds.back")}</BackLink>;

  if (worlds.status === "loading") return <CardGridSkeleton count={1} />;
  if (worlds.status === "error") return <LoadError error={worlds.error} />;
  const world = worlds.docs.find((w) => w.data.id === worldId);
  if (!world) {
    return (
      <section className="grid gap-6">
        {back}
        <EmptyState icon={<MapIcon />} title={t("worlds.title")} body={t("worlds.notFound")} />
      </section>
    );
  }
  const editable = canEdit && !world.readOnly;
  const w = world.data;

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={w.name} back={back} />
        <Card>
          <WorldForm world={world} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  return (
    <section className="grid gap-8">
      <PageHeader
        back={back}
        title={w.name}
        subtitle={w.summary}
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
      <div className="flex flex-wrap items-center gap-3">
        <VisibilityBadge visibility={w.visibility} />
        <Tags tags={w.tags} />
      </div>

      <Tabs
        label={t("worlds.sections")}
        idPrefix="world"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: t("worlds.tabs.overview") },
          { id: "locations", label: t("worlds.tabs.locations"), ...(locations.status === "ready" ? { count: locations.docs.length } : {}) },
          { id: "maps", label: t("worlds.tabs.maps") },
          { id: "npcs", label: t("worlds.tabs.npcs") },
          { id: "factions", label: t("worlds.tabs.factions") },
          { id: "lore", label: t("worlds.tabs.lore") },
        ]}
      />
      <TabPanel idPrefix="world" tabId={tab}>
      {tab === "locations" && <LocationsSection world={world} editable={editable} />}
      {tab === "maps" && <WorldMapsSection world={world} editable={editable} />}
      {tab === "npcs" && <NpcsSection world={world} editable={editable} />}
      {tab === "factions" && <FactionsSection world={world} editable={editable} />}
      {tab === "lore" && <LoreSection world={world} editable={editable} />}
      {tab === "overview" && (<>
      {w.description ? <Prose text={w.description} /> : <p className="text-faint">{t("worlds.noDescription")}</p>}

      {w.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={w.dmNotes} />
          </Card>
        </Section>
      )}

      <Section
        title={t("worlds.campaigns")}
        actions={
          editable && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus />
              {t("campaigns.new")}
            </Button>
          )
        }
      >
        {campaigns.status === "loading" && <CardGridSkeleton count={2} />}
        {campaigns.status === "error" && <LoadError error={campaigns.error} />}
        {campaigns.status === "ready" &&
          (campaigns.docs.length === 0 ? (
            <p className="text-faint">{t("worlds.noCampaigns")}</p>
          ) : (
            <CardGrid>
              {campaigns.docs.map((c) => (
                <CampaignCard key={c.path} campaign={c} />
              ))}
            </CardGrid>
          ))}
      </Section>
      <MentionedIn id={w.id} />
      </>)}
      </TabPanel>

      {creating && <CreateCampaignDialog worlds={[world]} onClose={() => setCreating(false)} />}
      {deleting && (
        <ConfirmDialog
          title={t("worlds.deleteTitle", { name: w.name })}
          body={t("worlds.deleteBody", { count: campaigns.status === "ready" ? campaigns.docs.length : 0 })}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashFolderOf(world);
            void navigate({ to: "/worlds" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </section>
  );
}
