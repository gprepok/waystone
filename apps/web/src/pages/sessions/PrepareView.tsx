import { Link } from "@tanstack/react-router";
import type { CheckItem, SessionScene } from "@waystone/schema";
import { Badge, Button, Card, Checkbox, Select, TextArea, TextField, cn } from "@waystone/ui";
import { createCalculator } from "@waystone/system-dnd5e-2024";
import { ArrowDown, ArrowUp, MapPin, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRules } from "../../content/rules";
import { currentHitPoints } from "../../data/characterState";
import { useCharacters } from "../../data/characters";
import { useEncounters } from "../../data/encounters";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { usePlayers } from "../../data/players";
import { itemId, useQuests } from "../../data/quests";
import { saveChanges } from "../../data/save";
import { type SessionList, type StoredSession, updateList } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { useCharacterSummary } from "../characters/components";
import { Prose } from "../common";
import { BudgetMeter, DifficultyBadge, monsterLine, useRating } from "../encounters/components";
import { MentionTextArea } from "../mentions";
import { PinnedOn } from "../maps/pins";
import { QuestStatusBadge } from "../quests/components";

/**
 * Prepare mode (PLANNING.md Phase 3.9): what the DM gets ready before a session. Last time's
 * recap and loose threads, the party, a checklist; the planned scenes (a plan, not a script) with
 * their places, NPCs and encounters; the quest hooks and the campaign's secrets and clues.
 */

export const SCENE_KINDS = ["social", "exploration", "fight", "puzzle", "travel", "rest"] as const;
type SceneKind = (typeof SCENE_KINDS)[number];

/** The usual things to have ready, offered when the checklist is empty. */
const USUAL = ["everyone", "recap", "playerView", "maps", "music"] as const;

function Panel({ title, children, actions, id }: { title: string; children: ReactNode; actions?: ReactNode; id: string }) {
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

export function PrepareView({ session, campaign, previous, editable }: { session: StoredSession; campaign: StoredCampaign; previous?: StoredSession; editable: boolean }) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <aside aria-labelledby="prepare-last" className="flex min-w-0 flex-[1_1_17rem] flex-col gap-4 md:max-w-[21rem]">
        <LastTime previous={previous} editable={editable} />
        <Party campaign={campaign} session={session} />
        <Checklist session={session} editable={editable} />
      </aside>
      <div className="flex min-w-0 flex-[999_1_32rem] flex-col gap-3">
        <Scenes session={session} campaign={campaign} editable={editable} />
      </div>
      <aside className="flex min-w-0 flex-[1_1_17rem] flex-col gap-4 md:max-w-[22rem]">
        <QuestHooks campaign={campaign} />
        <Secrets campaign={campaign} editable={editable} />
      </aside>
    </div>
  );
}

/** Last session's recap, and its loose threads: tick them off as they're picked up. */
function LastTime({ previous, editable }: { previous?: StoredSession; editable: boolean }) {
  const { t } = useTranslation();
  if (!previous) {
    return (
      <Panel id="prepare-last" title={t("prepare.lastTimeNone")}>
        <p className="text-sm text-faint">{t("prepare.firstSession")}</p>
      </Panel>
    );
  }
  return (
    <Panel id="prepare-last" title={t("prepare.lastTime", { name: previous.data.name })}>
      {previous.data.recap ? <Prose text={previous.data.recap} /> : <p className="text-sm text-faint">{t("sessions.noRecap")}</p>}
      <CheckList
        session={previous}
        field="threads"
        title={t("prepare.threads")}
        empty={t("prepare.noThreads")}
        addLabel={t("prepare.newThread")}
        placeholder={t("prepare.newThreadPlaceholder")}
        editable={editable && !previous.readOnly}
      />
    </Panel>
  );
}

