import { Link } from "@tanstack/react-router";
import { Badge, Button, Card, cn } from "@waystone/ui";
import { Check, Swords } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredEncounter, bonusXp, endEncounter, isFight, useEncounters } from "../../data/encounters";
import { type Combatant, encounterCombatants, newFight, updateFight } from "../../data/fights";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { DifficultyBadge, monsterLine, useRating } from "../encounters/components";
import { silentD20 } from "./FightPanel";
import { FoundLootDialog } from "./FoundLoot";
import type { Member } from "./PlayView";
import { focusIn, usePlayAction } from "./playActions";

type Log = (type: string, data: Record<string, unknown>) => void;

/**
 * The campaign's prepared encounters in play (PLANNING.md Phases 3.7, 3.8): those at the party's
 * place first, each with its difficulty for the party as it is now, ready to start as a fight, or
 * (with no monsters) to resolve. Found loot (the action bar) is saved as an encounter from here.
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
  const [resolving, setResolving] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  usePlayAction("foundLoot", () => setFinding(true), editable);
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

  const resolve = (e: StoredEncounter, outcome: "resolved" | "passed") => {
    void endEncounter(e, outcome, session.data.id);
    onLog("encounter.resolved", { encounterId: e.data.id, name: e.data.name, outcome, ...(outcome === "resolved" && bonusXp(e.data) ? { xp: bonusXp(e.data) } : {}) });
    setResolving(null);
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
          const fight = isFight(e.data);
          const bonus = bonusXp(e.data);
          const treasure = (e.data.treasure ?? []).filter((x) => x.type !== "xp").length;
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
                {fight ? <DifficultyBadge difficulty={r.difficulty} /> : <Badge tone="ember">{t("encounters.noFight")}</Badge>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  {fight ? monsterLine(e.data, rating.monsters, rating.npcs) : t("encounters.treasureCount", { count: treasure })} ·{" "}
                  <span className="font-mono">{fight && bonus ? t("encounters.xpPlus", { xp: r.xp.toLocaleString(), bonus: bonus.toLocaleString() }) : t("encounters.xp", { xp: (fight ? r.xp : bonus).toLocaleString() })}</span>
                </p>
                {editable && !fighting && fight && (
                  <Button size="sm" variant="primary" data-start-fight onClick={() => start(e)} aria-label={t("fight.startNamed", { name: e.data.name })}>
                    <Swords />
                    {t("fight.start")}
                  </Button>
                )}
                {editable && !fight && resolving !== e.data.id && (
                  <Button size="sm" variant="primary" onClick={() => setResolving(e.data.id)} aria-label={t("encounters.resolveNamed", { name: e.data.name })}>
                    <Check />
                    {t("encounters.resolve")}
                  </Button>
                )}
              </div>
              {resolving === e.data.id && <ResolveForm encounter={e} onResolve={(outcome) => resolve(e, outcome)} onCancel={() => setResolving(null)} />}
            </article>
          );
        })}
      </Card>
      {finding && <FoundLootDialog session={session} campaign={campaign} here={here} onLog={onLog} onClose={() => setFinding(false)} />}
    </section>
  );
}

/** How an encounter with no fight went: resolved (its treasure and XP to wrap-up), or passed by. */
function ResolveForm({ encounter, onResolve, onCancel }: { encounter: StoredEncounter; onResolve: (outcome: "resolved" | "passed") => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [outcome, setOutcome] = useState<"resolved" | "passed">("resolved");
  const bonus = bonusXp(encounter.data);
  return (
    <fieldset className="mt-1 grid gap-2 rounded-md border border-line-strong bg-night p-3">
      <legend className="px-1 text-sm text-muted">{t("encounters.howWent", { name: encounter.data.name })}</legend>
      {(["resolved", "passed"] as const).map((o) => (
        <label key={o} className={cn("flex cursor-pointer items-start gap-2 rounded-md border p-2.5", outcome === o ? "border-arcane bg-arcane/8" : "border-line")}>
          <input type="radio" name={`outcome-${encounter.data.id}`} checked={outcome === o} onChange={() => setOutcome(o)} className="mt-1 accent-arcane" />
          <span className="grid">
            <span className="text-ink">{t(`encounters.outcome.${o}`)}</span>
            <span className="text-xs text-muted">{o === "resolved" ? t("encounters.outcome.resolvedHint", { count: bonus, xp: bonus.toLocaleString() }) : t("encounters.outcome.passedHint")}</span>
          </span>
        </label>
      ))}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button size="sm" variant="primary" onClick={() => onResolve(outcome)}>
          {t("encounters.resolveDone")}
        </Button>
      </div>
    </fieldset>
  );
}
