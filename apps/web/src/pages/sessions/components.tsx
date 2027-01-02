import { Link, useNavigate } from "@tanstack/react-router";
import { Badge, type BadgeTone, Button, Card, Checkbox, TextField, cn } from "@waystone/ui";
import { CalendarDays, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIndex } from "../../content/api";
import type { RollEvent } from "../../dice/DiceTray";
import { useCharacters } from "../../data/characters";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { useQuests } from "../../data/quests";
import { coinsText } from "../../data/stash";
import type { StashCoins } from "@waystone/schema";
import { timeOfDay } from "../../data/clock";
import { useEventsChanged } from "../../data/events";
import { diff, parseList } from "../../data/merge";
import { usePlayers } from "../../data/players";
import { type Session, type SessionStatus, type StoredSession, createSession, idBefore, sessionStatus, useSessions } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { type LoggedEvent, StorageError, storage } from "../../storage";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, Section, VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";
import { MentionTextArea } from "../mentions";

const STATUS_TONES: Record<SessionStatus, BadgeTone> = { planned: "arcane", running: "success", played: "neutral" };

export function SessionStatusBadge({ session }: { session: Session }) {
  const { t } = useTranslation();
  const status = sessionStatus(session);
  return <Badge tone={STATUS_TONES[status]}>{t(`sessions.statuses.${status}`)}</Badge>;
}

