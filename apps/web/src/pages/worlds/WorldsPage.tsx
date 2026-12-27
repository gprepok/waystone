import { Button } from "@waystone/ui";
import { Globe, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, PageHeader } from "../common";
import { CreateWorldDialog, WorldCard } from "./components";

export function WorldsPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const worlds = useWorlds();
  const campaigns = useCampaigns();
  const [creating, setCreating] = useState(false);

  const campaignCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (campaigns.status === "ready")
      for (const c of campaigns.docs) counts.set(c.data.worldId, (counts.get(c.data.worldId) ?? 0) + 1);
    return counts;
  }, [campaigns]);

  const newButton = canEdit && (
    <Button variant="primary" onClick={() => setCreating(true)}>
      <Plus />
      {t("worlds.new")}
    </Button>
  );

  return (
    <section className="grid gap-6">
      <PageHeader title={t("worlds.title")} subtitle={t("worlds.intro")} actions={newButton} />
      {worlds.status === "loading" && <CardGridSkeleton />}
      {worlds.status === "error" && <LoadError error={worlds.error} />}
      {worlds.status === "ready" &&
        (worlds.docs.length === 0 ? (
          <EmptyState icon={<Globe />} title={t("worlds.empty.title")} body={t("worlds.empty.body")} />
        ) : (
          <CardGrid>
            {worlds.docs.map((w) => (
              <WorldCard
                key={w.path}
                world={w}
                campaignCount={campaigns.status === "ready" ? (campaignCounts.get(w.data.id) ?? 0) : undefined}
              />
            ))}
          </CardGrid>
        ))}
      {creating && <CreateWorldDialog onClose={() => setCreating(false)} />}
    </section>
  );
}
