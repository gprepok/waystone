import { Link } from "@tanstack/react-router";
import type { CharacterState } from "@waystone/schema";
import { Badge, Button, Card, Select, TextField, cn } from "@waystone/ui";
import { type CharacterSheet, createCalculator } from "@waystone/system-dnd5e-2024";
import { Coffee, Dices, ExternalLink, HeartPulse, Shield, Sparkles, Star, Swords } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRules } from "../../content/rules";
import { CONDITIONS, changeHitPoints, currentHitPoints, toggleCondition, updateState } from "../../data/characterState";
import { type StoredCharacter, useCharacters } from "../../data/characters";
import { logEvent } from "../../data/events";
import { usePlayers } from "../../data/players";
import { saveChanges } from "../../data/save";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { campaignStream, tableRoll, useDice } from "../../dice/DiceTray";
import { useCanEdit } from "../../library";
import { useCharacterSummary } from "../characters/components";
import { StashPanel } from "../campaigns/stash";
import { ActionBar } from "./ActionBar";
import { EncountersPanel } from "./EncountersPanel";
import { FightPanel } from "./FightPanel";
import { MiniMap } from "./MiniMap";
import { PlanPanel } from "./PlanPanel";
import { focusIn, usePlayAction } from "./playActions";
import { QuestsPanel } from "./QuestsPanel";
import { ScenePanel } from "./ScenePanel";
import { WorldPanel } from "./WorldPanel";
import { SessionLog } from "./components";

/**
 * Play mode (PLANNING.md Phase 3.3): the DM's dashboard while a session runs. The party down the
 * left with quick actions that write to their sheets, the session log with a quick-note box, and
 * the table's clock. Everything done here is logged, so Wrap-up can build on it.
 */

export interface Member {
  character: StoredCharacter;
  sheet: CharacterSheet;
  here: boolean;
  playerName?: string;
}

