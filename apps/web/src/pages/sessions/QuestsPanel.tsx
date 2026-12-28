import { Link } from "@tanstack/react-router";
import { Badge, Button, Card, Checkbox, playMoment } from "@waystone/ui";
import { Check, Play, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type QuestStatus, type StoredQuest, setObjectiveDone, useQuests } from "../../data/quests";
import { saveChanges } from "../../data/save";
import type { StoredCampaign } from "../../data/worlds";
import { QuestStatusBadge, SecretMark } from "../quests/components";

/**
 * Quests in play (PLANNING.md Phase 3.5): activate what the party takes on, tick objectives as
 * they're done, complete or fail a quest. Every change is saved to the quest and logged.
 */

type Log = (type: string, data: Record<string, unknown>) => void;

export function QuestsPanel({ campaign, here, editable, onLog }: { campaign: StoredCampaign; here?: string; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const quests = useQuests(campaign.data.id);
  const docs = quests.status === "ready" ? quests.docs : [];
  const isHere = (q: StoredQuest) => Boolean(here && q.data.locationIds?.includes(here));
  // What's being played first, and of those what takes place here.
  const byPlace = (a: StoredQuest, b: StoredQuest) => Number(isHere(b)) - Number(isHere(a));
  const active = docs.filter((q) => q.data.status === "active").sort(byPlace);
  const rumoured = docs.filter((q) => q.data.status === "rumoured").sort(byPlace);

  const setStatus = (q: StoredQuest, to: QuestStatus) => {
    void saveChanges(q, { status: to }).then((r) => {
      if (r.status === "saved" && to === "completed") playMoment("triumph");
    });
    onLog("quest.status", { questId: q.data.id, name: q.data.name, from: q.data.status, to });
  };

  if (quests.status !== "ready") return null;
  if (!active.length && !rumoured.length) {
    return (
      <Card className="grid gap-2">
        <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("play.quests.title")}</h2>
        <p className="text-sm text-faint">{t("play.quests.none")}</p>
      </Card>
    );
  }

  return (
    <section aria-labelledby="play-quests">
      <Card className="grid gap-3">
        <h2 id="play-quests" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("play.quests.title")}
        </h2>
        {active.map((q) => (
          <article key={q.path} aria-label={q.data.name} className="grid gap-2 rounded-lg bg-raised px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/quests/$questId" params={{ questId: q.data.id }} className="min-w-0 flex-1 truncate font-bold text-ink hover:text-arcane-ink">
                {q.data.name}
              </Link>
              {isHere(q) && <Badge tone="arcane">{t("play.quests.here")}</Badge>}
              <QuestStatusBadge status={q.data.status} />
            </div>
            {(q.data.objectives ?? []).map((o) => (
              <Checkbox
                key={o.id}
                label={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className={o.done ? "text-muted line-through" : undefined}>{o.text}</span>
                    {o.visibility === "dm" && <SecretMark />}
                  </span>
                }
                checked={o.done}
                disabled={!editable}
                onChange={(e) => {
                  const done = e.target.checked;
                  void setObjectiveDone(q, o.id, done);
                  onLog("quest.objective", { questId: q.data.id, name: q.data.name, objectiveId: o.id, text: o.text, done });
                }}
              />
            ))}
            {editable && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setStatus(q, "completed")}>
                  <Check />
                  {t("play.quests.complete")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setStatus(q, "failed")}>
                  <X />
                  {t("play.quests.fail")}
                </Button>
              </div>
            )}
          </article>
        ))}
        {rumoured.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-xs text-faint">{t("play.quests.rumoured")}</h3>
            {rumoured.map((q) => (
              <div key={q.path} className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2">
                <Link to="/quests/$questId" params={{ questId: q.data.id }} className="min-w-0 flex-1 truncate text-ink hover:text-arcane-ink">
                  {q.data.name}
                  {q.data.summary && <span className="block truncate text-sm text-muted">{q.data.summary}</span>}
                </Link>
                {isHere(q) && <Badge tone="arcane">{t("play.quests.here")}</Badge>}
                {editable && (
                  <Button size="sm" onClick={() => setStatus(q, "active")} aria-label={t("play.quests.activateNamed", { name: q.data.name })}>
                    <Play />
                    {t("play.quests.activate")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