/** A session's list of things to tick off: last time's loose threads, or this time's checklist. */
export function CheckList({
  session,
  field,
  title,
  empty,
  addLabel,
  placeholder,
  editable,
  extra,
}: {
  session: StoredSession;
  field: Extract<SessionList, "threads" | "checklist">;
  title: string;
  empty: string;
  addLabel: string;
  placeholder: string;
  editable: boolean;
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const items: CheckItem[] = session.data[field] ?? [];
  const change = (update: (list: CheckItem[]) => CheckItem[]) => void updateList(session, field, update);
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-bold text-muted">{title}</h3>
      {items.length === 0 && <p className="text-sm text-faint">{empty}</p>}
      <ul className="grid gap-1.5" aria-label={title}>
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-2 rounded-md bg-raised px-2.5 py-1.5">
            <Checkbox
              className="flex-1"
              label={<span className={item.done ? "text-muted line-through" : "text-ink"}>{item.text}</span>}
              checked={Boolean(item.done)}
              disabled={!editable}
              onChange={(e) => {
                const done = e.target.checked;
                change((list) => list.map((x) => (x.id === item.id ? (done ? { ...x, done } : { id: x.id, text: x.text }) : x)));
              }}
            />
            {editable && (
              <Button size="icon" variant="ghost" aria-label={t("prepare.removeItem", { text: item.text })} onClick={() => change((list) => list.filter((x) => x.id !== item.id))}>
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {extra}
      {editable && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const value = text.trim();
            if (!value) return;
            change((list) => [...list, { id: itemId(), text: value }]);
            setText("");
          }}
        >
          <TextField className="flex-1" label={addLabel} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
          <Button size="sm" type="submit" disabled={!text.trim()}>
            <Plus />
            {t("prepare.add")}
          </Button>
        </form>
      )}
    </div>
  );
}

function Checklist({ session, editable }: { session: StoredSession; editable: boolean }) {
  const { t } = useTranslation();
  const empty = !(session.data.checklist ?? []).length;
  return (
    <Panel id="prepare-checklist" title={t("prepare.checklist")}>
      <CheckList
        session={session}
        field="checklist"
        title={t("prepare.checklistItems")}
        empty={t("prepare.noChecklist")}
        addLabel={t("prepare.newItem")}
        placeholder={t("prepare.newItemPlaceholder")}
        editable={editable}
        extra={
          editable &&
          empty && (
            <Button
              size="sm"
              variant="ghost"
              className="justify-self-start"
              onClick={() => void updateList(session, "checklist", (list) => [...list, ...USUAL.map((k) => ({ id: itemId(), text: t(`prepare.usual.${k}`) }))])}
            >
              {t("prepare.addUsual")}
            </Button>
          )
        }
      />
    </Panel>
  );
}

/** Who's playing: each character's level, Hit Points and Heroic Inspiration as they stand. */
function Party({ campaign, session }: { campaign: StoredCampaign; session: StoredSession }) {
  const { t } = useTranslation();
  const characters = useCharacters(campaign.data.id);
  const players = usePlayers(campaign);
  const rules = useRules();
  const summary = useCharacterSummary();
  const calculate = useMemo(() => (rules.status === "ready" ? createCalculator(rules.value) : null), [rules]);
  const docs = characters.status === "ready" ? characters.docs : [];
  const playerName = new Map(players.status === "ready" ? players.docs.map((p) => [p.data.id, p.data.name]) : []);
  const attendance = session.data.attendance ?? [];
  return (
    <Panel id="prepare-party" title={t("prepare.party")}>
      {docs.length === 0 && <p className="text-sm text-faint">{t("play.noCharacters")}</p>}
      <ul className="grid gap-1.5">
        {docs.map((c) => {
          const sheet = calculate?.(c.data.build, c.data.state);
          const max = sheet?.hitPoints.total ?? 0;
          const hp = currentHitPoints(c.data.state, max);
          const away = attendance.length > 0 && c.data.playerId && !attendance.includes(c.data.playerId);
          return (
            <li key={c.path} className={cn("grid gap-0.5 rounded-md bg-raised px-2.5 py-1.5 text-sm", away && "opacity-60")}>
              <span className="flex items-center gap-1.5">
                <Link to="/characters/$characterId" params={{ characterId: c.data.id }} className="font-bold text-ink hover:text-arcane-ink">
                  {c.data.name}
                </Link>
                {c.data.state?.heroicInspiration && <Star className="size-3.5 fill-warning text-warning" aria-label={t("play.inspired")} />}
                {away && <Badge>{t("play.away")}</Badge>}
              </span>
              <span className="text-muted">
                {summary(c.data)}
                {c.data.playerId && playerName.get(c.data.playerId) ? ` · ${playerName.get(c.data.playerId)}` : ""}
                {sheet && (hp < max ? ` · ${t("prepare.hurt", { hp, max })}` : ` · ${t("prepare.fullHp")}`)}
              </span>
            </li>
          );
        })}
      </ul>
      {attendance.length > 0 && (
        <p className="text-sm text-muted">
          {t("prepare.coming", { names: attendance.map((id) => playerName.get(id) ?? "?").join(", ") })}
          <span className="block text-xs text-faint">{t("prepare.attendanceHint")}</span>
        </p>
      )}
    </Panel>
  );
}

