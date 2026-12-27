import { Button } from "@waystone/ui";
import { Plus, ScrollText } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNpcs } from "../../data/npcs";
import { QUEST_STATUSES, useQuests } from "../../data/quests";
import type { StoredCampaign } from "../../data/worlds";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, Section } from "../common";
import { CreateQuestDialog, QuestCard } from "../quests/components";

/** The campaign's quests, grouped by status (what's in play first). */
export function QuestsSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const quests = useQuests(campaign.data.id);
  const npcs = useNpcs(campaign.data.worldId);
  const [creating, setCreating] = useState(false);
  const npcNames = useMemo(() => new Map(npcs.status === "ready" ? npcs.docs.map((n) => [n.data.id, n.data.name]) : []), [npcs]);

  return (
    <Section
      title={t("quests.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("quests.new")}
          </Button>
        )
      }
    >
      {quests.status === "loading" && <CardGridSkeleton count={2} />}
      {quests.status === "error" && <LoadError error={quests.error} />}
      {quests.status === "ready" && quests.docs.length === 0 && (
        <EmptyState icon={<ScrollText />} title={t("quests.empty.title")} body={t("quests.empty.body")} />
      )}
      {quests.status === "ready" &&
        QUEST_STATUSES.map((status) => {
          const group = quests.docs.filter((q) => q.data.status === status);
          if (group.length === 0) return null;
          return (
            <div key={status} className="grid gap-3">
              <h3 className="text-sm font-bold tracking-[0.08em] text-faint uppercase">
                {t(`quests.statuses.${status}`)} · {group.length}
              </h3>
              <CardGrid>
                {group.map((q) => (
                  <QuestCard key={q.path} quest={q} giverName={q.data.giverId ? npcNames.get(q.data.giverId) : undefined} />
                ))}
              </CardGrid>
            </div>
          );
        })}
      {creating && <CreateQuestDialog campaign={campaign} onClose={() => setCreating(false)} />}
    </Section>
  );
}