export const COLORS = ["#a585ff", "#6fdcaa", "#ff9d5c", "#ffc966", "#7cc4ff", "#ff8fb1"];
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !/^(of|the|von|de)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export function PlayView({ session, campaign }: { session: StoredSession; campaign: StoredCampaign }) {
  const { t } = useTranslation();
  const canEdit = useCanEdit() && !session.readOnly;
  const characters = useCharacters(campaign.data.id);
  const players = usePlayers(campaign);
  const rules = useRules();
  const calculate = useMemo(() => (rules.status === "ready" ? createCalculator(rules.value) : null), [rules]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const stream = campaignStream(campaign);
  const s = session.data;

  const playerNames = new Map(players.status === "ready" ? players.docs.map((p) => [p.data.id, p.data.name]) : []);
  const attendance = s.attendance ?? [];
  const members: Member[] =
    characters.status === "ready" && calculate
      ? characters.docs.map((c) => ({
          character: c,
          sheet: calculate(c.data.build, c.data.state),
          // Without attendance taken, everyone counts as here.
          here: !attendance.length || !c.data.playerId || attendance.includes(c.data.playerId),
          ...(c.data.playerId && playerNames.get(c.data.playerId) ? { playerName: playerNames.get(c.data.playerId) } : {}),
        }))
      : [];
  const selected = members.find((m) => m.character.data.id === selectedId) ?? members.find((m) => m.here);
  const log = (type: string, data: Record<string, unknown>) => void logEvent(stream, type, { sessionId: s.id, ...data }).catch(() => {});

  // On a character's turn in a fight, their quick actions come up in the party rail.
  const turnCharacter = s.fight?.round ? s.fight.combatants.find((c) => c.id === s.fight?.turn)?.characterId : undefined;
  useEffect(() => {
    if (turnCharacter) setSelectedId(turnCharacter);
  }, [turnCharacter]);

  const toggleHere = (m: Member) => {
    const playerId = m.character.data.playerId;
    if (!playerId) return;
    const everyone = members.flatMap((x) => (x.character.data.playerId ? [x.character.data.playerId] : []));
    const current = attendance.length ? attendance : everyone;
    const next = current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId];
    void saveChanges(session, { attendance: [...new Set(next)] });
    log("session.attendance", { characterId: m.character.data.id, here: !m.here });
  };

  return (
    <div className="grid gap-4">
    <div className="flex flex-wrap items-start gap-4">
      <aside aria-label={t("play.party")} className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2.5 md:max-w-[19rem]">
        <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("play.partyCount", { here: members.filter((m) => m.here).length, count: members.length })}
        </h2>
        {characters.status === "ready" && members.length === 0 && <p className="text-sm text-faint">{t("play.noCharacters")}</p>}
        {members.map((m, i) => (
          <MemberFrame
            key={m.character.path}
            member={m}
            color={COLORS[i % COLORS.length]!}
            selected={selected?.character.data.id === m.character.data.id}
            onSelect={() => setSelectedId(m.character.data.id)}
          />
        ))}
        {selected && canEdit && (
          <QuickActions
            member={selected}
            onLog={log}
            onToggleHere={() => toggleHere(selected)}
            // An empty attendance means "not taken": someone always stays here.
            canToggleHere={!selected.here || members.filter((m) => m.here).length > 1}
          />
        )}
        <StashPanel campaign={campaign} sessionId={s.id} editable={canEdit} onLog={log} />
      </aside>

      <div className="flex min-w-0 flex-[999_1_32rem] flex-col gap-4">
        <FightPanel session={session} campaign={campaign} members={members.filter((m) => m.here)} editable={canEdit} onLog={log} />
        <ScenePanel campaign={campaign} editable={canEdit} onLog={log} />
        <PlanPanel session={session} campaign={campaign} editable={canEdit} onLog={log} />
        <QuestsPanel campaign={campaign} {...(campaign.data.partyLocationId ? { here: campaign.data.partyLocationId } : {})} editable={canEdit} onLog={log} />
        <EncountersPanel
          session={session}
          campaign={campaign}
          party={members.filter((m) => m.here)}
          {...(campaign.data.partyLocationId ? { here: campaign.data.partyLocationId } : {})}
          editable={canEdit}
          onLog={log}
        />
      </div>

      <aside aria-label={t("play.table")} className="flex min-w-0 flex-[1_1_18rem] flex-col gap-3 md:max-w-[24rem]">
        <MiniMap session={session} campaign={campaign} editable={canEdit} onLog={log} />
        <WorldPanel campaign={campaign} party={members.filter((m) => m.here)} editable={canEdit} onLog={log} stream={stream} />
        <TableClock session={session} onBreak={() => log("session.break", {})} canEdit={canEdit} />
        <section aria-labelledby="play-log">
          <Card className="grid gap-3">
            <h2 id="play-log" className="font-display text-xl text-ink">
              {t("sessions.log.title")}
            </h2>
            {canEdit && <QuickNote onNote={(text) => log("note", { text })} />}
            <SessionLog session={s} stream={stream} filters compact />
          </Card>
        </section>
      </aside>
    </div>
    <ActionBar {...(s.fight ? { fight: s.fight } : {})} editable={canEdit} onLog={log} />
    </div>
  );
}

