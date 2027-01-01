import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card } from "@waystone/ui";
import { MapPin, Pencil, Swords, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { entrySlug } from "../../content/api";
import { deleteErrorText } from "../../data/deleteErrors";
import { type StoredEncounter, bonusXp, groupInfo, isFight, trashEncounter, useEncounters } from "../../data/encounters";
import { useSessions } from "../../data/sessions";
import { useLocations } from "../../data/locations";
import { type StoredCampaign, useCampaigns } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MentionedIn } from "../mentions";
import { RewardText, SecretMark, useItemNames } from "../quests/components";
import { BudgetMeter, DifficultyBadge, EncounterForm, useRating } from "./components";

const route = getRouteApi("/encounters/$encounterId");

export function EncounterPage() {
  const { t } = useTranslation();
  const { encounterId } = route.useParams();
  const encounters = useEncounters();
  const campaigns = useCampaigns();

  if (encounters.status === "loading" || campaigns.status === "loading") return <CardGridSkeleton count={1} />;
  if (encounters.status === "error") return <LoadError error={encounters.error} />;
  if (campaigns.status === "error") return <LoadError error={campaigns.error} />;
  const encounter = encounters.docs.find((e) => e.data.id === encounterId);
  const campaign = encounter && campaigns.docs.find((c) => c.data.id === encounter.data.campaignId);
  if (!encounter || !campaign) return <EmptyState icon={<Swords />} title={t("encounters.title")} body={t("encounters.notFound")} />;
  return <Encounter encounter={encounter} campaign={campaign} />;
}

