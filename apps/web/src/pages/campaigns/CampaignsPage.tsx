import { Link } from "@tanstack/react-router";
import { Button } from "@waystone/ui";
import { Map as MapIcon, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CAMPAIGN_STATUSES, useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, PageHeader, Section } from "../common";
import { CampaignCard, CreateCampaignDialog } from "./components";

export function CampaignsPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const worlds = useWorlds();
  const campaigns = useCampaigns();
  const [creating, setCreating] = useState(false);

  const worldNames = useMemo(
    () => new Map(worlds.status === "ready" ? worlds.docs.map((w) => [w.data.id, w.data.name]) : []),
    [worlds],
  );
  const hasWorlds = worlds.status === "ready" && worlds.docs.length > 0;

  return (
    <section className="grid gap-8">
      <PageHeader
        title={t("campaigns.title")}
        subtitle={t("campaigns.intro")}
        actions={
          canEdit &&
          hasWorlds && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus />
              {t("campaigns.new")}
            </Button>
          )
        }
      />
      {campaigns.status === "loading" && <CardGridSkeleton />}
      {campaigns.status === "error" && <LoadError error={campaigns.error} />}
      {campaigns.status === "ready" && worlds.status === "ready" && campaigns.docs.length === 0 && (
        <EmptyState
          icon={<MapIcon />}
          title={t("campaigns.empty.title")}
          body={hasWorlds ? t("campaigns.empty.body") : t("campaigns.needWorld")}
          action={
            !hasWorlds && (
              <Link to="/worlds" className="text-arcane-ink underline-offset-4 hover:underline">
                {t("worlds.title")}
              </Link>
            )
          }
        />
      )}
      {campaigns.status === "ready" &&
        CAMPAIGN_STATUSES.map((status) => {
          const group = campaigns.docs.filter((c) => c.data.status === status);
          if (group.length === 0) return null;
          return (
            <Section key={status} title={`${t(`campaigns.statuses.${status}`)} · ${group.length}`}>
              <CardGrid>
                {group.map((c) => (
                  <CampaignCard
                    key={c.path}
                    campaign={c}
                    worldName={worldNames.get(c.data.worldId) ?? t("campaigns.unknownWorld")}
                  />
                ))}
              </CardGrid>
            </Section>
          );
        })}
      {creating && worlds.status === "ready" && (
        <CreateCampaignDialog worlds={worlds.docs} onClose={() => setCreating(false)} />
      )}
    </section>
  );
}
