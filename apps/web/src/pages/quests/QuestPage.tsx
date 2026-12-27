import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Checkbox, Select, playMoment } from "@waystone/ui";
import { MapPin, Pencil, ScrollText, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { QUEST_STATUSES, type QuestStatus, setObjectiveDone, trashQuest, useQuests } from "../../data/quests";
import { saveChanges } from "../../data/save";
import { useCampaigns } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MentionedIn } from "../mentions";
import { QuestForm, QuestStatusBadge, RewardText, SecretMark, useItemNames } from "./components";

const route = getRouteApi("/quests/$questId");

export function QuestPage() {
  const { t } = useTranslation();
  const { questId } = route.useParams();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const quests = useQuests();
  const campaigns = useCampaigns();
  const npcs = useNpcs();
  const locations = useLocations();
  const itemNames = useItemNames();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (quests.status === "loading") return <CardGridSkeleton count={1} />;
  if (quests.status === "error") return <LoadError error={quests.error} />;
  const quest = quests.docs.find((q) => q.data.id === questId);
  if (!quest) return <EmptyState icon={<ScrollText />} title={t("quests.title")} body={t("quests.notFound")} />;
  const q = quest.data;
  const campaign = campaigns.status === "ready" ? campaigns.docs.find((c) => c.data.id === q.campaignId) : undefined;
  const giver = npcs.status === "ready" ? npcs.docs.find((n) => n.data.id === q.giverId) : undefined;
  const places = locations.status === "ready" ? locations.docs.filter((l) => q.locationIds?.includes(l.data.id)) : [];
  const editable = canEdit && !quest.readOnly;
  const objectives = q.objectives ?? [];

  const back = campaign && (
    <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "quests" }} className="w-fit text-sm text-muted hover:text-arcane-ink">
      {campaign.data.name}
    </Link>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={q.name} back={back} />
        <Card>{campaign && <QuestForm quest={quest} worldId={campaign.data.worldId} onClose={() => setEditing(false)} />}</Card>
      </section>
    );
  }

  const setStatus = async (status: QuestStatus) => {
    const result = await saveChanges(quest, { status });
    if (result.status === "saved" && status === "completed") playMoment("triumph");
  };

  return (
    <article className="grid gap-8">
      <PageHeader
        back={back}
        title={q.name}
        subtitle={q.summary}
        actions={
          editable && (
            <>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                <Trash2 />
                {t("common.delete")}
              </Button>
              <Button onClick={() => setEditing(true)} disabled={!campaign}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        {editable ? (
          <Select
            className="w-44"
            label={<span className="sr-only">{t("quests.status")}</span>}
            value={q.status}
            onChange={(e) => void setStatus(e.target.value as QuestStatus)}
            options={QUEST_STATUSES.map((s) => ({ value: s, label: t(`quests.statuses.${s}`) }))}
          />
        ) : (
          <QuestStatusBadge status={q.status} />
        )}
        <VisibilityBadge visibility={q.visibility} />
        <Tags tags={q.tags} />
      </div>
      {(giver || places.length > 0) && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
          {giver && (
            <span>
              {t("quests.giver")}:{" "}
              <Link to="/bestiary/$npcId" params={{ npcId: giver.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {giver.data.name}
              </Link>
            </span>
          )}
          {places.map((l) => (
            <Link key={l.path} to="/locations/$locationId" params={{ locationId: l.data.id }} className="inline-flex items-center gap-1 text-arcane-ink underline-offset-4 hover:underline">
              <MapPin className="size-3.5" aria-hidden />
              {l.data.name}
            </Link>
          ))}
        </p>
      )}
      {q.description && <Prose text={q.description} />}

      <Section title={t("quests.objectives")} badge={objectives.length > 0 && <Badge>{t("quests.progress", { done: objectives.filter((o) => o.done).length, total: objectives.length })}</Badge>}>
        {objectives.length === 0 ? (
          <p className="text-faint">{t("quests.noObjectives")}</p>
        ) : (
          <ul className="grid gap-2">
            {objectives.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3">
                <Checkbox
                  label={<span className={o.done ? "text-muted line-through" : undefined}>{o.text}</span>}
                  checked={o.done}
                  disabled={!editable}
                  onChange={(e) => void setObjectiveDone(quest, o.id, e.target.checked)}
                />
                {o.visibility === "dm" && <SecretMark />}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("quests.rewards")}>
        {(q.rewards ?? []).length === 0 ? (
          <p className="text-faint">{t("quests.noRewards")}</p>
        ) : (
          <ul className="grid gap-2">
            {(q.rewards ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3">
                <span className="text-ink">
                  <RewardText reward={r} names={itemNames} />
                </span>
                {r.note && <span className="text-sm text-muted">({r.note})</span>}
                {r.visibility === "dm" && <SecretMark />}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <MentionedIn id={q.id} />

      {q.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={q.dmNotes} />
          </Card>
        </Section>
      )}

      {deleting && (
        <ConfirmDialog
          title={t("quests.deleteTitle", { name: q.name })}
          body={t("quests.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashQuest(quest);
            void navigate(campaign ? { to: "/campaigns/$campaignId", params: { campaignId: campaign.data.id }, search: { tab: "quests" } } : { to: "/campaigns" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}
