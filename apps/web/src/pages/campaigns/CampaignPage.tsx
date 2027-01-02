import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, TabPanel, Tabs } from "@waystone/ui";
import { Map as MapIcon, Pencil, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { trashFolderOf } from "../../data/trash";
import { useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import {
  BackLink,
  CardGridSkeleton,
  ConfirmDialog,
  EmptyState,
  LoadError,
  PageHeader,
  Prose,
  Section,
  StatusBadge,
  Tags,
  VisibilityBadge,
} from "../common";
import { MentionedIn } from "../mentions";
import { CampaignForm } from "./components";
import { CharactersSection } from "./characters";
import { PartyStashSection } from "./stash";
import { InvolvedSection } from "./involves";
import { QuestsSection } from "./quests";
import { EncountersSection } from "../encounters/components";
import { SessionsSection } from "../sessions/components";
import { PlayersSection } from "./players";

const route = getRouteApi("/campaigns/$campaignId");

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

export function CampaignPage() {
  const { t, i18n } = useTranslation();
  const { campaignId } = route.useParams();
  const { tab: tabParam } = route.useSearch();
  const tab = (["overview", "sessions", "quests", "encounters", "locations", "npcs", "factions", "lore", "party"] as const).find((x) => x === tabParam) ?? "overview";
  const canEdit = useCanEdit();
  const campaigns = useCampaigns();
  const worlds = useWorlds();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const setTab = (next: string) =>
    void navigate({ to: "/campaigns/$campaignId", params: { campaignId }, search: next === "overview" ? {} : { tab: next }, replace: true });
  const back = <BackLink to="/campaigns">{t("campaigns.back")}</BackLink>;

  if (campaigns.status === "loading") return <CardGridSkeleton count={1} />;
  if (campaigns.status === "error") return <LoadError error={campaigns.error} />;
  const campaign = campaigns.docs.find((c) => c.data.id === campaignId);
  if (!campaign) {
    return (
      <section className="grid gap-6">
        {back}
        <EmptyState icon={<MapIcon />} title={t("campaigns.title")} body={t("campaigns.notFound")} />
      </section>
    );
  }
  const c = campaign.data;
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === c.worldId) : undefined;
  const editable = canEdit && !campaign.readOnly;

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={c.name} back={back} />
        <Card>
          <CampaignForm campaign={campaign} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  return (
    <section className="grid gap-8">
      <PageHeader
        back={back}
        title={c.name}
        subtitle={c.summary}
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
        <StatusBadge status={c.status} />
        <VisibilityBadge visibility={c.visibility} />
        <Tags tags={c.tags} />
      </div>

      <Tabs
        label={t("campaigns.sections")}
        idPrefix="campaign"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: t("campaigns.tabs.overview") },
          { id: "sessions", label: t("campaigns.tabs.sessions") },
          { id: "quests", label: t("campaigns.tabs.quests") },
          { id: "encounters", label: t("campaigns.tabs.encounters") },
          { id: "locations", label: t("campaigns.tabs.locations"), count: c.involves?.locations?.length ?? 0 },
          { id: "npcs", label: t("campaigns.tabs.npcs"), count: c.involves?.npcs?.length ?? 0 },
          { id: "factions", label: t("campaigns.tabs.factions"), count: c.involves?.factions?.length ?? 0 },
          { id: "lore", label: t("campaigns.tabs.lore"), count: c.involves?.lore?.length ?? 0 },
          { id: "party", label: t("campaigns.tabs.party") },
        ]}
      />
      <TabPanel idPrefix="campaign" tabId={tab}>
      {tab === "sessions" && <SessionsSection campaign={campaign} editable={editable} />}
      {tab === "quests" && <QuestsSection campaign={campaign} editable={editable} />}
      {tab === "encounters" && <EncountersSection campaign={campaign} editable={editable} />}
      {tab === "locations" && <InvolvedSection campaign={campaign} kind="locations" editable={editable} />}
      {tab === "npcs" && <InvolvedSection campaign={campaign} kind="npcs" editable={editable} />}
      {tab === "factions" && <InvolvedSection campaign={campaign} kind="factions" editable={editable} />}
      {tab === "lore" && <InvolvedSection campaign={campaign} kind="lore" editable={editable} />}
      {tab === "party" && (<>
        <PlayersSection campaign={campaign} editable={editable} />
        <div className="flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-[1_1_16rem] lg:max-w-[20rem]">
            <CharactersSection campaign={campaign} editable={editable} compact />
          </div>
          <div className="min-w-0 flex-[999_1_34rem] pt-0 lg:pt-11">
            <PartyStashSection campaign={campaign} editable={editable} />
          </div>
        </div>
      </>)}
      {tab === "overview" && (<>

      <Card>
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label={t("campaigns.world")}>
            {world ? (
              <Link
                to="/worlds/$worldId"
                params={{ worldId: world.data.id }}
                className="text-arcane-ink underline-offset-4 hover:underline"
              >
                {world.data.name}
              </Link>
            ) : (
              <span className="text-faint">{t("campaigns.unknownWorld")}</span>
            )}
          </Fact>
          <Fact label={t("campaigns.system")}>{t("campaigns.systemValue")}</Fact>
          {c.levelRange && (
            <Fact label={t("campaigns.levelRange")}>
              {c.levelRange.min === c.levelRange.max
                ? c.levelRange.min
                : t("campaigns.levelValue", { min: c.levelRange.min, max: c.levelRange.max })}
            </Fact>
          )}
          {c.tone && <Fact label={t("campaigns.tone")}>{c.tone}</Fact>}
          {c.themes?.length ? <Fact label={t("campaigns.themes")}>{c.themes.join(", ")}</Fact> : null}
          {c.startDate && (
            <Fact label={t("campaigns.startDate")}>
              {new Date(`${c.startDate}T00:00:00`).toLocaleDateString(i18n.language, { dateStyle: "long" })}
            </Fact>
          )}
          {c.inWorldDate && <Fact label={t("campaigns.inWorldDate")}>{c.inWorldDate}</Fact>}
        </dl>
      </Card>

      {c.description && <Prose text={c.description} />}
      <MentionedIn id={c.id} />

      {c.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={c.dmNotes} />
          </Card>
        </Section>
      )}
      </>)}
      </TabPanel>

      {deleting && (
        <ConfirmDialog
          title={t("campaigns.deleteTitle", { name: c.name })}
          body={t("campaigns.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashFolderOf(campaign);
            void navigate(world ? { to: "/worlds/$worldId", params: { worldId: world.data.id } } : { to: "/campaigns" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </section>
  );
}