function Encounter({ encounter, campaign }: { encounter: StoredEncounter; campaign: StoredCampaign }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const search = route.useSearch();
  const canEdit = useCanEdit();
  const rating = useRating(campaign);
  const locations = useLocations(campaign.data.worldId);
  const itemNames = useItemNames();
  const e = encounter.data;
  const editable = canEdit && !encounter.readOnly;
  const editing = editable && search.edit === "1";
  const deleting = editable && search.delete === "1";
  const setSearch = (next: Record<string, string>) => void navigate({ to: "/encounters/$encounterId", params: { encounterId: e.id }, search: next, replace: true });
  const place = locations.status === "ready" ? locations.docs.find((l) => l.data.id === e.locationId) : undefined;
  const r = rating.rate(e);
  const fight = isFight(e);
  const bonus = bonusXp(e);

  const back = (
    <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "encounters" }} className="w-fit text-sm text-muted hover:text-arcane-ink">
      {campaign.data.name}
    </Link>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={e.name} back={back} />
        <Card>
          <EncounterForm encounter={encounter} campaign={campaign} onClose={() => setSearch({})} />
        </Card>
      </section>
    );
  }

  return (
    <article className="grid gap-8">
      <PageHeader
        back={back}
        title={e.name}
        subtitle={e.summary}
        actions={
          editable && (
            <>
              <Button variant="ghost" onClick={() => setSearch({ delete: "1" })}>
                <Trash2 />
                {t("common.delete")}
              </Button>
              <Button onClick={() => setSearch({ edit: "1" })}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        {e.found ? <Badge tone="success">{t("encounters.found")}</Badge> : fight ? <DifficultyBadge difficulty={r.difficulty} /> : <Badge tone="ember">{t("encounters.noFight")}</Badge>}
        {e.status === "done" && !e.outcome && <Badge>{t("encounters.done")}</Badge>}
        <VisibilityBadge visibility={e.visibility} />
        <Tags tags={e.tags} />
        {place && (
          <Link to="/locations/$locationId" params={{ locationId: place.data.id }} className="inline-flex items-center gap-1 text-arcane-ink underline-offset-4 hover:underline">
            <MapPin className="size-3.5" aria-hidden />
            {place.data.name}
          </Link>
        )}
      </div>

      <Outcome encounter={encounter} />

      {!fight && (
        <Section title={t(e.found ? "encounters.foundTitle" : "encounters.noFightTitle")} badge={<Badge>{t("encounters.xp", { xp: bonus.toLocaleString() })}</Badge>}>
          <p className="text-muted">{t(e.found ? "encounters.foundBody" : "encounters.noFightBody")}</p>
        </Section>
      )}

      {fight && (
      <Section
        title={t("encounters.monsters")}
        badge={<Badge>{bonus ? t("encounters.xpPlus", { xp: r.xp.toLocaleString(), bonus: bonus.toLocaleString() }) : t("encounters.xp", { xp: r.xp.toLocaleString() })}</Badge>}
      >
        {(
          <ul className="grid gap-2">
            {(e.monsters ?? []).map((g) => {
              const info = groupInfo(g, rating.monsters, rating.npcs);
              return (
                <li key={g.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-ink">{g.count} ×</span>
                  {g.monster ? (
                    <Link to="/compendium/$kind/$slug" params={{ kind: "monsters", slug: entrySlug(g.monster) }} className="text-arcane-ink underline-offset-4 hover:underline">
                      {info.name}
                    </Link>
                  ) : (
                    <Link to="/bestiary/$npcId" params={{ npcId: g.npcId ?? "" }} className="text-arcane-ink underline-offset-4 hover:underline">
                      {info.name}
                    </Link>
                  )}
                  <span className="text-sm text-muted">
                    {info.cr ? `${t("encounters.cr", { cr: info.cr })} · ` : ""}
                    {info.xp !== undefined ? t("encounters.xpEach", { xp: info.xp.toLocaleString() }) : t("encounters.xpUnknown")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <Card className="grid gap-3">
          <p className="text-sm text-muted">{t("encounters.forParty", { count: rating.partySize, levels: rating.partyLevels.join(", ") })}</p>
          {rating.partySize > 0 && <BudgetMeter rating={r} />}
          {r.unknown > 0 && <p className="text-sm text-warning">{t("encounters.unknownNote", { count: r.unknown })}</p>}
        </Card>
      </Section>
      )}

      <Section title={t("encounters.treasure")}>
        {(e.treasure ?? []).length === 0 ? (
          <p className="text-faint">{t("encounters.noTreasure")}</p>
        ) : (
          <ul className="grid gap-2">
            {(e.treasure ?? []).map((reward) => (
              <li key={reward.id} className="flex flex-wrap items-center gap-3">
                <span className="text-ink">
                  <RewardText reward={reward} names={itemNames} />
                </span>
                {reward.note && <span className="text-sm text-muted">({reward.note})</span>}
                {reward.visibility === "dm" && <SecretMark />}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <MentionedIn id={e.id} />

      {e.dmNotes && (
        <Section title={t("encounters.tactics")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={e.dmNotes} />
          </Card>
        </Section>
      )}

      {deleting && (
        <ConfirmDialog
          title={t("encounters.deleteTitle", { name: e.name })}
          body={t("encounters.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashEncounter(encounter);
            void navigate({ to: "/campaigns/$campaignId", params: { campaignId: campaign.data.id }, search: { tab: "encounters" } });
          }}
          onClose={() => setSearch({})}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}

/** How and when it ended in play ("Resolved in Session 5"), linking to that session's wrap-up. */
function Outcome({ encounter }: { encounter: StoredEncounter }) {
  const { t } = useTranslation();
  const sessions = useSessions(encounter.data.campaignId);
  const outcome = encounter.data.outcome;
  if (!outcome) return null;
  const session = sessions.status === "ready" ? sessions.docs.find((s) => s.data.id === outcome.sessionId) : undefined;
  return (
    <p className="text-muted">
      {session ? (
        <>
          {t(`encounters.ended.${outcome.result}`)}{" "}
          <Link to="/sessions/$sessionId" params={{ sessionId: session.data.id }} search={{ mode: "wrapup" }} className="text-arcane-ink underline-offset-4 hover:underline">
            {session.data.name}
          </Link>
        </>
      ) : (
        t(`encounters.endedNoSession.${outcome.result}`)
      )}
    </p>
  );
}
