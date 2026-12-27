import { Link, useNavigate } from "@tanstack/react-router";
import { Badge, type BadgeTone, Button, Card, Checkbox, TextField } from "@waystone/ui";
import { CalendarDays, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIndex } from "../../content/api";
import type { RollEvent } from "../../dice/DiceTray";
import { useCharacters } from "../../data/characters";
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

/** What happened in play: the campaign's logged rolls and level-ups between the session's start and end. */
export function SessionLog({ session, stream }: { session: Session; stream: string }) {
  const { t, i18n } = useTranslation();
  const characters = useCharacters(session.campaignId);
  const index = useIndex();
  const [events, setEvents] = useState<LoggedEvent[] | null>(null);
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
  const classNames = useMemo(() => new Map(index.status === "ready" ? index.value.filter((e) => e.kind === "classes").map((e) => [e.key, e.name]) : []), [index]);

  if (!startedAt) return <p className="text-faint">{t("sessions.log.notStarted")}</p>;
  if (!events) return <CardGridSkeleton count={1} />;
  const rolls = events.filter((e) => e.type === "roll");
  const crits = rolls.filter((e) => (e.data as RollEvent).natural === 20).length;
  const levelUps = events.filter((e) => e.type === "character.levelUp");
  const time = (ts: string) => new Date(ts).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="grid gap-3">
      <p className="text-muted">{t("sessions.log.summary", { rolls: rolls.length, crits, levelUps: levelUps.length })}</p>
      {events.length > 0 && (
        <ol className="grid divide-y divide-line rounded-lg border border-line bg-surface/70" aria-label={t("sessions.log.title")}>
          {events.map((e) => {
            const d = e.data as Record<string, unknown>;
            let text: string;
            let extra: string | undefined;
            if (e.type === "roll") {
              const r = d as RollEvent;
              text = r.label ?? r.expression;
              extra = `${r.expression} = ${r.total}${r.natural ? ` · ${t(r.natural === 20 ? "dice.natural20" : "dice.natural1")}` : ""}`;
            } else if (e.type === "character.levelUp") {
              text = t("sessions.log.levelUp", {
                name: names.get(String(d.characterId)) ?? t("sessions.log.someone"),
                level: d.level,
                class: classNames.get(String(d.class)) ?? "",
                classLevel: d.classLevel,
              });
            } else {
              text = e.type;
            }
            return (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-1.5">
                <span className="w-12 shrink-0 font-mono text-xs text-faint">{time(e.ts)}</span>
                <span className="flex-1 text-ink">{text}</span>
                {extra && <span className="font-mono text-sm text-muted">{extra}</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