function Scenes({ session, campaign, editable }: { session: StoredSession; campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  const scenes = session.data.scenes ?? [];
  const change = (update: (list: SessionScene[]) => SessionScene[]) => void updateList(session, "scenes", update);
  const move = (id: string, by: -1 | 1) =>
    change((list) => {
      const i = list.findIndex((s) => s.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  return (
    <section aria-labelledby="prepare-scenes" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="prepare-scenes" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("prepare.scenes")}
        </h2>
        {editable && editing !== "new" && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus />
            {t("prepare.addScene")}
          </Button>
        )}
      </div>
      {scenes.length === 0 && editing !== "new" && (
        <Card>
          <p className="text-faint">{t("prepare.noScenes")}</p>
        </Card>
      )}
      {scenes.map((scene, i) =>
        editing === scene.id ? (
          <SceneForm
            key={scene.id}
            campaign={campaign}
            scene={scene}
            onSave={(next) => {
              change((list) => list.map((s) => (s.id === scene.id ? next : s)));
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <SceneCard
            key={scene.id}
            campaign={campaign}
            scene={scene}
            n={i + 1}
            editable={editable}
            first={i === 0}
            last={i === scenes.length - 1}
            onEdit={() => setEditing(scene.id)}
            onMove={(by) => move(scene.id, by)}
            onRemove={() => change((list) => list.filter((s) => s.id !== scene.id))}
          />
        ),
      )}
      {editing === "new" && (
        <SceneForm
          campaign={campaign}
          onSave={(scene) => {
            change((list) => [...list, scene]);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** One planned scene: what it's about, where, who's there, its fight with its difficulty, and the clues to find there. */
export function SceneCard({
  campaign,
  scene,
  n,
  editable,
  first,
  last,
  onEdit,
  onMove,
  onRemove,
}: {
  campaign: StoredCampaign;
  scene: SessionScene;
  n: number;
  editable: boolean;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const npcs = useNpcs(campaign.data.worldId);
  const encounters = useEncounters(campaign.data.id);
  const rating = useRating(campaign);
  const place = locations.status === "ready" ? locations.docs.find((l) => l.data.id === scene.locationId) : undefined;
  const people = npcs.status === "ready" ? npcs.docs.filter((x) => scene.npcIds?.includes(x.data.id)) : [];
  const encounter = encounters.status === "ready" ? encounters.docs.find((e) => e.data.id === scene.encounterId) : undefined;
  const clues = (campaign.data.secrets ?? []).filter((s) => !s.found && s.locationId && s.locationId === scene.locationId);
  const r = encounter && rating.rate(encounter.data);

  return (
    <article aria-label={scene.title}>
      <Card className={cn("grid gap-2.5", scene.done && "opacity-60")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-xl text-ink">
            <span className="text-faint">{n}</span> {scene.title}
          </h3>
          <span className="flex flex-wrap gap-1">
            {scene.done && <Badge tone="success">{t("prepare.played")}</Badge>}
            {(scene.kinds ?? []).map((k) => (
              <Badge key={k} tone={k === "fight" ? "warning" : "neutral"}>
                {t(`prepare.kinds.${k}`)}
              </Badge>
            ))}
          </span>
        </div>
        {scene.summary && <p className="text-muted">{scene.summary}</p>}
        <div className="flex flex-wrap gap-1.5 text-sm">
          {place && (
            <Link to="/locations/$locationId" params={{ locationId: place.data.id }} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-ink hover:border-arcane/50">
              <MapPin className="size-3.5" aria-hidden />
              {place.data.name}
            </Link>
          )}
          {people.length > 0 && <span className="rounded-full border border-line px-2.5 py-0.5 text-ink">{t("prepare.npcs", { names: people.map((x) => x.data.name).join(", ") })}</span>}
          {clues.length > 0 && <span className="rounded-full border border-line px-2.5 py-0.5 text-ink">{t("prepare.clues", { count: clues.length })}</span>}
          {place?.data.readAloud && <span className="rounded-full border border-line px-2.5 py-0.5 text-ink">{t("prepare.readAloudReady")}</span>}
        </div>
        {scene.locationId && <PinnedOn id={scene.locationId} />}
        {encounter && r && (
          <div className="grid gap-2 rounded-lg bg-raised p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link to="/encounters/$encounterId" params={{ encounterId: encounter.data.id }} className="font-bold text-ink hover:text-arcane-ink">
                {encounter.data.name}: {monsterLine(encounter.data, rating.monsters, rating.npcs) || t("encounters.noMonsters")}
              </Link>
              <span className="flex items-center gap-2 text-sm">
                <b className="font-mono">{t("encounters.xp", { xp: r.xp.toLocaleString() })}</b>
                <DifficultyBadge difficulty={r.difficulty} />
              </span>
            </div>
            {rating.partySize > 0 && <BudgetMeter rating={r} />}
          </div>
        )}
        {scene.notes && (
          <div className="rounded-md border border-dashed border-line px-3 py-2 text-sm">
            <Prose text={scene.notes} />
          </div>
        )}
        {editable && (
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <Pencil />
              {t("common.edit")}
            </Button>
            <Button size="icon" variant="ghost" aria-label={t("prepare.moveUp", { title: scene.title })} disabled={first} onClick={() => onMove(-1)}>
              <ArrowUp />
            </Button>
            <Button size="icon" variant="ghost" aria-label={t("prepare.moveDown", { title: scene.title })} disabled={last} onClick={() => onMove(1)}>
              <ArrowDown />
            </Button>
            <Button size="icon" variant="ghost" aria-label={t("prepare.removeScene", { title: scene.title })} onClick={onRemove}>
              <Trash2 />
            </Button>
          </div>
        )}
      </Card>
    </article>
  );
}

function SceneForm({ campaign, scene, onSave, onCancel }: { campaign: StoredCampaign; scene?: SessionScene; onSave: (scene: SessionScene) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const npcs = useNpcs(campaign.data.worldId);
  const encounters = useEncounters(campaign.data.id);
  const [title, setTitle] = useState(scene?.title ?? "");
  const [summary, setSummary] = useState(scene?.summary ?? "");
  const [kinds, setKinds] = useState<SceneKind[]>((scene?.kinds as SceneKind[] | undefined) ?? []);
  const [locationId, setLocationId] = useState(scene?.locationId ?? "");
  const [npcIds, setNpcIds] = useState<string[]>(scene?.npcIds ?? []);
  const [encounterId, setEncounterId] = useState(scene?.encounterId ?? "");
  const [notes, setNotes] = useState(scene?.notes ?? "");
  const [done, setDone] = useState(Boolean(scene?.done));
  const npcList = npcs.status === "ready" ? npcs.docs : [];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: scene?.id ?? itemId(),
      title: title.trim(),
      ...(summary.trim() ? { summary: summary.trim() } : {}),
      ...(kinds.length ? { kinds } : {}),
      ...(locationId ? { locationId } : {}),
      ...(npcIds.length ? { npcIds } : {}),
      ...(encounterId ? { encounterId } : {}),
      ...(notes.trim() ? { notes } : {}),
      ...(done ? { done } : {}),
    });
  };

  return (
    <form aria-label={scene ? t("prepare.editScene", { title: scene.title }) : t("prepare.newScene")} onSubmit={submit}>
      <Card className="grid gap-4 border-arcane/50">
        <TextField label={t("prepare.sceneTitle")} placeholder={t("prepare.sceneTitlePlaceholder")} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus />
        <TextArea label={t("prepare.sceneSummary")} placeholder={t("prepare.sceneSummaryPlaceholder")} value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} maxLength={2000} />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">{t("prepare.sceneKinds")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {SCENE_KINDS.map((k) => {
              const on = kinds.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])}
                  className={cn("cursor-pointer rounded-full border px-2.5 py-0.5 text-sm", on ? "border-arcane bg-arcane/15 text-ink" : "border-line text-muted hover:text-ink")}
                >
                  {t(`prepare.kinds.${k}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("prepare.scenePlace")}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            options={[{ value: "", label: t("prepare.noPlace") }, ...(locations.status === "ready" ? locations.docs.map((l) => ({ value: l.data.id, label: l.data.name })) : [])]}
          />
          <Select
            label={t("prepare.sceneEncounter")}
            value={encounterId}
            onChange={(e) => {
              setEncounterId(e.target.value);
              if (e.target.value && !kinds.includes("fight")) setKinds([...kinds, "fight"]);
            }}
            options={[
              { value: "", label: t("prepare.noEncounter") },
              ...(encounters.status === "ready" ? encounters.docs.filter((x) => x.data.status === "ready" || x.data.id === encounterId).map((x) => ({ value: x.data.id, label: x.data.name })) : []),
            ]}
          />
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">{t("prepare.sceneNpcs")}</legend>
          {npcIds.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {npcIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 pr-1 pl-2.5 text-sm text-ink">
                  {npcList.find((x) => x.data.id === id)?.data.name ?? "?"}
                  <button
                    type="button"
                    className="cursor-pointer rounded-full p-0.5 text-muted hover:text-ink"
                    aria-label={t("prepare.removeNpc", { name: npcList.find((x) => x.data.id === id)?.data.name ?? "" })}
                    onClick={() => setNpcIds(npcIds.filter((x) => x !== id))}
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <Select
            label={t("prepare.addNpc")}
            value=""
            onChange={(e) => e.target.value && setNpcIds([...npcIds, e.target.value])}
            options={[{ value: "", label: t("builder.choose") }, ...npcList.filter((x) => !npcIds.includes(x.data.id)).map((x) => ({ value: x.data.id, label: x.data.name }))]}
          />
        </fieldset>
        <MentionTextArea label={t("prepare.sceneNotes")} hint={t("prepare.sceneNotesHint")} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
        {scene && <Checkbox label={t("prepare.markPlayed")} checked={done} onChange={(e) => setDone(e.target.checked)} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={!title.trim()}>
            {scene ? t("common.save") : t("prepare.addScene")}
          </Button>
        </div>
      </Card>
    </form>
  );
}

/** The quests in play and the rumours the party could pick up. */
function QuestHooks({ campaign }: { campaign: StoredCampaign }) {
  const { t } = useTranslation();
  const quests = useQuests(campaign.data.id);
  const shown = quests.status === "ready" ? quests.docs.filter((q) => q.data.status === "active" || q.data.status === "rumoured") : [];
  shown.sort((a, b) => Number(b.data.status === "active") - Number(a.data.status === "active"));
  return (
    <Panel id="prepare-quests" title={t("prepare.questHooks")}>
      {shown.length === 0 && <p className="text-sm text-faint">{t("play.quests.none")}</p>}
      <ul className="grid gap-1.5">
        {shown.map((q) => {
          const objectives = q.data.objectives ?? [];
          return (
            <li key={q.path} className="flex items-center justify-between gap-2 rounded-md bg-raised px-2.5 py-1.5 text-sm">
              <span className="min-w-0">
                <Link to="/quests/$questId" params={{ questId: q.data.id }} className="font-bold text-ink hover:text-arcane-ink">
                  {q.data.name}
                </Link>
                <span className="block text-muted">
                  {objectives.length ? t("quests.progress", { done: objectives.filter((o) => o.done).length, total: objectives.length }) : (q.data.summary ?? "")}
                </span>
              </span>
              <QuestStatusBadge status={q.data.status} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** The campaign's secrets and clues still to be found, each perhaps tied to a place. */
function Secrets({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const [text, setText] = useState("");
  const [locationId, setLocationId] = useState("");
  const all = campaign.data.secrets ?? [];
  const open = all.filter((s) => !s.found);
  const placeName = (id?: string) => (locations.status === "ready" ? locations.docs.find((l) => l.data.id === id)?.data.name : undefined);
  return (
    <Panel id="prepare-secrets" title={t("prepare.secrets")}>
      <p className="text-xs text-faint">{t("prepare.secretsHint")}</p>
      {open.length === 0 && <p className="text-sm text-faint">{t("prepare.noSecrets")}</p>}
      <ul className="grid gap-1.5">
        {open.map((s) => (
          <li key={s.id} className="flex items-start gap-2 rounded-md bg-raised px-2.5 py-1.5 text-sm">
            <span className="min-w-0 flex-1">
              <span className="text-ink">{s.text}</span>
              {placeName(s.locationId) && (
                <span className="block text-muted">
                  <MapPin className="mr-1 inline size-3" aria-hidden />
                  {placeName(s.locationId)}
                </span>
              )}
            </span>
            {editable && (
              <Button size="icon" variant="ghost" aria-label={t("prepare.removeItem", { text: s.text })} onClick={() => void saveChanges(campaign, { secrets: all.filter((x) => x.id !== s.id) })}>
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {all.length > open.length && <p className="text-xs text-faint">{t("prepare.secretsFound", { count: all.length - open.length })}</p>}
      {editable && (
        <form
          className="grid gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!text.trim()) return;
            void saveChanges(campaign, { secrets: [...all, { id: itemId(), text: text.trim(), found: false, ...(locationId ? { locationId } : {}) }] });
            setText("");
            setLocationId("");
          }}
        >
          <TextField label={t("scene.newSecret")} placeholder={t("scene.newSecretPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex items-end gap-2">
            <Select
              className="flex-1"
              label={t("prepare.secretPlace")}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              options={[{ value: "", label: t("prepare.anywhere") }, ...(locations.status === "ready" ? locations.docs.map((l) => ({ value: l.data.id, label: l.data.name })) : [])]}
            />
            <Button size="sm" type="submit" disabled={!text.trim()}>
              <Plus />
              {t("scene.addSecret")}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
