import { Link, useNavigate } from "@tanstack/react-router";
import type { SessionAward } from "@waystone/schema";
import { xpProgress } from "@waystone/system-dnd5e-2024";
import { Badge, Button, Card, Checkbox, Select, TextArea, TextField, cn } from "@waystone/ui";
import { CalendarPlus, Check, MapPin, Pencil, Plus, Sparkles, TrendingUp } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredCharacter, useCharacters } from "../../data/characters";
import { useEncounters } from "../../data/encounters";
import { addXp, advancesByXp, characterLevel, undoSessionXp, xpOf } from "../../data/experience";
import { logEvent } from "../../data/events";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { itemId, useQuests } from "../../data/quests";
import { saveChanges } from "../../data/save";
import { type Session, type StoredSession, createSession, updateList } from "../../data/sessions";
import { type Loot, type XpSource, addLoot, awardOf, draftRecap, sessionLoot, sessionXp, splitCoins, useSessionEvents } from "../../data/wrapup";
import type { StoredCampaign } from "../../data/worlds";
import { campaignStream } from "../../dice/DiceTray";
import type { LoggedEvent } from "../../storage";
import { Prose } from "../common";
import { MentionTextArea } from "../mentions";
import { RewardText, useItemNames } from "../quests/components";
import { itemsText, putIn, updateStash } from "../../data/stash";
import { StashSummary } from "../campaigns/stash";
import { CheckList } from "./PrepareView";
import { XpBar, XpNext } from "../characters/experience";

/**
 * Wrap-up mode (PLANNING.md Phase 3.10): after the session, from its log. The XP earned and the
 * milestone level-ups, the loot handed out to characters' equipment, a recap drafted from the log,
 * what changed in the world, the loose threads for next time, and the next session.
 */

function Panel({ title, children, id, actions }: { title: string; children: ReactNode; id: string; actions?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={id} className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
            {title}
          </h2>
          {actions}
        </div>
        {children}
      </Card>
    </section>
  );
}

export function WrapUpView({
  session,
  campaign,
  sessions,
  editable,
}: {
  session: StoredSession;
  campaign: StoredCampaign;
  /** The campaign's sessions, for the next one. */
  sessions: StoredSession[];
  editable: boolean;
}) {
  const stream = campaignStream(campaign);
  const events = useSessionEvents(session.data, stream);
  const characters = useCharacters(campaign.data.id);
  const attendance = session.data.attendance ?? [];
  // Who played: those whose player came (everyone, when attendance wasn't taken).
  const party = characters.status === "ready" ? characters.docs.filter((c) => !attendance.length || !c.data.playerId || attendance.includes(c.data.playerId)) : [];
  const all = characters.status === "ready" ? characters.docs : [];
  const log = (type: string, data: Record<string, unknown>) => void logEvent(stream, type, { sessionId: session.data.id, ...data }).catch(() => {});

  return (
    <div className="flex flex-wrap items-start gap-4">
      <aside className="flex min-w-0 flex-[1_1_18rem] flex-col gap-4 md:max-w-[22rem]">
        <Experience campaign={campaign} session={session} events={events ?? []} party={party} characters={all} editable={editable} onLog={log} />
        <LootPanel campaign={campaign} session={session} events={events ?? []} party={party} characters={all} editable={editable} onLog={log} />
        <StashSummary campaign={campaign} />
      </aside>
      <div className="flex min-w-0 flex-[999_1_32rem] flex-col gap-4">
        <Recap key={session.path} session={session} campaign={campaign} events={events} editable={editable} />
        <Changes events={events ?? []} />
      </div>
      <aside className="flex min-w-0 flex-[1_1_17rem] flex-col gap-4 md:max-w-[21rem]">
        <Threads session={session} events={events ?? []} editable={editable} />
        <NextSession session={session} campaign={campaign} sessions={sessions} editable={editable} />
      </aside>
    </div>
  );
}

/**
 * The XP the session's fights and quests were worth. By milestone, for the record, with each
 * character's Level up; by XP, shared out between those who played and given to them once.
 */