function MemberFrame({ member, color, selected, onSelect }: { member: Member; color: string; selected: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  const summary = useCharacterSummary();
  const c = member.character.data;
  const state: CharacterState = c.state ?? {};
  const max = member.sheet.hitPoints.total;
  const hp = currentHitPoints(state, max);
  const pct = max ? Math.round((hp / max) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "grid w-full cursor-pointer gap-2 rounded-xl border p-3 text-left transition-colors",
        selected ? "border-arcane bg-raised shadow-glow-sm" : "border-line bg-surface hover:border-arcane/50",
        !member.here && "opacity-55",
      )}
    >
      <span className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full border-2 bg-night font-display text-base"
          style={{ borderColor: color, color }}
        >
          {initials(c.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold text-ink">{c.name}</span>
            {state.heroicInspiration && <Star className="size-3.5 shrink-0 fill-warning text-warning" aria-label={t("play.inspired")} />}
          </span>
          <span className="block truncate text-sm text-muted">
            {summary(c)}
            {member.playerName ? ` · ${member.playerName}` : ""}
          </span>
        </span>
        <span className="grid justify-items-end gap-0.5 text-xs text-muted">
          <span>
            {t("play.ac")} <b className="font-mono text-ink">{member.sheet.armorClass.total}</b>
          </span>
          <span title={t("sheet.passive")}>
            {t("play.pp")} <b className="font-mono text-ink">{member.sheet.passivePerception.total}</b>
          </span>
        </span>
      </span>
      <span className="flex items-center gap-2">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-night" aria-hidden>
          <span className={cn("block h-full rounded-full", pct > 50 ? "bg-success" : pct > 25 ? "bg-warning" : "bg-danger")} style={{ width: `${pct}%` }} />
        </span>
        <span className="font-mono text-sm text-ink" aria-label={t("play.hp", { hp, max })}>
          {hp}/{max}
          {state.tempHitPoints ? <span className="text-arcane-ink"> +{state.tempHitPoints}</span> : null}
        </span>
      </span>
      {(state.conditions?.length || state.concentration || state.exhaustion || hp === 0 || !member.here) && (
        <span className="flex flex-wrap gap-1">
          {!member.here && <Badge>{t("play.away")}</Badge>}
          {hp === 0 && <Badge tone="danger">{t("play.dying")}</Badge>}
          {state.exhaustion ? <Badge tone="warning">{t("sheet.exhaustionLevel", { level: state.exhaustion })}</Badge> : null}
          {(state.conditions ?? []).map((cond) => (
            <Badge key={cond} tone="danger">
              {cond}
            </Badge>
          ))}
          {state.concentration && <Badge tone="arcane">{t("play.concentrating", { spell: state.concentration })}</Badge>}
        </span>
      )}
    </button>
  );
}

function QuickActions({
  member,
  onLog,
  onToggleHere,
  canToggleHere,
}: {
  member: Member;
  onLog: (type: string, data: Record<string, unknown>) => void;
  onToggleHere: () => void;
  canToggleHere: boolean;
}) {
  const { t } = useTranslation();
  const c = member.character.data;
  const state = c.state ?? {};
  const max = member.sheet.hitPoints.total;
  const [amount, setAmount] = useState("");
  const [spell, setSpell] = useState("");
  const [showConditions, setShowConditions] = useState(false);
  const n = Math.max(0, Number.parseInt(amount, 10) || 0);
  const who = { characterId: c.id };

  const hitPoints = (kind: "damage" | "heal" | "temp") => {
    const before = currentHitPoints(state, max);
    const next = changeHitPoints(state, max, kind, n);
    void updateState(member.character, (s) => changeHitPoints(s, max, kind, n));
    onLog("character.hp", { ...who, kind, amount: n, hp: currentHitPoints(next, max), before });
    setAmount("");
  };

  return (
    <section aria-label={t("play.quickActions", { name: c.name })}>
    <Card className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="truncate font-display text-lg text-ink">{c.name}</h3>
        <Link
          to="/characters/$characterId"
          params={{ characterId: c.id }}
          className="inline-flex items-center gap-1 text-sm text-arcane-ink hover:underline [&_svg]:size-3.5"
        >
          {t("play.sheet")}
          <ExternalLink aria-hidden />
        </Link>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <TextField className="w-24" label={t("sheet.amount")} type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Button size="sm" variant="danger" disabled={!n} onClick={() => hitPoints("damage")}>
          <Swords />
          {t("sheet.damageButton")}
        </Button>
        <Button size="sm" disabled={!n} onClick={() => hitPoints("heal")}>
          <HeartPulse />
          {t("sheet.heal")}
        </Button>
        <Button size="sm" variant="ghost" disabled={!n} onClick={() => hitPoints("temp")}>
          <Shield />
          {t("sheet.addTemp")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          aria-pressed={Boolean(state.heroicInspiration)}
          onClick={() => {
            const on = !state.heroicInspiration;
            void updateState(member.character, (s) => ({ ...s, heroicInspiration: on }));
            onLog("character.inspiration", { ...who, on });
          }}
        >
          <Star />
          {state.heroicInspiration ? t("play.useInspiration") : t("play.giveInspiration")}
        </Button>
        <Button size="sm" aria-expanded={showConditions} onClick={() => setShowConditions((v) => !v)}>
          {t("sheet.conditions")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onToggleHere} disabled={!c.playerId || !canToggleHere}>
          {member.here ? t("play.markAway") : t("play.markHere")}
        </Button>
      </div>
      {showConditions && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("sheet.conditions")}>
          {CONDITIONS.map((name) => {
            const on = (state.conditions ?? []).includes(name);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  void updateState(member.character, (s) => toggleCondition(s, name));
                  onLog("character.condition", { ...who, condition: name, on: !on });
                }}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-0.5 text-sm",
                  on ? "border-warning/60 bg-warning/15 text-warning" : "border-line text-muted hover:border-arcane/50 hover:text-ink",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
      <TableRollForm name={c.name} onLog={(roll) => onLog("roll", tableRoll({ ...roll, characterId: c.id }))} />
      {state.concentration ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-raised px-3 py-2 text-sm">
          <span>
            <Sparkles className="mr-1 inline size-4 text-arcane" aria-hidden />
            {t("play.concentrating", { spell: state.concentration })}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void updateState(member.character, (s) => ({ ...s, concentration: undefined }));
              onLog("character.concentration", { ...who, spell: state.concentration, on: false });
            }}
          >
            {t("play.endConcentration")}
          </Button>
        </div>
      ) : (
        <form
          className="flex items-end gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const name = spell.trim();
            if (!name) return;
            void updateState(member.character, (s) => ({ ...s, concentration: name }));
            onLog("character.concentration", { ...who, spell: name, on: true });
            setSpell("");
          }}
        >
          <TextField className="flex-1" label={t("play.concentration")} placeholder="Bless" value={spell} onChange={(e) => setSpell(e.target.value)} />
          <Button size="sm" type="submit" disabled={!spell.trim()}>
            {t("play.startConcentration")}
          </Button>
        </form>
      )}
    </Card>
    </section>
  );
}

