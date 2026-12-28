import { Badge, Button, Card, Select, TextField, cn } from "@waystone/ui";
import { Dices, HeartPulse, Plus, Shield, Skull, Swords, X } from "lucide-react";
import { type FormEvent, type MouseEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { CONDITIONS, changeHitPoints, currentHitPoints, deathSave, dyingState, toggleCondition, updateState } from "../../data/characterState";
import { type Encounter, useEncounters } from "../../data/encounters";
import {
  type Combatant,
  type CreatureStats,
  type Fight,
  beginFight,
  changeCreatureHp,
  concentrationDc,
  creatureCombatant,
  creatureStats,
  fightXp,
  nextTurn,
  turnOrder,
  updateCombatant,
  updateFight,
} from "../../data/fights";
import { saveChanges } from "../../data/save";
import type { StoredSession } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { roll } from "../../dice/dice";
import { useDice } from "../../dice/DiceTray";
import { DifficultyBadge, useRating } from "../encounters/components";
import { useMonsters } from "../npcs/components";
import { COLORS, type Member, initials } from "./PlayView";

/**
 * The combat tracker (PLANNING.md Phase 3.8): initiative, then rounds and turns. Creatures' Hit
 * Points and conditions are kept with the fight; characters' go to their sheets. Every change is
 * logged, and the fight's end records its XP.
 */

type Log = (type: string, data: Record<string, unknown>) => void;

interface Props {
  session: StoredSession;
  campaign: StoredCampaign;
  members: Member[];
  editable: boolean;
  onLog: Log;
}

/** A d20 + bonus, rolled without showing it: monsters' initiative. */
export const silentD20 = (bonus: number) => roll(`1d20${bonus < 0 ? "-" : "+"}${Math.abs(bonus)}`).total;

export function FightPanel(props: Props) {
  const fight = props.session.data.fight;
  if (!fight) return null;
  return fight.round === 0 ? <InitiativeStep {...props} fight={fight} /> : <RunningFight {...props} fight={fight} />;
}

function useFightContext(campaign: StoredCampaign, fight: Fight) {
  const rating = useRating(campaign);
  const encounters = useEncounters(campaign.data.id);
  const encounter = encounters.status === "ready" ? encounters.docs.find((e) => e.data.id === fight.encounterId) : undefined;
  const stats = (c: Pick<Combatant, "monster" | "npcId">): CreatureStats => creatureStats(c, rating.monsters, rating.npcs);
  return { rating, encounter, stats };
}

function InitiativeStep({ session, campaign, members, editable, onLog, fight }: Props & { fight: Fight }) {
  const { t } = useTranslation();
  const dice = useDice();
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(fight.combatants.map((c) => [c.id, c.initiative !== undefined ? String(c.initiative) : ""])),
  );
  const value = (c: Combatant) => draft[c.id] ?? (c.initiative !== undefined ? String(c.initiative) : "");
  const ready = fight.combatants.length > 0 && fight.combatants.every((c) => /^-?\d+$/.test(value(c).trim()));
  const member = (c: Combatant) => members.find((m) => m.character.data.id === c.characterId);

  const begin = () => {
    void updateFight(session, (f) => f && beginFight({ ...f, combatants: f.combatants.map((c) => ({ ...c, initiative: Number(value(c)) })) }));
    onLog("fight.round", { name: fight.name, round: 1 });
  };

  return (
    <section aria-labelledby="fight-title">
      <Card className="grid gap-4 border-warning/60">
        <FightHeading fight={fight} campaign={campaign} title={t("fight.rollInitiative")} />
        <ul className="grid gap-2">
          {fight.combatants.map((c) => {
            const m = member(c);
            return (
              <li key={c.id} className="flex flex-wrap items-end gap-2 rounded-md bg-raised px-3 py-2">
                <span className="min-w-0 flex-1 pb-2 font-bold text-ink">{c.name}</span>
                <TextField
                  className="w-24"
                  label={t("fight.initiativeOf", { name: c.name })}
                  type="number"
                  value={value(c)}
                  onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                  disabled={!editable}
                />
                {m && editable && (
                  <Button
                    size="sm"
                    onClick={(e: MouseEvent) => {
                      const r = dice.rollD20(m.sheet.initiative.total, { label: t("fight.initiativeRoll", { name: c.name }), characterId: m.character.data.id, event: e });
                      if (r) setDraft((d) => ({ ...d, [c.id]: String(r.total) }));
                    }}
                  >
                    <Dices />
                    {t("fight.rollFor", { name: c.name })}
                  </Button>
                )}
                {editable && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t("fight.remove", { name: c.name })}
                    onClick={() => void updateFight(session, (f) => f && updateCombatant(f, c.id, () => null))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {editable && <AddToFight session={session} campaign={campaign} fight={fight} members={members} />}
        {editable && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                void updateFight(session, () => null);
                onLog("fight.cancelled", { name: fight.name });
              }}
            >
              {t("fight.cancel")}
            </Button>
            <Button variant="primary" disabled={!ready} onClick={begin}>
              <Swords />
              {t("fight.begin")}
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}

function FightHeading({ fight, campaign, title, actions }: { fight: Fight; campaign: StoredCampaign; title: string; actions?: ReactNode }) {
  const { encounter, rating } = useFightContext(campaign, fight);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="flex items-center gap-2 text-sm text-warning">
          {fight.name}
          {encounter && <DifficultyBadge difficulty={rating.rate(encounter.data).difficulty} />}
        </p>
        <h2 id="fight-title" className="font-display text-2xl text-ink">
          {title}
        </h2>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Add a creature from the compendium or the world's NPCs, or a party member not in it yet. */
function AddToFight({ session, campaign, fight, members }: { session: StoredSession; campaign: StoredCampaign; fight: Fight; members: Member[] }) {
  const { t } = useTranslation();
  const monsters = useMonsters();
  const { rating, stats } = useFightContext(campaign, fight);
  const [adding, setAdding] = useState("");
  const inFight = new Set(fight.combatants.flatMap((c) => (c.characterId ? [c.characterId] : [])));
  const npcs = [...rating.npcs.values()].filter((n) => n.stats);

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!adding) return;
    const [kind, value] = adding.split("|") as ["c" | "m" | "n", string];
    let combatant: Combatant;
    if (kind === "c") {
      const m = members.find((x) => x.character.data.id === value)!;
      combatant = { id: crypto.randomUUID().slice(0, 10), characterId: value, name: m.character.data.name, ...(fight.round > 0 ? { initiative: silentD20(m.sheet.initiative.total) } : {}) };
    } else {
      const source = kind === "m" ? { monster: value } : { npcId: value };
      const s = stats(source);
      const base = kind === "m" ? (rating.monsters.get(value)?.name ?? value) : (rating.npcs.get(value)?.name ?? "?");
      const same = fight.combatants.filter((c) => c.name === base || c.name.startsWith(`${base} `)).length;
      combatant = creatureCombatant(source, same ? `${base} ${same + 1}` : base, s, silentD20(s.initiative));
    }
    void updateFight(session, (f) => f && { ...f, combatants: [...f.combatants, combatant] });
    setAdding("");
  };

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
      <Select
        className="min-w-64 flex-1"
        label={t("fight.add")}
        value={adding}
        onChange={(e) => setAdding(e.target.value)}
        options={[
          { value: "", label: t("builder.choose") },
          ...members.filter((m) => !inFight.has(m.character.data.id)).map((m) => ({ value: `c|${m.character.data.id}`, label: m.character.data.name })),
          ...npcs.map((n) => ({ value: `n|${n.id}`, label: t("encounters.npcOption", { name: n.name }) })),
          ...monsters.map((m) => ({ value: `m|${m.key}`, label: t("encounters.monsterOption", { name: m.name, cr: m.challenge.rating ?? "?" }) })),
        ]}
      />
      <Button type="submit" disabled={!adding}>
        <Plus />
        {t("fight.addButton")}
      </Button>
    </form>
  );
}

function RunningFight({ session, campaign, members, editable, onLog, fight }: Props & { fight: Fight }) {
  const { t } = useTranslation();
  const { rating, encounter, stats } = useFightContext(campaign, fight);
  const [viewing, setViewing] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const order = turnOrder(fight);
  const current = order.find((c) => c.id === fight.turn) ?? order[0];
  const shown = order.find((c) => c.id === viewing) ?? current;
  const member = (c: Combatant) => members.find((m) => m.character.data.id === c.characterId);
  const color = (c: Combatant) => {
    const i = members.findIndex((m) => m.character.data.id === c.characterId);
    return i >= 0 ? COLORS[i % COLORS.length]! : "var(--color-danger)";
  };
  const hp = (c: Combatant) => {
    const m = member(c);
    if (m) return { hp: currentHitPoints(m.character.data.state, m.sheet.hitPoints.total), max: m.sheet.hitPoints.total };
    return { hp: c.hitPoints ?? c.maxHitPoints ?? 0, max: c.maxHitPoints ?? c.hitPoints ?? 0 };
  };

  const next = () => {
    const moved = nextTurn(fight);
    void updateFight(session, (f) => f && nextTurn(f));
    if (moved.round > fight.round) onLog("fight.round", { name: fight.name, round: moved.round });
    setViewing(null);
  };

  return (
    <section aria-labelledby="fight-title">
      <Card className="grid gap-4 border-warning/60">
        <FightHeading
          fight={fight}
          campaign={campaign}
          title={t("fight.round", { round: fight.round })}
          actions={
            editable && (
              <>
                <Button variant="primary" onClick={next}>
                  {t("fight.nextTurn")}
                </Button>
                <Button variant="danger" onClick={() => setEnding(true)} aria-expanded={ending}>
                  {t("fight.end")}
                </Button>
              </>
            )
          }
        />
        {ending && (
          <EndFight
            fight={fight}
            xp={(won) => fightXp(fight, rating.monsters, rating.npcs, won)}
            onCancel={() => setEnding(false)}
            onEnd={(won) => {
              const xp = fightXp(fight, rating.monsters, rating.npcs, won);
              onLog("fight.ended", { name: fight.name, ...(fight.encounterId ? { encounterId: fight.encounterId } : {}), rounds: fight.round, xp, outcome: won ? "won" : "ended" });
              if (won && encounter) void saveChanges(encounter, { status: "done" } as Partial<Encounter>);
              void updateFight(session, () => null);
            }}
          />
        )}

        <ol aria-label={t("fight.order")} className="flex gap-2 overflow-x-auto pb-1">
          {order.map((c) => {
            const { hp: now, max } = hp(c);
            const pct = max ? Math.round((now / max) * 100) : 0;
            const isTurn = c.id === current?.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setViewing(c.id)}
                  aria-pressed={c.id === shown?.id}
                  aria-current={isTurn ? "step" : undefined}
                  aria-label={t(isTurn ? "fight.tokenTurn" : "fight.token", { name: c.name, initiative: c.initiative ?? "–" })}
                  className={cn(
                    "grid w-22 cursor-pointer justify-items-center gap-1 rounded-lg border px-2 py-2",
                    isTurn ? "border-warning bg-raised" : c.id === shown?.id ? "border-arcane bg-raised" : "border-line bg-night",
                    c.defeated && "opacity-45",
                  )}
                >
                  <span className="font-mono text-xs text-faint">{c.initiative ?? "–"}</span>
                  <span aria-hidden className="grid size-9 place-items-center rounded-full border-2 bg-surface text-sm" style={{ borderColor: color(c), color: color(c) }}>
                    {c.defeated ? <Skull className="size-4" /> : initials(c.name) || "?"}
                  </span>
                  <span className="max-w-20 truncate text-xs text-ink">{c.name}</span>
                  <span className="h-1.5 w-16 overflow-hidden rounded-full bg-night" aria-hidden>
                    <span className={cn("block h-full", pct > 50 ? "bg-success" : pct > 25 ? "bg-warning" : "bg-danger")} style={{ width: `${pct}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="flex flex-wrap gap-4">
          {shown && (
            <CombatantCard
              key={shown.id}
              combatant={shown}
              isTurn={shown.id === current?.id}
              member={member(shown)}
              stats={shown.characterId ? undefined : stats(shown)}
              session={session}
              editable={editable}
              onLog={onLog}
            />
          )}
          <KeepAnEye order={order} members={members} stats={stats} />
        </div>
        {editable && <AddToFight session={session} campaign={campaign} fight={fight} members={members} />}
      </Card>
    </section>
  );
}

function EndFight({ fight, xp, onCancel, onEnd }: { fight: Fight; xp: (won: boolean) => number; onCancel: () => void; onEnd: (won: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t("fight.howEnded")} className="grid gap-2 rounded-lg border border-danger/50 bg-night p-3">
      <p className="text-ink">{t("fight.howEnded")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => onEnd(true)}>
          {t("fight.won", { xp: xp(true).toLocaleString() })}
        </Button>
        <Button onClick={() => onEnd(false)}>{t("fight.endedOther", { xp: xp(false).toLocaleString() })}</Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
      <p className="text-sm text-faint">{t("fight.endHint", { count: fight.round })}</p>
    </div>
  );
}

function CombatantCard({
  combatant: c,
  isTurn,
  member,
  stats,
  session,
  editable,
  onLog,
}: {
  combatant: Combatant;
  isTurn: boolean;
  member?: Member;
  stats?: CreatureStats;
  session: StoredSession;
  editable: boolean;
  onLog: Log;
}) {
  const { t } = useTranslation();
  const dice = useDice();
  const [amount, setAmount] = useState("");
  const [notice, setNotice] = useState("");
  const [showConditions, setShowConditions] = useState(false);
  const [spell, setSpell] = useState("");
  const n = Math.max(0, Number.parseInt(amount, 10) || 0);
  const state = member?.character.data.state ?? {};
  const max = member ? member.sheet.hitPoints.total : (c.maxHitPoints ?? c.hitPoints ?? 0);
  const hp = member ? currentHitPoints(state, max) : (c.hitPoints ?? max);
  const temp = member ? state.tempHitPoints : c.tempHitPoints;
  const ac = member ? member.sheet.armorClass.total : c.armorClass;
  const conditions = (member ? state.conditions : c.conditions) ?? [];
  const concentration = member ? state.concentration : c.concentration;
  const change = (fn: (x: Combatant) => Combatant) => void updateFight(session, (f) => f && updateCombatant(f, c.id, fn));

  const hitPoints = (kind: "damage" | "heal" | "temp") => {
    if (member) {
      const next = changeHitPoints(state, max, kind, n);
      void updateState(member.character, (s) => changeHitPoints(s, max, kind, n));
      onLog("character.hp", { characterId: member.character.data.id, kind, amount: n, hp: currentHitPoints(next, max), before: hp });
    } else {
      const next = changeCreatureHp(c, kind, n);
      change((x) => changeCreatureHp(x, kind, n));
      onLog("fight.hp", { name: c.name, kind, amount: n, hp: next.hitPoints ?? 0, before: hp });
      if (next.defeated && !c.defeated) onLog("fight.defeated", { name: c.name });
    }
    setNotice(kind === "damage" && concentration && n > 0 ? t("fight.concentrationSave", { name: c.name, spell: concentration, dc: concentrationDc(n) }) : "");
    setAmount("");
  };

  const toggle = (name: string) => {
    const on = conditions.includes(name);
    if (member) {
      void updateState(member.character, (s) => toggleCondition(s, name));
      onLog("character.condition", { characterId: member.character.data.id, condition: name, on: !on });
    } else {
      change((x) => ({ ...x, conditions: on ? (x.conditions ?? []).filter((y) => y !== name) : [...(x.conditions ?? []), name] }));
      onLog("fight.condition", { name: c.name, condition: name, on: !on });
    }
  };

  const setConcentration = (value: string | undefined) => {
    if (member) {
      void updateState(member.character, (s) => ({ ...s, concentration: value }));
      onLog("character.concentration", { characterId: member.character.data.id, spell: value ?? concentration, on: Boolean(value) });
    } else {
      change(({ concentration: _, ...x }) => (value ? { ...x, concentration: value } : x));
    }
  };

  return (
    <section aria-label={t("fight.card", { name: c.name })} className="grid min-w-0 flex-[2_1_20rem] content-start gap-3 rounded-lg bg-raised p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-xl text-ink">{isTurn ? t("fight.turnOf", { name: c.name }) : c.name}</h3>
        <span className="text-sm text-muted">
          {ac !== undefined && `${t("play.ac")} ${ac} · `}
          <span aria-label={t("play.hp", { hp, max })}>
            {t("fight.hp")} {hp}/{max}
            {temp ? ` +${temp}` : ""}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {c.defeated && <Badge tone="danger">{t("fight.defeated")}</Badge>}
        {conditions.map((x) => (
          <Badge key={x} tone="danger">
            {x}
          </Badge>
        ))}
        {concentration && <Badge tone="arcane">{t("play.concentrating", { spell: concentration })}</Badge>}
      </div>

      {stats && stats.actions.length > 0 && (
        <ul className="grid gap-1.5" aria-label={t("fight.actions")}>
          {stats.actions.map((a, i) => (
            <li key={`${a.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded-md bg-surface px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <b className="text-ink">{a.kind ? `${a.name} (${t(`fight.kinds.${a.kind}`)})` : a.name}.</b> <span className="line-clamp-2 text-muted">{a.text}</span>
              </span>
              {a.attack !== undefined && (
                <Button size="sm" onClick={(e: MouseEvent) => dice.rollD20(a.attack!, { label: t("fight.attackRoll", { name: c.name, action: a.name }), event: e })}>
                  {t("fight.toHit", { bonus: a.attack >= 0 ? `+${a.attack}` : a.attack })}
                </Button>
              )}
              {a.damage && (
                <Button size="sm" variant="ghost" onClick={() => dice.roll(a.damage!, { label: t("fight.damageRoll", { name: c.name, action: a.name }) })}>
                  {a.damage}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {member && hp === 0 && <DeathSaves member={member} editable={editable} onLog={onLog} />}
      {member && hp > 0 && isTurn && <p className="text-sm text-muted">{t("fight.playerTurn")}</p>}

      {editable && (
        <>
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
          {notice && (
            <p role="status" className="rounded-md border border-arcane/50 bg-surface px-3 py-2 text-sm text-ink">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" aria-expanded={showConditions} onClick={() => setShowConditions((v) => !v)}>
              {t("sheet.conditions")}
            </Button>
            {!member && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  change(({ defeated: _, ...x }) => (c.defeated ? x : { ...x, defeated: true }));
                  if (!c.defeated) onLog("fight.defeated", { name: c.name });
                }}
              >
                {c.defeated ? t("fight.backIn") : t("fight.takeOut")}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => void updateFight(session, (f) => f && updateCombatant(f, c.id, () => null))}>
              {t("fight.removeShort")}
            </Button>
          </div>
          {showConditions && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("sheet.conditions")}>
              {CONDITIONS.map((name) => {
                const on = conditions.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(name)}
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
          {concentration ? (
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setConcentration(undefined)}>
              {t("play.endConcentration")}
            </Button>
          ) : (
            <form
              className="flex items-end gap-2"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (spell.trim()) setConcentration(spell.trim());
                setSpell("");
              }}
            >
              <TextField className="flex-1" label={t("play.concentration")} placeholder="Bless" value={spell} onChange={(e) => setSpell(e.target.value)} />
              <Button size="sm" type="submit" disabled={!spell.trim()}>
                {t("play.startConcentration")}
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function DeathSaves({ member, editable, onLog }: { member: Member; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const dice = useDice();
  const c = member.character.data;
  const saves = c.state?.deathSaves ?? {};
  const where = dyingState(c.state);
  const record = (result: "success" | "failure" | "natural1" | "natural20") => {
    const next = deathSave(c.state ?? {}, result);
    void updateState(member.character, (s) => deathSave(s, result));
    onLog("character.deathSave", { characterId: c.id, result, successes: next.deathSaves?.successes ?? 0, failures: next.deathSaves?.failures ?? 0 });
  };
  const pips = (count: number, tone: string, label: string) => (
    <span className="inline-flex items-center gap-1" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className={cn("size-3 rounded-full border", i < count ? tone : "border-line")} />
      ))}
    </span>
  );
  return (
    <div role="group" aria-label={t("fight.deathSaves")} className="grid gap-2 rounded-md border border-danger/50 bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <b className="text-ink">{t("fight.deathSaves")}</b>
        {pips(saves.successes ?? 0, "border-success bg-success", t("fight.successes", { count: saves.successes ?? 0 }))}
        {pips(saves.failures ?? 0, "border-danger bg-danger", t("fight.failures", { count: saves.failures ?? 0 }))}
        {where === "stable" && <Badge tone="success">{t("fight.stable")}</Badge>}
        {where === "dead" && <Badge tone="danger">{t("fight.dead")}</Badge>}
      </div>
      {editable && where === "rolling" && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={(e: MouseEvent) => {
              const r = dice.rollD20(0, { label: t("fight.deathSaveRoll", { name: c.name }), characterId: c.id, event: e });
              if (!r) return;
              record(r.natural === 20 ? "natural20" : r.natural === 1 ? "natural1" : r.total >= 10 ? "success" : "failure");
            }}
          >
            <Dices />
            {t("fight.rollDeathSave")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => record("success")}>
            {t("fight.success")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => record("failure")}>
            {t("fight.failure")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What's easy to forget: who's concentrating, who's dying, and the creatures' traits. */
function KeepAnEye({ order, members, stats }: { order: Combatant[]; members: Member[]; stats: (c: Pick<Combatant, "monster" | "npcId">) => CreatureStats }) {
  const { t } = useTranslation();
  const notes: { key: string; who: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const c of order) {
    if (c.defeated) continue;
    const m = members.find((x) => x.character.data.id === c.characterId);
    const concentration = m ? m.character.data.state?.concentration : c.concentration;
    if (concentration) notes.push({ key: `${c.id}-c`, who: c.name, text: t("fight.eyeConcentration", { spell: concentration }) });
    if (m && currentHitPoints(m.character.data.state, m.sheet.hitPoints.total) === 0) notes.push({ key: `${c.id}-d`, who: c.name, text: t("fight.eyeDying") });
    const kind = c.monster ?? c.npcId;
    if (!m && kind && !seen.has(kind)) {
      seen.add(kind);
      const base = c.name.replace(/ (?:[A-Z]{1,2}|\d+)$/, "");
      for (const trait of stats(c).traits) notes.push({ key: `${kind}-${trait.name}`, who: base, text: `${trait.name}: ${trait.text}` });
    }
  }
  return (
    <div className="grid min-w-0 flex-[1_1_14rem] content-start gap-2">
      <h3 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("fight.keepAnEye")}</h3>
      {notes.length === 0 && <p className="text-sm text-faint">{t("fight.nothingToWatch")}</p>}
      {notes.map((n) => (
        <p key={n.key} className="line-clamp-3 rounded-md bg-raised px-3 py-2 text-sm">
          <b className="text-ink">{n.who}</b> <span className="text-muted">{n.text}</span>
        </p>
      ))}
      <p className="text-xs text-faint">{t("fight.hiddenFromPlayers")}</p>
    </div>
  );
}