function Experience({
  campaign,
  session,
  events,
  party,
  characters,
  editable,
  onLog,
}: {
  campaign: StoredCampaign;
  session: StoredSession;
  events: LoggedEvent[];
  party: StoredCharacter[];
  characters: StoredCharacter[];
  editable: boolean;
  onLog: (type: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const quests = useQuests(campaign.data.id);
  const encounters = useEncounters(campaign.data.id);
  const xp = sessionXp(events, quests.status === "ready" ? quests.docs.map((q) => q.data) : [], encounters.status === "ready" ? encounters.docs.map((e) => e.data) : []);
  const total = xp.reduce((n, x) => n + x.xp, 0);
  const byXp = advancesByXp(campaign.data);
  return (
    <Panel id="wrapup-xp" title={t("wrapup.experience")}>
      {xp.length === 0 && <p className="text-sm text-faint">{t("wrapup.noXp")}</p>}
      <ul className="grid gap-1.5">
        {xp.map((x, i) => (
          <li key={i} className="flex justify-between gap-2 rounded-md bg-raised px-2.5 py-1.5 text-sm">
            <span>{t(`wrapup.xpFrom.${x.kind}`, { name: x.name })}</span>
            <b className="font-mono">{x.xp.toLocaleString()}</b>
          </li>
        ))}
      </ul>
      {byXp ? (
        session.data.xpAwarded ? (
          <XpAwarded session={session} characters={characters} editable={editable} onLog={onLog} />
        ) : (
          editable && <AwardXp session={session} xp={xp} total={total} party={party} characters={characters} onLog={onLog} />
        )
      ) : (
        <>
          {total > 0 && party.length > 0 && (
            <p className="flex justify-between text-sm text-muted">
              <span>{t("wrapup.xpShared", { xp: total.toLocaleString(), count: party.length })}</span>
              <b className="font-mono text-success">{t("wrapup.xpEach", { xp: Math.floor(total / party.length).toLocaleString() })}</b>
            </p>
          )}
          <p className="text-xs text-faint">{t("wrapup.milestoneHint")}</p>
          {editable && (
            <ul className="grid gap-1.5">
              {party.map((c) => (
                <li key={c.path} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-ink">
                    {c.data.name} <span className="text-muted">{t("wrapup.level", { level: characterLevel(c.data) })}</span>
                  </span>
                  <LevelUpLink character={c} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}

function LevelUpLink({ character, ready = false }: { character: StoredCharacter; ready?: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/characters/$characterId/level-up"
      params={{ characterId: character.data.id }}
      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 hover:border-arcane/50 ${ready ? "border-success/50 text-success" : "border-line text-arcane-ink"}`}
      aria-label={t("wrapup.levelUpNamed", { name: character.data.name })}
    >
      <TrendingUp className="size-3.5" aria-hidden />
      {ready ? t("wrapup.levelUpNamed", { name: character.data.name }) : t("wrapup.levelUp")}
    </Link>
  );
}

/** Share the session's XP between the characters ticked (those who played, at first), and give it. */
function AwardXp({
  session,
  xp,
  total,
  party,
  characters,
  onLog,
}: {
  session: StoredSession;
  xp: XpSource[];
  total: number;
  party: StoredCharacter[];
  characters: StoredCharacter[];
  onLog: (type: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = picked ?? party.map((c) => c.data.id);
  const each = chosen.length ? Math.floor(total / chosen.length) : 0;
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  const award = async () => {
    setBusy(true);
    const to = characters.filter((c) => chosen.includes(c.data.id));
    const fights = xp.filter((x) => x.kind === "fight").length;
    const quests = xp.filter((x) => x.kind === "quest").length;
    const entry = { amount: each, reason: session.data.name, sessionId: session.data.id, ...(fights ? { fights } : {}), ...(quests ? { quests } : {}) };
    await Promise.all(to.map((c) => addXp(c, entry)));
    const ids = to.map((c) => c.data.id);
    await saveChanges(session, { xpAwarded: { at: new Date().toISOString(), each, to: ids } });
    onLog("xp.awarded", { each, to: ids });
    setBusy(false);
  };

  if (total === 0) return null;
  return (
    <>
      <p className="flex justify-between text-sm text-muted">
        <span>{t("wrapup.xpShared", { xp: total.toLocaleString(), count: chosen.length })}</span>
        <b className="font-mono text-success">{t("wrapup.xpEach", { xp: each.toLocaleString() })}</b>
      </p>
      <ul className="grid gap-2">
        {characters.map((c) => {
          const on = chosen.includes(c.data.id);
          const level = characterLevel(c.data);
          const now = xpOf(c.data);
          return (
            <li key={c.path} className={`grid gap-1.5 rounded-md border px-2.5 py-2 text-sm ${on ? "border-line" : "border-dashed border-line text-faint"}`}>
              <span className="flex items-center gap-2">
                <Checkbox
                  className="min-w-0 flex-1"
                  checked={on}
                  onChange={() => toggle(c.data.id)}
                  label={
                    <>
                      {c.data.name} <span className="text-muted">{party.includes(c) ? t("wrapup.level", { level }) : t("wrapup.levelAway", { level })}</span>
                    </>
                  }
                />
                {on ? (
                  <span className="font-mono text-xs text-muted">
                    {now.toLocaleString()} → <b className="text-ink">{(now + each).toLocaleString()}</b>
                  </span>
                ) : (
                  <span className="text-xs">{t("wrapup.noShare")}</span>
                )}
              </span>
              {on && (
                <span className="flex items-center gap-2 pl-8">
                  <XpBar xp={now} level={level} adding={each} />
                  <XpNext xp={now + each} level={level} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-faint">{t("wrapup.awardHint")}</p>
        <Button size="sm" variant="primary" disabled={busy || !chosen.length} onClick={() => void award()}>
          {t("wrapup.award", { xp: each.toLocaleString() })}
        </Button>
      </div>
    </>
  );
}

/** The session's XP, given: to whom, Level up for those who now can, and Undo. */
function XpAwarded({
  session,
  characters,
  editable,
  onLog,
}: {
  session: StoredSession;
  characters: StoredCharacter[];
  editable: boolean;
  onLog: (type: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const award = session.data.xpAwarded!;
  const to = characters.filter((c) => award.to.includes(c.data.id));
  const ready = to.filter((c) => xpProgress(xpOf(c.data), characterLevel(c.data)).ready);
  const undo = async () => {
    setBusy(true);
    await Promise.all(to.map((c) => undoSessionXp(c, session.data.id)));
    await saveChanges(session, { xpAwarded: undefined });
    onLog("xp.undone", { each: award.each, to: award.to });
    setBusy(false);
  };
  return (
    <div className="grid gap-2 rounded-md border border-line px-3 py-2.5 text-sm">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-success">
          <Check className="size-3.5" aria-hidden />
          {t("wrapup.awarded", { xp: award.each.toLocaleString(), names: to.map((c) => c.data.name).join(", ") })}
        </span>
        {editable && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void undo()}>
            {t("wrapup.undoAward")}
          </Button>
        )}
      </span>
      {editable && ready.length > 0 && (
        <span className="flex flex-wrap gap-2">
          {ready.map((c) => (
            <LevelUpLink key={c.path} character={c} ready />
          ))}
        </span>
      )}
    </div>
  );
}

/** A won encounter's treasure and a completed quest's rewards, each handed to a character once. */
function LootPanel({
  campaign,
  session,
  events,
  party,
  characters,
  editable,
  onLog,
}: {
  campaign: StoredCampaign;
  session: StoredSession;
  events: LoggedEvent[];
  party: StoredCharacter[];
  characters: StoredCharacter[];
  editable: boolean;
  onLog: (type: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const encounters = useEncounters(campaign.data.id);
  const quests = useQuests(campaign.data.id);
  const names = useItemNames();
  const loot = sessionLoot(events, encounters.status === "ready" ? encounters.docs.map((e) => e.data) : [], quests.status === "ready" ? quests.docs.map((q) => q.data) : []);
  const awarded = session.data.awarded;
  const nameOf = (id: string) => characters.find((c) => c.data.id === id)?.data.name ?? "?";

  return (
    <Panel id="wrapup-loot" title={t("wrapup.loot")}>
      {loot.length === 0 && <p className="text-sm text-faint">{t("wrapup.noLoot")}</p>}
      <ul className="grid gap-2">
        {loot.map((l) => {
          const done = awardOf(awarded, l);
          return (
            <li key={`${l.source.id}-${l.reward.id}`} className="grid gap-1.5 rounded-md bg-raised px-2.5 py-2 text-sm">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-ink">
                  <RewardText reward={l.reward} names={names} />
                </span>
                <span className="text-xs text-faint">{t(`wrapup.lootFrom.${l.source.how}`, { name: l.source.name })}</span>
              </span>
              {done ? (
                <span className="flex items-center gap-1 text-muted">
                  <Check className="size-3.5 text-success" aria-hidden />
                  {done.stash ? t("wrapup.intoStash") : done.left ? t("wrapup.left") : t("wrapup.givenTo", { names: (done.to ?? []).map(nameOf).join(", ") })}
                </span>
              ) : (
                editable && <GiveLoot loot={l} campaign={campaign} session={session} party={party} characters={characters} onLog={onLog} />
              )}
            </li>
          );
        })}
      </ul>
      {loot.length > 0 && <p className="text-xs text-faint">{t("wrapup.lootHint")}</p>}
    </Panel>
  );
}

/** Save a change to a character's build, re-applied to the latest version if it changed meanwhile. */
async function updateBuild(character: StoredCharacter, update: (build: StoredCharacter["data"]["build"]) => StoredCharacter["data"]["build"]) {
  const result = await saveChanges(character, { build: update(character.data.build) });
  if (result.status === "conflict") {
    const latest = result.latest as StoredCharacter;
    await saveChanges(latest, { build: update(latest.data.build) });
  }
}

function GiveLoot({
  loot,
  campaign,
  session,
  party,
  characters,
  onLog,
}: {
  loot: Loot;
  campaign: StoredCampaign;
  session: StoredSession;
  party: StoredCharacter[];
  characters: StoredCharacter[];
  onLog: (type: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const coins = loot.reward.type === "coins";
  const placeable = loot.reward.type === "item" || coins;
  const [to, setTo] = useState(coins && party.length > 1 ? "split" : (party[0]?.data.id ?? ""));
  const [busy, setBusy] = useState(false);
  // "Split between…": those ticked, at first those who played.
  const [some, setSome] = useState<string[]>(() => party.map((c) => c.data.id));
  const names = useItemNames();

  const give = async () => {
    setBusy(true);
    let award: SessionAward = { source: loot.source.id, reward: loot.reward.id };
    const r = loot.reward;
    if (to === "left") award = { ...award, left: true };
    else if (to === "stash") {
      // Into the party stash: an item, coins, or something written down.
      const items = r.type === "item" ? [{ item: r.item, quantity: r.quantity }] : r.type === "other" ? [{ name: r.text.trim().slice(0, 200), quantity: 1 }] : [];
      const coins = r.type === "coins" ? { [r.unit]: r.amount } : undefined;
      await updateStash(campaign, (st) => putIn(st, items, coins), {
        kind: "in",
        ...(items.length ? { what: itemsText(items, names) } : {}),
        ...(coins ? { coins } : {}),
        note: loot.source.name,
        sessionId: session.data.id,
      });
      award = { ...award, stash: true };
    } else if ((to === "split" || to === "some") && r.type === "coins") {
      const who = to === "split" ? party : characters.filter((c) => some.includes(c.data.id));
      const shares = splitCoins(r.amount, who.length);
      await Promise.all(who.map((c, i) => updateBuild(c, (b) => addLoot(b, r, shares[i]))));
      award = { ...award, to: who.map((c) => c.data.id) };
    } else {
      const character = characters.find((c) => c.data.id === to);
      if (character && placeable) await updateBuild(character, (b) => addLoot(b, loot.reward));
      award = { ...award, ...(character ? { to: [character.data.id] } : {}) };
    }
    await updateList(session, "awarded", (list) => [...list.filter((a) => !(a.source === award.source && a.reward === award.reward)), award]);
    onLog("loot.given", { source: loot.source.id, reward: loot.reward.id, ...(award.to ? { to: award.to } : {}), ...(award.left ? { left: true } : {}), ...(award.stash ? { stash: true } : {}) });
    setBusy(false);
  };

  const options = [
    ...(coins && party.length > 1 ? [{ value: "split", label: t("wrapup.split", { count: party.length }) }] : []),
    ...(coins && characters.length > 1 ? [{ value: "some", label: t("wrapup.splitSome") }] : []),
    { value: "stash", label: t("wrapup.toStash") },
    ...party.map((c) => ({ value: c.data.id, label: c.data.name })),
    ...characters.filter((c) => !party.includes(c)).map((c) => ({ value: c.data.id, label: t("wrapup.away", { name: c.data.name }) })),
    { value: "left", label: placeable ? t("wrapup.leave") : t("wrapup.handled") },
  ];
  return (
    <span className="flex flex-wrap items-end gap-2">
      <Select className="min-w-36 flex-1" label={t("wrapup.giveTo")} value={to} onChange={(e) => setTo(e.target.value)} options={options} />
      <Button size="sm" disabled={busy || !to || (to === "some" && !some.length)} onClick={() => void give()}>
        {to === "left" ? t("wrapup.done") : t("wrapup.give")}
      </Button>
      {to === "some" && loot.reward.type === "coins" && (
        <span role="group" aria-label={t("wrapup.splitSome")} className="flex w-full flex-wrap gap-1.5">
          {characters.map((c) => {
            const on = some.includes(c.data.id);
            const share = on ? splitCoins((loot.reward as { amount: number }).amount, some.length)[some.indexOf(c.data.id)] : undefined;
            return (
              <button
                key={c.path}
                type="button"
                aria-pressed={on}
                onClick={() => setSome((x) => (on ? x.filter((id) => id !== c.data.id) : [...x, c.data.id]))}
                className={cn("cursor-pointer rounded-full px-2.5 py-0.5 text-xs", on ? "bg-arcane/16 text-arcane-ink" : "border border-line-strong text-muted hover:text-ink")}
              >
                {party.includes(c) ? c.data.name : t("wrapup.away", { name: c.data.name })}
                {share !== undefined && ` · ${share}`}
              </button>
            );
          })}
        </span>
      )}
    </span>
  );
}

/** The recap for the players: drafted from the log, then edited like any text. */
function Recap({ session, campaign, events, editable }: { session: StoredSession; campaign: StoredCampaign; events: LoggedEvent[] | null; editable: boolean }) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const npcs = useNpcs(campaign.data.worldId);
  const quests = useQuests(campaign.data.id);
  const characters = useCharacters(campaign.data.id);
  const [text, setText] = useState(session.data.recap ?? "");
  // The recap reads as it will for the players; the editor opens to write or draft it.
  const [editing, setEditing] = useState(!session.data.recap);
  const dirty = text !== (session.data.recap ?? "");
  const finder = <T extends { data: { id: string; name: string } }>(state: { status: string; docs?: T[] }) => {
    const map = new Map((state.status === "ready" ? (state.docs ?? []) : []).map((d) => [d.data.id, d.data.name]));
    return (id: string) => map.get(id);
  };
  const draft = useMemo(
    () => () =>
      draftRecap(
        events ?? [],
        {
          place: finder(locations),
          npc: finder(npcs),
          quest: finder(quests),
          character: finder(characters),
          attitude: (a) => t(`npcs.attitudes.${a as "friendly"}`).toLowerCase(),
        },
        (key, values) => t(`wrapup.recapLines.${key}` as "wrapup.recapLines.met", values),
      ),
    [events, locations, npcs, quests, characters, t],
  );

  return (
    <section aria-labelledby="wrapup-recap">
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="wrapup-recap" className="font-display text-2xl text-ink">
            {t("sessions.recap")}
          </h2>
          {editable && (
            <span className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                disabled={!events?.length}
                onClick={() => {
                  setText(draft());
                  setEditing(true);
                }}
              >
                <Sparkles />
                {text.trim() ? t("wrapup.draftAgain") : t("wrapup.draft")}
              </Button>
              <Checkbox
                label={t("wrapup.playersSee")}
                checked={session.data.visibility === "players"}
                onChange={(e) => void saveChanges(session, { visibility: e.target.checked ? "players" : "dm" })}
              />
            </span>
          )}
        </div>
        {editable && editing ? (
          <>
            <MentionTextArea label={t("sessions.recap")} hint={t("wrapup.recapHint")} value={text} onChange={(e) => setText(e.target.value)} rows={8} />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {session.data.recap && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setText(session.data.recap ?? "");
                    setEditing(false);
                  }}
                >
                  {t("common.cancel")}
                </Button>
              )}
              <Button
                variant="primary"
                disabled={!dirty || !text.trim()}
                onClick={() => void saveChanges(session, { recap: text }).then((r) => r.status === "saved" && setEditing(false))}
              >
                {t("wrapup.saveRecap")}
              </Button>
            </div>
          </>
        ) : session.data.recap ? (
          <>
            <Prose text={session.data.recap} />
            {editable && (
              <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => (setText(session.data.recap ?? ""), setEditing(true))}>
                <Pencil />
                {t("common.edit")}
              </Button>
            )}
          </>
        ) : (
          <p className="text-faint">{t("sessions.noRecap")}</p>
        )}
      </Card>
    </section>
  );
}

/** What play changed in the world, from the log: saved as it happened, listed here for the record. */
function Changes({ events }: { events: LoggedEvent[] }) {
  const { t } = useTranslation();
  const rows: { key: string; text: ReactNode; kind: string }[] = [];
  for (const e of events) {
    const d = e.data;
    const name = String(d.name ?? "");
    const link = (to: "/quests/$questId" | "/bestiary/$npcId" | "/locations/$locationId", params: Record<string, string>) => (
      <Link to={to} params={params as never} className="font-bold text-arcane-ink underline-offset-4 hover:underline">
        {name}
      </Link>
    );
    if (e.type === "quest.status")
      rows.push({ key: e.id, kind: "quest", text: <>{link("/quests/$questId", { questId: String(d.questId) })}: {t(`quests.statuses.${String(d.from ?? "rumoured") as "active"}`)} → {t(`quests.statuses.${String(d.to) as "active"}`)}</> });
    else if (e.type === "quest.objective" && d.done) rows.push({ key: e.id, kind: "quest", text: t("wrapup.objectiveDone", { text: d.text, quest: name }) });
    else if (e.type === "npc.attitude")
      rows.push({ key: e.id, kind: "npc", text: <>{link("/bestiary/$npcId", { npcId: String(d.npcId) })}: {d.to ? t(`npcs.attitudes.${String(d.to) as "friendly"}`) : t("npcs.notSet")}</> });
    else if (e.type === "secret.found") rows.push({ key: e.id, kind: "secret", text: t("wrapup.secretFound", { text: d.text }) });
    else if (e.type === "character.levelUp") rows.push({ key: e.id, kind: "character", text: t("wrapup.leveledUp", { level: d.level }) });
  }
  const lastPlace = [...events].reverse().find((e) => e.type === "scene.enter");
  return (
    <Panel id="wrapup-changes" title={t("wrapup.changes")}>
      <p className="text-xs text-faint">{t("wrapup.changesHint")}</p>
      {rows.length === 0 && !lastPlace && <p className="text-sm text-faint">{t("wrapup.noChanges")}</p>}
      {lastPlace && (
        <p className="flex items-center gap-1.5 rounded-md bg-raised px-2.5 py-1.5 text-sm">
          <MapPin className="size-3.5 text-arcane" aria-hidden />
          {t("wrapup.partyAt")}{" "}
          <Link to="/locations/$locationId" params={{ locationId: String(lastPlace.data.locationId) }} className="font-bold text-arcane-ink underline-offset-4 hover:underline">
            {String(lastPlace.data.name ?? "")}
          </Link>
        </p>
      )}
      <ul className="grid gap-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 rounded-md bg-raised px-2.5 py-1.5 text-sm">
            <span className="min-w-0">{r.text}</span>
            <Badge>{t(`wrapup.kinds.${r.kind as "quest"}`)}</Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** This session's loose threads, for next time; the DM's quick notes from play are offered as threads. */
function Threads({ session, events, editable }: { session: StoredSession; events: LoggedEvent[]; editable: boolean }) {
  const { t } = useTranslation();
  const threads = new Set((session.data.threads ?? []).map((x) => x.text));
  const notes = events.filter((e) => e.type === "note" && e.data.text && !threads.has(String(e.data.text)));
  return (
    <Panel id="wrapup-threads" title={t("prepare.threads")}>
      <CheckList
        session={session}
        field="threads"
        title={t("wrapup.forNextTime")}
        empty={t("wrapup.noThreads")}
        addLabel={t("prepare.newThread")}
        placeholder={t("prepare.newThreadPlaceholder")}
        editable={editable}
      />
      {editable && notes.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="text-sm font-bold text-muted">{t("wrapup.fromNotes")}</h3>
          {notes.map((n) => (
            <div key={n.id} className="flex items-start gap-2 rounded-md border border-dashed border-line px-2.5 py-1.5 text-sm">
              <span className="min-w-0 flex-1 text-muted">{String(n.data.text)}</span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("wrapup.noteToThread", { text: String(n.data.text) })}
                onClick={() => void updateList(session, "threads", (list) => [...list, { id: itemId(), text: String(n.data.text) }])}
              >
                <Plus />
              </Button>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** The next session: open it if it's planned, or plan it with a date and what to prepare. */
function NextSession({ session, campaign, sessions, editable }: { session: StoredSession; campaign: StoredCampaign; sessions: StoredSession[]; editable: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [date, setDate] = useState("");
  const [prepare, setPrepare] = useState("");
  const [busy, setBusy] = useState(false);
  const next = sessions.filter((s) => s.data.number > session.data.number).sort((a, b) => a.data.number - b.data.number)[0];
  const number = Math.max(0, ...sessions.map((s) => s.data.number)) + 1;

  const create = async () => {
    setBusy(true);
    const made = await createSession(campaign, sessions.map((s) => s.data));
    const fields: Partial<Session> = { ...(date ? { date } : {}), ...(prepare.trim() ? { dmNotes: prepare.trim() } : {}) };
    if (Object.keys(fields).length) await saveChanges(made, fields);
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: made.data.id } });
  };

  return (
    <Panel id="wrapup-next" title={t("wrapup.next")}>
      {next ? (
        <p className="text-sm">
          <Link to="/sessions/$sessionId" params={{ sessionId: next.data.id }} className="font-bold text-arcane-ink underline-offset-4 hover:underline">
            {next.data.name}
          </Link>{" "}
          <span className="text-muted">{next.data.date ? t("wrapup.nextOn", { date: next.data.date }) : t("wrapup.nextPlanned")}</span>
        </p>
      ) : editable ? (
        <div className="grid gap-3">
          <TextField label={t("wrapup.nextDate")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <TextArea label={t("wrapup.toPrepare")} placeholder={t("wrapup.toPreparePlaceholder")} value={prepare} onChange={(e) => setPrepare(e.target.value)} rows={3} />
          <Button className="justify-self-start" disabled={busy} onClick={() => void create()}>
            <CalendarPlus />
            {t("wrapup.createNext", { number })}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-faint">{t("wrapup.noNext")}</p>
      )}
    </Panel>
  );
}
