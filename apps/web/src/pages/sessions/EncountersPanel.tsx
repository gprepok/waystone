import { Link } from "@tanstack/react-router";
import { Badge, Button, Card } from "@waystone/ui";
import { Swords } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type StoredEncounter, useEncounters } from "../../data/encounters";
import { type Combatant, encounterCombatants, newFight, updateFight } from "../../data/fights";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { DifficultyBadge, monsterLine, useRating } from "../encounters/components";
import { silentD20 } from "./FightPanel";
import type { Member } from "./PlayView";
import { focusIn, usePlayAction } from "./playActions";

type Log = (type: string, data: Record<string, unknown>) => void;

/**
 * The campaign's prepared encounters in play (PLANNING.md Phases 3.7, 3.8): those at the party's
 * place first, each with its difficulty for the party as it is now, ready to start as a fight.
 */
export function EncountersPanel({
  session,
  campaign,
  party,
  here,
  editable,
  onLog,
}: {
  session: StoredSession;
  campaign: StoredCampaign;
  party: Member[];
  here?: string;
  editable: boolean;
  onLog: Log;
}) {
  const { t } = useTranslation();
  const encounters = useEncounters(campaign.data.id);
  const rating = useRating(campaign);
  usePlayAction("fight", () => focusIn("play-encounters-panel", ["[data-start-fight]", "button"]), editable && !session.data.fight);
  usePlayAction(
    "startEncounter",
    (id) => {
      const e = encounters.status === "ready" ? encounters.docs.find((x) => x.data.id === id) : undefined;
      if (e && !session.data.fight) start(e); // defined below, after the early return
    },
    editable,
  );
  if (encounters.status !== "ready") return null;
  const isHere = (e: StoredEncounter) => Boolean(here && e.data.locationId === here);
  const ready = encounters.docs.filter((e) => e.data.status === "ready").sort((a, b) => Number(isHere(b)) - Number(isHere(a)));
  const fighting = Boolean(session.data.fight);

  // The party joins without initiative: the players roll their own.
  const characters = (): Combatant[] => party.map((m) => ({ id: crypto.randomUUID().slice(0, 10), characterId: m.character.data.id, name: m.character.data.name }));
  const start = (e?: StoredEncounter) => {
    const creatures = e ? encounterCombatants(e.data, rating.monsters, rating.npcs, silentD20) : [];
    const name = e?.data.name ?? t("fight.improvised");
    void updateFight(session, () => newFight(name, [...characters(), ...creatures], e?.data.id));
    const r = e && rating.rate(e.data);
    onLog("fight.started", { name, ...(e ? { encounterId: e.data.id } : {}), creatures: creatures.length, ...(r ? { xp: r.xp, difficulty: r.difficulty } : {}) });
  };

  return (
    <section id="play-encounters-panel" aria-labelledby="play-encounters">
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="play-encounters" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
            {t("encounters.ready")}
          </h2>
          {editable && !fighting && (
            <Button size="sm" variant="ghost" onClick={() => start()}>
              {t("fight.improvise")}
            </Button>
          )}
        </div>
        {ready.length === 0 && (
          <p className="text-sm text-faint">
            {t("encounters.readyEmpty")}{" "}
            <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "encounters" }} className="text-arcane-ink underline-offset-4 hover:underline">
              {t("encounters.prepare")}
            </Link>
          </p>
        )}
        {ready.map((e) => {
          const r = rating.rate(e.data);
          return (
            <article key={e.path} aria-label={e.data.name} className="grid gap-1 rounded-lg bg-raised px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/encounters/$encounterId"
                  params={{ encounterId: e.data.id }}
                  aria-label={t("encounters.open", { name: e.data.name })}
                  className="min-w-0 flex-1 truncate font-bold text-ink hover:text-arcane-ink"
                >
                  {e.data.name}
                </Link>
                {isHere(e) && <Badge tone="arcane">{t("encounters.here")}</Badge>}
                <DifficultyBadge difficulty={r.difficulty} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  {monsterLine(e.data, rating.monsters, rating.npcs) || t("encounters.noMonsters")} ·{" "}
                  <span className="font-mono">{t("encounters.xp", { xp: r.xp.toLocaleString() })}</span>
                </p>
                {editable && !fighting && (
                  <Button size="sm" variant="primary" data-start-fight onClick={() => start(e)} aria-label={t("fight.startNamed", { name: e.data.name })}>
                    <Swords />
                    {t("fight.start")}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </Card>
    </section>
  );
}