/** A roll made with real dice at the table, for the log: what it was for, its total, a natural 20 or 1. */
function TableRollForm({ name, onLog }: { name: string; onLog: (roll: { total: number; label: string; natural?: 20 | 1 }) => void }) {
  const { t } = useTranslation();
  const [what, setWhat] = useState("");
  const [total, setTotal] = useState("");
  const [natural, setNatural] = useState("");
  const valid = what.trim() && /^\s*-?\d+\s*$/.test(total);
  return (
    <form
      className="grid gap-2 rounded-md border border-line px-3 py-2"
      aria-label={t("play.tableRoll", { name })}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!valid) return;
        onLog({ total: Number(total), label: `${name}: ${what.trim()}`, ...(natural ? { natural: Number(natural) as 20 | 1 } : {}) });
        setWhat("");
        setTotal("");
        setNatural("");
      }}
    >
      <span className="text-sm font-bold text-muted">{t("play.tableRollTitle")}</span>
      <div className="flex flex-wrap items-end gap-2">
        <TextField className="min-w-28 flex-1" label={t("play.rollFor")} placeholder={t("play.rollForPlaceholder")} value={what} onChange={(e) => setWhat(e.target.value)} />
        <TextField className="w-20" label={t("play.rollTotal")} type="number" value={total} onChange={(e) => setTotal(e.target.value)} />
        <Select
          className="w-28"
          label={t("play.rollNatural")}
          value={natural}
          onChange={(e) => setNatural(e.target.value)}
          options={[
            { value: "", label: t("play.naturalNone") },
            { value: "20", label: t("dice.natural20") },
            { value: "1", label: t("dice.natural1") },
          ]}
        />
        <Button size="sm" type="submit" disabled={!valid}>
          {t("play.logRoll")}
        </Button>
      </div>
    </form>
  );
}

function QuickNote({ onNote }: { onNote: (text: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  usePlayAction("note", () => focusIn("play-note", "input"));
  return (
    <form
      id="play-note"
      className="flex items-end gap-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        onNote(text.trim());
        setText("");
      }}
    >
      <TextField className="flex-1" label={t("play.note")} placeholder={t("play.notePlaceholder")} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" disabled={!text.trim()}>
        {t("play.addNote")}
      </Button>
    </form>
  );
}

/** How long the table has been playing, and the table's own actions. */
function TableClock({ session, onBreak, canEdit }: { session: StoredSession; onBreak: () => void; canEdit: boolean }) {
  const { t } = useTranslation();
  const dice = useDice();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const started = session.data.startedAt ? Date.parse(session.data.startedAt) : now;
  const minutes = Math.max(0, Math.floor((now - started) / 60_000));
  return (
    <Card className="grid gap-3">
      <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("play.table")}</h2>
      <p className="font-mono text-3xl text-ink" aria-label={t("play.playedFor", { hours: Math.floor(minutes / 60), minutes: minutes % 60 })}>
        {Math.floor(minutes / 60)}:{String(minutes % 60).padStart(2, "0")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => dice.setOpen(true)}>
          <Dices />
          {t("dice.open")}
        </Button>
        {canEdit && (
          <Button size="sm" variant="ghost" onClick={onBreak}>
            <Coffee />
            {t("play.break")}
          </Button>
        )}
      </div>
    </Card>
  );
}