/** "Sat 27 Dec 2026" in the reader's language. */
export function formatDate(date: string | undefined, language: string): string | undefined {
  if (!date) return undefined;
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1).toLocaleDateString(language, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** The campaign's sessions, newest first (its Sessions tab). */
export function SessionsSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const sessions = useSessions(campaign.data.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (sessions.status !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const session = await createSession(campaign, sessions.docs.map((s) => s.data));
      void navigate({ to: "/sessions/$sessionId", params: { sessionId: session.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Section
      title={t("sessions.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => void create()} disabled={busy || sessions.status !== "ready"}>
            <Plus />
            {t("sessions.new")}
          </Button>
        )
      }
    >
      {error && <p className="text-danger">{error}</p>}
      {sessions.status === "loading" && <CardGridSkeleton count={2} />}
      {sessions.status === "error" && <LoadError error={sessions.error} />}
      {sessions.status === "ready" && sessions.docs.length === 0 && (
        <EmptyState icon={<CalendarDays />} title={t("sessions.empty.title")} body={t("sessions.empty.body")} />
      )}
      {sessions.status === "ready" && sessions.docs.length > 0 && (
        <CardGrid>
          {sessions.docs.map((s) => (
            <Link key={s.path} to="/sessions/$sessionId" params={{ sessionId: s.data.id }} className="block">
              <Card interactive className="grid gap-2">
                <span className="font-display text-xl text-ink">{s.data.name}</span>
                <span className="text-sm text-muted">{formatDate(s.data.date, i18n.language) ?? t("sessions.noDate")}</span>
                {s.data.recap && <p className="line-clamp-2 text-sm text-muted">{s.data.recap.replace(/@\[([^\]]+)\]\([a-z]+:[0-9A-Z]+\)/g, "$1")}</p>}
                <span className="flex flex-wrap gap-2">
                  <SessionStatusBadge session={s.data} />
                  <VisibilityBadge visibility={s.data.visibility} />
                </span>
              </Card>
            </Link>
          ))}
        </CardGrid>
      )}
    </Section>
  );
}

export function SessionForm({ session, campaign, onClose }: { session: StoredSession; campaign: StoredCampaign; onClose: () => void }) {
  const { t } = useTranslation();
  const players = usePlayers(campaign);
  const s = session.data;
  const [draft, setDraft] = useState(() => ({
    name: s.name,
    number: String(s.number),
    date: s.date ?? "",
    attendance: s.attendance ?? [],
    recap: s.recap ?? "",
    dmNotes: s.dmNotes ?? "",
    tags: (s.tags ?? []).join(", "),
    players: s.visibility === "players",
  }));
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const number = Number.parseInt(draft.number, 10);
  const changes = diff<Session>(s, {
    name: draft.name.trim(),
    number: number >= 0 ? number : s.number,
    date: draft.date,
    attendance: draft.attendance,
    recap: draft.recap,
    dmNotes: draft.dmNotes,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
  });

  return (
    <DocumentEditor stored={session} changes={changes} onClose={onClose} fieldLabel={(k) => t(`sessions.fields.${k}` as "sessions.fields.name")} invalid={!draft.name.trim()}>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem_12rem]">
        <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
        <TextField label={t("sessions.number")} type="number" min={0} value={draft.number} onChange={(e) => set("number", e.target.value)} />
        <TextField label={t("sessions.date")} type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
      </div>
      {players.status === "ready" && players.docs.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-medium text-ink">{t("sessions.attendance")}</legend>
          <div className="flex flex-wrap gap-4">
            {players.docs.map((p) => (
              <Checkbox
                key={p.data.id}
                label={p.data.name}
                checked={draft.attendance.includes(p.data.id)}
                onChange={(e) => set("attendance", e.target.checked ? [...draft.attendance, p.data.id] : draft.attendance.filter((id) => id !== p.data.id))}
              />
            ))}
          </div>
        </fieldset>
      )}
      <MentionTextArea label={t("sessions.recap")} hint={t("sessions.recapHint")} value={draft.recap} onChange={(e) => set("recap", e.target.value)} rows={10} />
      <MentionTextArea label={t("sessions.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={6} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("sessions.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}

type LogGroup = "story" | "combat" | "rolls" | "party" | "notes" | "table";
const GROUPS: LogGroup[] = ["story", "combat", "rolls", "party", "notes", "table"];

/**
 * What happened in play: the campaign's logged events between the session's start and end (rolls,
 * level-ups, the party's HP and conditions, notes). `filters` shows them newest first with filters,
 * as Play mode does; otherwise in order, as a record.
 */
export function SessionLog({ session, stream, filters, compact }: { session: Session; stream: string; filters?: boolean; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const characters = useCharacters(session.campaignId);
  const index = useIndex();
  const [events, setEvents] = useState<LoggedEvent[] | null>(null);
  const [group, setGroup] = useState<LogGroup | "all">("all");
  const { startedAt, endedAt } = session;

  const reload = useRef(() => {});
  useEffect(() => {
    if (!startedAt) return;
    let cancelled = false;
    const load = () =>
      storage.readEvents(stream, { after: idBefore(startedAt), limit: 5000 }).then(
        (list) => !cancelled && setEvents(list.filter((e) => !endedAt || e.ts <= endedAt)),
        () => !cancelled && setEvents([]),
      );
    void load();
    reload.current = () => void load();
    return () => {
      cancelled = true;
    };
  }, [stream, startedAt, endedAt]);
  // While it runs, the log grows: follow the campaign's events.
  useEventsChanged(startedAt && !endedAt ? stream : undefined, () => reload.current());

  const names = useMemo(() => new Map(characters.status === "ready" ? characters.docs.map((c) => [c.data.id, c.data.name]) : []), [characters]);
  // Names as they are now (a renamed place or NPC shows its new name).
  const locations = useLocations();
  const npcs = useNpcs();
  const placeNames = useMemo(() => new Map(locations.status === "ready" ? locations.docs.map((l) => [l.data.id, l.data.name]) : []), [locations]);
  const npcNames = useMemo(() => new Map(npcs.status === "ready" ? npcs.docs.map((n) => [n.data.id, n.data.name]) : []), [npcs]);
  const quests = useQuests(session.campaignId);
  const questNames = useMemo(() => new Map(quests.status === "ready" ? quests.docs.map((q) => [q.data.id, q.data.name]) : []), [quests]);
  const classNames = useMemo(() => new Map(index.status === "ready" ? index.value.filter((e) => e.kind === "classes").map((e) => [e.key, e.name]) : []), [index]);

  if (!startedAt) return <p className="text-faint">{t("sessions.log.notStarted")}</p>;
  if (!events) return <CardGridSkeleton count={1} />;
  const rolls = events.filter((e) => e.type === "roll");
  const crits = rolls.filter((e) => (e.data as RollEvent).natural === 20).length;
  const levelUps = events.filter((e) => e.type === "character.levelUp");
  const time = (ts: string) => new Date(ts).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" });

  const clockText = (c: unknown) => {
    const clock = c as { day?: number; minutes?: number } | undefined;
    return t("world.dayTime", { day: clock?.day ?? 1, time: timeOfDay(clock?.minutes ?? 0) });
  };
  /** Damage, healing or temporary HP, and from whom ("Sahuagin A deals 5 damage to Mira"). */
  const hpChange = (who: string, d: Record<string, unknown>) => {
    const kind = d.kind === "heal" ? "heal" : d.kind === "temp" ? "temp" : "damage";
    const text = d.by ? t(`sessions.log.hpBy.${kind}`, { name: who, by: d.by, amount: d.amount }) : t(`sessions.log.hp.${kind}`, { name: who, amount: d.amount });
    const extra = [d.critical ? t("sessions.log.critical") : "", kind === "temp" ? "" : t("sessions.log.hpNow", { hp: d.hp })].filter(Boolean).join(" · ");
    return { text, ...(extra ? { extra } : {}) };
  };
  /** One event in words, and which filter it belongs to. */
  const describe = (e: LoggedEvent): { text: string; extra?: string; group: LogGroup } => {
    const d = e.data as Record<string, unknown>;
    const name = names.get(String(d.characterId)) ?? t("sessions.log.someone");
    switch (e.type) {
      case "roll": {
        const r = d as RollEvent;
        const natural = r.natural ? t(r.natural === 20 ? "dice.natural20" : "dice.natural1") : "";
        return {
          text: r.label || r.expression || t("sessions.log.aRoll"),
          extra: [r.expression ? `${r.expression} = ${r.total}` : String(r.total), natural, r.table ? t("dice.atTable") : "", r.secret ? t("dice.secret") : ""].filter(Boolean).join(" · "),
          group: "rolls",
        };
      }
      case "character.levelUp":
        return {
          text: t("sessions.log.levelUp", { name, level: d.level, class: classNames.get(String(d.class)) ?? "", classLevel: d.classLevel }),
          group: "party",
        };
      case "character.hp":
        return { ...hpChange(name, d), group: "party" };
      case "loot.given":
        return { text: d.left ? t("sessions.log.lootLeft") : t("sessions.log.lootGiven", { names: ((d.to as string[] | undefined) ?? []).map((id) => names.get(id) ?? "?").join(", ") }), group: "party" };
      case "travel":
        return {
          text: d.to ? t("sessions.log.travelTo", { name: d.to }) : t("sessions.log.travel"),
          extra: t("sessions.log.travelExtra", {
            distance: `${Number(d.distance ?? 0).toLocaleString(i18n.language, { maximumFractionDigits: 1 })} ${String(d.unit ?? "")}`,
            pace: t(`sessions.log.paces.${String(d.pace ?? "normal") as "normal"}`),
            time: clockText(d.clock),
          }),
          group: "story",
        };
      case "scene.played":
        return { text: t("sessions.log.scenePlayed", { title: d.title }), group: "story" };
      case "fight.started":
        return {
          text: t("sessions.log.fightStarted", { name: d.name }),
          ...(d.xp !== undefined ? { extra: t("sessions.log.fightStartedXp", { xp: Number(d.xp).toLocaleString(), difficulty: t(`encounters.difficulty.${String(d.difficulty)}` as "encounters.difficulty.low") }) } : {}),
          group: "combat",
        };
      case "fight.round":
        return { text: t("sessions.log.fightRound", { round: d.round, name: d.name }), group: "combat" };
      case "fight.ended":
        return {
          text: t(d.outcome === "won" ? "sessions.log.fightEnded.won" : "sessions.log.fightEnded.ended", { name: d.name }),
          extra: t("sessions.log.fightEndedExtra", { xp: Number(d.xp ?? 0).toLocaleString(), count: Number(d.rounds ?? 0) }),
          group: "combat",
        };
      case "encounter.resolved":
        return {
          text: t(`sessions.log.encounter.${d.outcome === "found" ? "found" : d.outcome === "passed" ? "passed" : "resolved"}`, { name: d.name }),
          ...(d.what ? { extra: String(d.what) } : d.xp ? { extra: t("sessions.log.encounterXp", { xp: Number(d.xp).toLocaleString() }) } : {}),
          group: "combat",
        };
      case "stash.changed":
        return {
          text: t(`sessions.log.stash.${String(d.kind) as "in"}`, {
            what: d.kind === "sold" ? (d.what ?? "") : [d.what, coinsText(d.coins as StashCoins | undefined)].filter(Boolean).join(", "),
            coins: d.kind === "sold" && d.coins ? `(${coinsText(d.coins as StashCoins)})` : coinsText(d.coins as StashCoins | undefined),
          }),
          ...(d.note ? { extra: String(d.note) } : {}),
          group: "party",
        };
      case "fight.cancelled":
        return { text: t("sessions.log.fightCancelled", { name: d.name }), group: "combat" };
      case "fight.hp":
        return { ...hpChange(String(d.name ?? ""), d), group: "combat" };
      case "fight.save":
        return {
          text: t(d.saved ? "sessions.log.save.saved" : "sessions.log.save.failed", { name: d.name, action: d.action }),
          ...(d.dc ? { extra: `DC ${String(d.dc)} ${String(d.ability ?? "")}`.trim() } : {}),
          group: "combat",
        };
      case "character.slot":
        return { text: t("sessions.log.slot", { name, spell: d.spell, level: d.level }), group: "party" };
      case "fight.miss":
        return { text: t("sessions.log.miss", { name: d.name, target: d.target, action: d.action }), group: "combat" };
      case "fight.condition":
        return { text: t(d.on ? "sessions.log.conditionOn" : "sessions.log.conditionOff", { name: d.name, condition: d.condition }), group: "combat" };
      case "fight.defeated":
        return { text: t("sessions.log.defeated", { name: d.name }), group: "combat" };
      case "character.deathSave":
        return {
          text: t(`sessions.log.deathSave.${String(d.result)}` as "sessions.log.deathSave.success", { name }),
          extra: t("sessions.log.deathSaveTally", { successes: d.successes ?? 0, failures: d.failures ?? 0 }),
          group: "party",
        };
      case "character.condition":
        return { text: t(d.on ? "sessions.log.conditionOn" : "sessions.log.conditionOff", { name, condition: d.condition }), group: "party" };
      case "character.inspiration":
        return { text: t(d.on ? "sessions.log.inspirationOn" : "sessions.log.inspirationOff", { name }), group: "party" };
      case "character.concentration":
        return { text: t(d.on ? "sessions.log.concentrationOn" : "sessions.log.concentrationOff", { name, spell: d.spell }), group: "party" };
      case "session.attendance":
        return { text: t(d.here ? "sessions.log.arrived" : "sessions.log.left", { name }), group: "table" };
      case "session.break":
        return { text: t("sessions.log.break"), group: "table" };
      case "note":
        return { text: String(d.text ?? ""), group: "notes" };
      case "scene.enter":
        return { text: t("sessions.log.entered", { place: placeNames.get(String(d.locationId)) ?? d.name ?? "" }), group: "story" };
      case "npc.met":
        return { text: t("sessions.log.met", { name: npcNames.get(String(d.npcId)) ?? d.name ?? "" }), group: "story" };
      case "npc.attitude":
        return {
          text: t("sessions.log.attitude", {
            name: npcNames.get(String(d.npcId)) ?? d.name ?? "",
            to: d.to ? t(`npcs.attitudes.${d.to as "friendly"}`) : t("npcs.notSet"),
          }),
          group: "story",
        };
      case "secret.found":
        return { text: t("sessions.log.secretFound", { text: d.text }), group: "story" };
      case "quest.status":
        return {
          text: t(`sessions.log.quest.${d.to === "active" || d.to === "completed" || d.to === "failed" ? d.to : "other"}`, {
            name: questNames.get(String(d.questId)) ?? d.name ?? "",
            status: t(`quests.statuses.${d.to as "active"}`),
          }),
          group: "story",
        };
      case "time.advance":
        return { text: t("sessions.log.timePasses", { time: clockText(d.to) }), group: "story" };
      case "time.set":
        return { text: t("sessions.log.timeSet", { time: clockText(d.to) }), group: "story" };
      case "weather":
        return { text: d.weather ? t("sessions.log.weather", { weather: d.weather }) : t("sessions.log.weatherCleared"), group: "story" };
      case "rest.short":
        return { text: t("sessions.log.shortRest"), group: "party" };
      case "rest.long":
        return { text: t("sessions.log.longRest"), group: "party" };
      case "character.hitDie":
        return { text: t("sessions.log.hitDie", { name, die: d.die, healed: d.healed }), group: "party" };
      case "quest.objective":
        return {
          text: t(d.done ? "sessions.log.objectiveDone" : "sessions.log.objectiveUndone", { text: d.text, name: questNames.get(String(d.questId)) ?? d.name ?? "" }),
          group: "story",
        };
      default:
        return { text: e.type, group: "table" };
    }
  };
  const shown = events.map((e) => ({ e, ...describe(e) })).filter((x) => group === "all" || x.group === group);
  const ordered = filters ? [...shown].reverse() : shown;

  return (
    <div className="grid gap-3">
      <p className="text-muted">{t("sessions.log.summary", { rolls: rolls.length, crits, levelUps: levelUps.length })}</p>
      {filters && (
        <div role="group" aria-label={t("sessions.log.show")} className="flex flex-wrap gap-1">
          {(["all", ...GROUPS] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-0.5 text-sm",
                group === g ? "border-arcane bg-raised text-ink" : "border-line text-muted hover:text-ink",
              )}
            >
              {t(`sessions.log.groups.${g}`)}
            </button>
          ))}
        </div>
      )}
      {ordered.length > 0 && (
        <ol className="grid divide-y divide-line rounded-lg border border-line bg-surface/70" aria-label={t("sessions.log.title")}>
          {ordered.map(({ e, text, extra, group: g }) => (
            <li key={e.id} className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-1.5", compact && "text-sm")}>
              <span className="w-12 shrink-0 font-mono text-xs text-faint">{time(e.ts)}</span>
              <span className={cn("flex-1", g === "notes" ? "text-arcane-ink" : "text-ink")}>{text}</span>
              {extra && <span className="font-mono text-sm text-muted">{extra}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
