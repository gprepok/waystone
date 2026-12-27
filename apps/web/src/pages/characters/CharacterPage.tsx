import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { CharacterState, SkillId } from "@waystone/schema";
import { Badge, Button, Card, TextField, cn, playMoment } from "@waystone/ui";
import { ABILITIES, type CharacterSheet, SKILLS, type Value } from "@waystone/system-dnd5e-2024";
import { ArrowUpCircle, Hammer, HeartPulse, Shield, Sparkles, Trash2, UserRound } from "lucide-react";
import { type MouseEvent, type ReactNode, createContext, useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { RulesText } from "../../content/views/parts";
import { damageDice } from "../../dice/dice";
import { campaignStream, useDice } from "../../dice/DiceTray";
import { type StoredCharacter, trashCharacter } from "../../data/characters";
import { deleteErrorText } from "../../data/deleteErrors";
import { saveChanges } from "../../data/save";
import { useCanEdit } from "../../library";
import { StorageError } from "../../storage";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, Section, VisibilityBadge } from "../common";
import { IssueList, KEY_NAMES, rememberNames, signed, useExplain, useLabels } from "./builder/parts";
import { useCharacterSummary } from "./components";
import { MentionLink, MentionedIn } from "../mentions";
import { usePlayerNames } from "./players";
import { type CharacterContext, useCharacter } from "./useCharacter";

const route = getRouteApi("/characters/$characterId");

export function CharacterPage() {
  const { characterId } = route.useParams();
  const context = useCharacter(characterId);
  const { t } = useTranslation();
  if (context.status === "loading") return <CardGridSkeleton count={2} />;
  if (context.status === "error") return <LoadError error={context.error instanceof StorageError ? context.error : new StorageError("storage_error", context.error.message)} />;
  if (context.status === "missing") return <EmptyState icon={<UserRound />} title={t("characters.title")} body={t("characters.notFound")} />;
  return <Sheet context={context} />;
}

/** Rolls from this sheet: d20 tests and damage, logged to the character's campaign. */
interface SheetRolls {
  test: (bonus: number, what: string) => (e: MouseEvent<HTMLElement>) => void;
  damage: (expression: string, what: string) => (e: MouseEvent<HTMLElement>) => void;
}
const SheetRollsContext = createContext<SheetRolls | null>(null);

/**
 * A number with the explanation of its parts on hover/focus (and for screen readers). With
 * `roll`, it is a button that rolls it (Shift-click: Advantage, Alt-click: Disadvantage).
 */
function Explained({
  value,
  children,
  className,
  roll,
}: {
  value: Value;
  children?: ReactNode;
  className?: string;
  roll?: { what: string; damage?: string };
}) {
  const { t } = useTranslation();
  const explain = useExplain();
  const rolls = useContext(SheetRollsContext);
  const content = (
    <>
      {children ?? value.total}
      <span className="sr-only"> ({explain(value)})</span>
    </>
  );
  if (!roll || !rolls) {
    return (
      <span className={className} title={explain(value)}>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cn("cursor-pointer rounded-sm underline decoration-arcane/40 decoration-dotted underline-offset-4 hover:text-arcane-ink hover:decoration-arcane", className)}
      title={`${explain(value)} · ${t(roll.damage ? "sheet.rollDamageHint" : "sheet.rollHint")}`}
      aria-label={t("sheet.rollLabel", { what: roll.what })}
      onClick={roll.damage ? rolls.damage(roll.damage, roll.what) : rolls.test(value.total, roll.what)}
    >
      {content}
    </button>
  );
}

function Sheet({ context }: { context: Extract<CharacterContext, { status: "ready" }> }) {
  const { t } = useTranslation();
  const dice = useDice();
  const name = context.character.data.name;
  const characterId = context.character.data.id;
  const stream = context.campaign ? campaignStream(context.campaign) : undefined;
  const rolls = useMemo<SheetRolls>(
    () => ({
      test: (bonus, what) => (e) =>
        dice.rollD20(bonus, { label: `${name}: ${what}`, characterId, origin: e.currentTarget, event: e, ...(stream ? { stream } : {}) }),
      damage: (expression, what) => (e) => dice.roll(expression, { label: `${name}: ${what}`, characterId, origin: e.currentTarget, ...(stream ? { stream } : {}) }),
    }),
    [dice, name, characterId, stream],
  );
  const labels = useLabels();
  const navigate = useNavigate();
  const summary = useCharacterSummary();
  const canEdit = useCanEdit() && !context.character.readOnly;
  const [deleting, setDeleting] = useState(false);
  rememberNames(context.rules);
  const c = context.character.data;
  const sheet = context.calculate(c.build, c.state);
  const playerName = context.campaign ? <PlayerName campaign={context.campaign} id={c.playerId} /> : null;

  return (
    <SheetRollsContext.Provider value={rolls}>
    <article className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <Link to="/characters" className="w-fit text-sm text-muted hover:text-arcane-ink">
            {t("characters.title")}
          </Link>
          <h1 className="text-4xl break-words text-ink">{c.name}</h1>
          <p className="text-lg text-muted">
            {summary(c)}
            {c.details?.alignment && ` · ${c.details.alignment}`}
          </p>
          {playerName}
          <div>
            <VisibilityBadge visibility={c.visibility} />
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setDeleting(true)}>
              <Trash2 />
              {t("common.delete")}
            </Button>
            <Link
              to="/characters/$characterId/build"
              params={{ characterId: c.id }}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-4 text-ink hover:bg-raised [&_svg]:size-4.5"
            >
              <Hammer />
              {t("characters.editBuild")}
            </Link>
            {sheet.level < 20 && (
              <Link
                to="/characters/$characterId/level-up"
                params={{ characterId: c.id }}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-linear-135 from-arcane-strong to-arcane-deep px-4 text-white shadow-glow [&_svg]:size-4.5"
              >
                <ArrowUpCircle />
                {t("characters.levelUp")}
              </Link>
            )}
          </div>
        )}
      </header>

      <IssueList issues={sheet.issues} />

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat icon={<Shield />} label={t("sheet.ac")} value={sheet.armorClass} />
        <Stat label={t("sheet.initiative")} value={sheet.initiative} signed roll={{ what: t("sheet.initiative") }} />
        <Stat label={t("sheet.speed")} value={sheet.speed} suffix={t("sheet.feet")} />
        <Stat label={t("sheet.proficiency")} value={{ total: sheet.proficiencyBonus, parts: [] }} signed />
        <Stat label={t("sheet.passive")} value={sheet.passivePerception} />
        <Card className="grid justify-items-center gap-0.5 py-3">
          <span className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("sheet.size")}</span>
          <span className="font-display text-xl text-ink">{sheet.size ?? "—"}</span>
        </Card>
      </div>

      <HitPoints character={context.character} sheet={sheet} editable={canEdit} />
      <Conditions character={context.character} editable={canEdit} />

      {sheet.resources.length > 0 && (
        <Section title={t("sheet.resources")}>
          <dl className="flex flex-wrap gap-2">
            {sheet.resources.map((r) => (
              <div key={`${r.class}:${r.name}`} className="grid min-w-28 justify-items-center rounded-lg border border-line bg-surface/70 px-3 py-2">
                <dt className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{r.name}</dt>
                <dd className="font-mono text-lg text-ink">{r.value}</dd>
                {new Set(sheet.resources.map((x) => x.class)).size > 1 && (
                  <dd className="text-xs text-faint">{KEY_NAMES.get(r.class)}</dd>
                )}
              </div>
            ))}
          </dl>
        </Section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          <Section title={t("sheet.abilities")}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
              {ABILITIES.map((a) => {
                const line = sheet.abilities[a];
                return (
                  <Card key={a} className="grid justify-items-center gap-0.5 py-3">
                    <span className="text-xs font-bold tracking-[0.1em] text-arcane-ink uppercase">{labels.ability(a)}</span>
                    <Explained value={line.score} className="font-mono text-2xl text-ink" />
                    <span className="font-mono text-sm text-muted">
                      <Explained value={{ total: line.modifier, parts: [] }} roll={{ what: t("sheet.checkOf", { ability: labels.ability(a) }) }}>
                        {signed(line.modifier)}
                      </Explained>{" "}
                      · {t("sheet.save")}{" "}
                      <Explained value={line.save} className={line.saveProficient ? "text-arcane-ink" : undefined} roll={{ what: t("sheet.saveOf", { ability: labels.ability(a) }) }}>
                        {signed(line.save.total)}
                      </Explained>
                    </span>
                  </Card>
                );
              })}
            </div>
          </Section>
          <Section title={t("sheet.skills")}>
            <ul className="grid divide-y divide-line rounded-lg border border-line bg-surface/70">
              {SKILLS.map((s) => {
                const line = sheet.skills[s.id as SkillId];
                return (
                  <li key={s.id} className="flex items-center gap-2 px-3 py-1.5">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2.5 shrink-0 rounded-full border border-arcane/60",
                        line.proficiency === "proficient" && "bg-arcane",
                        line.proficiency === "expertise" && "bg-ember shadow-[0_0_6px] shadow-ember",
                      )}
                    />
                    <span className="flex-1 text-ink">
                      {labels.skill(s.id)} <span className="text-xs text-faint">({labels.abilityShort(s.ability)})</span>
                    </span>
                    <Explained value={line.bonus} className="font-mono text-ink" roll={{ what: labels.skill(s.id) }}>
                      {signed(line.bonus.total)}
                    </Explained>
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title={t("sheet.attacks")}>
            <div className="max-w-full overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left">
                <thead className="bg-raised/70 text-sm text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2">{t("sheet.weapon")}</th>
                    <th scope="col" className="px-3 py-2">{t("sheet.toHit")}</th>
                    <th scope="col" className="px-3 py-2">{t("sheet.damage")}</th>
                    <th scope="col" className="px-3 py-2">{t("sheet.notes")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.attacks.map((a, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-2 text-ink">{a.name}</td>
                      <td className="px-3 py-2 font-mono">
                        <Explained value={a.toHit} roll={{ what: t("sheet.attackWith", { weapon: a.name }) }}>
                          {signed(a.toHit.total)}
                        </Explained>
                      </td>
                      <td className="px-3 py-2">
                        {damageDice(a.damage) ? (
                          <Explained value={{ total: 0, parts: [] }} roll={{ what: t("sheet.damageWith", { weapon: a.name }), damage: damageDice(a.damage) }}>
                            {a.damage}
                          </Explained>
                        ) : (
                          a.damage
                        )}
                        {a.versatileDamage && <span className="text-muted"> ({t("sheet.twoHanded", { damage: a.versatileDamage })})</span>}
                      </td>
                      <td className="px-3 py-2 text-sm text-muted">
                        {[...a.properties, ...(a.mastery ? [t("sheet.mastery", { mastery: a.mastery })] : []), ...(a.proficient ? [] : [t("sheet.notProficient")])].join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {(sheet.spellcasting.length > 0 || (c.build.spells ?? []).length > 0) && (
            <SpellsSection character={context.character} sheet={sheet} editable={canEdit} rules={context.rules} />
          )}

          <Section title={t("sheet.features")}>
            <div className="grid gap-3">
              {sheet.features.map((f, i) => (
                <details key={i} className="rounded-lg border border-line bg-surface/70 px-4 py-2">
                  <summary className="cursor-pointer text-ink">
                    {f.name}
                    <span className="ml-2 text-sm text-faint">
                      {"key" in f.source ? KEY_NAMES.get(f.source.key) : ""}
                      {f.level ? ` · ${t("sheet.levelShort", { level: f.level })}` : ""}
                    </span>
                  </summary>
                  <div className="pt-2">
                    <RulesText text={f.description} />
                  </div>
                </details>
              ))}
            </div>
          </Section>

          <Section title={t("sheet.proficiencies")}>
            <Card className="grid gap-1">
              <p><span className="font-bold text-ink">{t("sheet.armorTraining")}:</span> {sheet.proficiencies.armor.join(", ") || "—"}</p>
              <p><span className="font-bold text-ink">{t("sheet.weapons")}:</span> {sheet.proficiencies.weapons.join(", ") || "—"}</p>
              <p><span className="font-bold text-ink">{t("sheet.tools")}:</span> {sheet.proficiencies.tools.join(", ") || "—"}</p>
              <p>
                <span className="font-bold text-ink">{t("sheet.carrying")}:</span>{" "}
                <span className={sheet.carrying.weight > sheet.carrying.capacity ? "text-warning" : undefined}>
                  {t("sheet.carryingValue", { weight: sheet.carrying.weight, capacity: sheet.carrying.capacity })}
                </span>
              </p>
              <p><span className="font-bold text-ink">{t("sheet.attunement")}:</span> {t("sheet.attunementValue", sheet.attunement)}</p>
            </Card>
          </Section>

          {(c.details?.appearance || c.details?.personality || c.details?.backstory) && (
            <Section title={t("sheet.story")}>
              <div className="grid gap-4">
                {c.details?.appearance && <RulesText text={c.details.appearance} renderMention={(m) => <MentionLink mention={m} />} />}
                {c.details?.personality && <RulesText text={c.details.personality} renderMention={(m) => <MentionLink mention={m} />} />}
                {c.details?.backstory && <RulesText text={c.details.backstory} renderMention={(m) => <MentionLink mention={m} />} />}
              </div>
            </Section>
          )}
        </div>
      </div>

      <MentionedIn id={c.id} />

      {deleting && (
        <ConfirmDialog
          title={t("characters.deleteTitle", { name: c.name })}
          body={t("characters.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashCharacter(context.character);
            void navigate({ to: "/characters" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
    </SheetRollsContext.Provider>
  );
}

function PlayerName({ campaign, id }: { campaign: NonNullable<Extract<CharacterContext, { status: "ready" }>["campaign"]>; id?: string }) {
  const { t } = useTranslation();
  const name = usePlayerNames(campaign)(id);
  return (
    <p className="text-sm text-faint">
      {campaign.data.name}
      {name && ` · ${t("characters.playedBy", { name })}`}
    </p>
  );
}

function Stat({
  icon,
  label,
  value,
  signed: isSigned,
  suffix,
  roll,
}: {
  icon?: ReactNode;
  label: string;
  value: Value;
  signed?: boolean;
  suffix?: string;
  roll?: { what: string };
}) {
  return (
    <Card className="grid justify-items-center gap-0.5 py-3">
      <span className="flex items-center gap-1 text-xs font-bold tracking-[0.08em] text-faint uppercase [&_svg]:size-3.5">
        {icon}
        {label}
      </span>
      <Explained value={value} className="font-mono text-2xl text-ink" {...(roll ? { roll } : {})}>
        {isSigned ? signed(value.total) : value.total}
        {suffix && <span className="ml-1 text-sm text-muted">{suffix}</span>}
      </Explained>
    </Card>
  );
}

/** Drop empty entries, so a fresh character's state stays `{}`. */
function cleanState(s: CharacterState): CharacterState {
  const out: CharacterState = { ...s };
  if (!out.conditions?.length) delete out.conditions;
  if (!out.exhaustion) delete out.exhaustion;
  if (!out.tempHitPoints) delete out.tempHitPoints;
  if (out.spellSlotsSpent && Object.keys(out.spellSlotsSpent).length === 0) delete out.spellSlotsSpent;
  return out;
}

/**
 * Change the character's play state (HP, slots, conditions...). `update` is applied to the latest
 * saved state: two quick changes (or a change made on another device) both count.
 */
async function updateState(character: StoredCharacter, update: (state: CharacterState) => CharacterState) {
  const result = await saveChanges(character, { state: cleanState(update(character.data.state ?? {})) });
  if (result.status === "conflict") {
    const latest = result.latest as StoredCharacter;
    await saveChanges(latest, { state: cleanState(update(latest.data.state ?? {})) });
  }
}

function HitPoints({ character, sheet, editable }: { character: StoredCharacter; sheet: CharacterSheet; editable: boolean }) {
  const { t } = useTranslation();
  const state = character.data.state ?? {};
  const max = sheet.hitPoints.total;
  const current = Math.min(state.hitPoints ?? max, max);
  const temp = state.tempHitPoints ?? 0;
  const [amount, setAmount] = useState("");
  const n = Math.max(0, Number.parseInt(amount, 10) || 0);

  const apply = (kind: "damage" | "heal" | "temp") => {
    if (kind === "heal" && current === 0 && n > 0) playMoment("triumph");
    setAmount("");
    void updateState(character, (s) => {
      const hp = Math.min(s.hitPoints ?? max, max);
      const tmp = s.tempHitPoints ?? 0;
      let next: CharacterState = { ...s };
      if (kind === "heal") next.hitPoints = Math.min(max, hp + n);
      if (kind === "temp") next.tempHitPoints = Math.max(tmp, n); // temporary HP don't stack
      if (kind === "damage") {
        const fromTemp = Math.min(tmp, n);
        next = { ...next, tempHitPoints: tmp - fromTemp, hitPoints: Math.max(0, hp - (n - fromTemp)) };
      }
      if (next.hitPoints === max) delete next.hitPoints;
      return next;
    });
  };

  const pct = max ? Math.round((current / max) * 100) : 0;
  return (
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex items-center gap-2 font-display text-xl text-ink [&_svg]:size-5 [&_svg]:text-danger">
          <HeartPulse />
          {t("sheet.hitPoints")}
        </span>
        <span className="font-mono text-2xl text-ink" title={sheet.hitPoints.parts.map((p) => p.amount).join(" + ")}>
          {current} / <Explained value={sheet.hitPoints} />
        </span>
        {temp > 0 && <Badge tone="arcane">{t("sheet.temp", { temp })}</Badge>}
        <span className="text-sm text-faint">
          {t("sheet.hitDice", { dice: sheet.hitDice.map((d) => `${d.count}d${d.die}`).join(" + ") })}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-night" aria-hidden>
        <div
          className={cn("h-full rounded-full transition-[width] duration-(--dur-base)", pct > 50 ? "bg-success" : pct > 25 ? "bg-warning" : "bg-danger")}
          style={{ width: `${pct}%` }}
        />
      </div>
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField label={t("sheet.amount")} type="number" min={0} className="w-28" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Button variant="danger" disabled={!n} onClick={() => apply("damage")}>{t("sheet.damageButton")}</Button>
          <Button disabled={!n || current >= max} onClick={() => apply("heal")}>{t("sheet.heal")}</Button>
          <Button variant="ghost" disabled={!n} onClick={() => apply("temp")}>{t("sheet.addTemp")}</Button>
          {(state.hitPoints !== undefined || temp > 0 || state.spellSlotsSpent || state.exhaustion) && (
            <Button
              variant="ghost"
              // A Long Rest restores HP and spell slots and removes one Exhaustion level; conditions stay.
              onClick={() => void updateState(character, (s) => ({ ...(s.conditions ? { conditions: s.conditions } : {}), exhaustion: Math.max(0, (s.exhaustion ?? 0) - 1) }))}
            >
              {t("sheet.longRest")}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function SpellsSection({
  character,
  sheet,
  editable,
  rules,
}: {
  character: StoredCharacter;
  sheet: CharacterSheet;
  editable: boolean;
  rules: Extract<CharacterContext, { status: "ready" }>["rules"];
}) {
  const { t } = useTranslation();
  const state = character.data.state ?? {};
  const spent = state.spellSlotsSpent ?? {};
  const slots: { key: string; level: number; total: number }[] = [
    ...sheet.spellSlots.flatMap((total, i) => (total ? [{ key: String(i + 1), level: i + 1, total }] : [])),
    ...(sheet.pactMagic?.slots ? [{ key: "pact", level: sheet.pactMagic.slotLevel, total: sheet.pactMagic.slots }] : []),
  ];
  const toggle = (key: string, used: number) =>
    void updateState(character, (s) => {
      const next = { ...s.spellSlotsSpent, [key]: used };
      if (!used) delete next[key as "1"];
      return { ...s, spellSlotsSpent: next };
    });
  // A Wizard's unprepared spellbook spells are listed apart.
  const bookOnly = new Set(
    (character.data.build.spells ?? [])
      .filter((s) => s.class && sheet.spellcasting.some((c) => c.class === s.class && c.spellbook !== undefined) && !s.prepared && (rules.spells.get(s.key)?.level ?? 0) > 0)
      .map((s) => s.key),
  );
  const spells = (character.data.build.spells ?? []).flatMap((s) => {
    const spell = rules.spells.get(s.key);
    return spell && !bookOnly.has(s.key) ? [spell] : [];
  });
  const byLevel = [...new Set(spells.map((s) => s.level))].sort((a, b) => a - b);

  return (
    <Section title={t("sheet.spells")}>
      <div className="grid gap-4">
        {sheet.spellcasting.map((c) => (
          <p key={c.class} className="text-muted">
            <Sparkles className="mr-1 inline size-4 text-arcane" aria-hidden />
            {t("sheet.casting", { class: KEY_NAMES.get(c.class) ?? c.class, ability: c.ability.toUpperCase() })}{" "}
            <Explained value={c.saveDc}>{t("sheet.saveDc", { dc: c.saveDc.total })}</Explained> ·{" "}
            <Explained value={c.attack} roll={{ what: t("sheet.spellAttackOf", { class: KEY_NAMES.get(c.class) ?? c.class }) }}>
              {t("sheet.spellAttack", { attack: signed(c.attack.total) })}
            </Explained>
          </p>
        ))}
        {slots.length > 0 && (
          <div className="flex flex-wrap gap-4">
            {slots.map((s) => {
              const used = Math.min(spent[s.key as "1"] ?? 0, s.total);
              return (
                <div key={s.key} className="grid gap-1">
                  <span className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
                    {s.key === "pact" ? t("sheet.pactSlots", { level: s.level }) : t("sheet.slotLevel", { level: s.level })}
                  </span>
                  <div className="flex gap-1">
                    {Array.from({ length: s.total }, (_, i) => {
                      const isUsed = i < used;
                      return (
                        <button
                          key={i}
                          type="button"
                          disabled={!editable}
                          aria-label={t(isUsed ? "sheet.slotUsed" : "sheet.slotFree", { level: s.level, n: i + 1 })}
                          aria-pressed={isUsed}
                          onClick={() => toggle(s.key, isUsed ? i : i + 1)}
                          className={cn(
                            "size-5 cursor-pointer rounded-full border transition-colors",
                            isUsed ? "border-line bg-night" : "border-arcane bg-arcane/70 shadow-glow-sm",
                          )}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {bookOnly.size > 0 && (
          <p className="text-sm text-muted">
            <span className="font-bold text-ink">{t("sheet.spellbookOnly")}:</span>{" "}
            {[...bookOnly].map((k) => rules.spells.get(k)?.name ?? k).join(", ")}
          </p>
        )}
        {byLevel.map((level) => (
          <div key={level} className="grid gap-1">
            <h3 className="text-sm font-bold text-muted">{level === 0 ? t("compendium.spells.cantrip") : t("sheet.slotLevel", { level })}</h3>
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {spells
                .filter((s) => s.level === level)
                .map((s) => (
                  <Link
                    key={s.key}
                    to="/compendium/$kind/$slug"
                    params={{ kind: "spells", slug: s.key.slice(s.key.lastIndexOf(":") + 1) }}
                    className="text-arcane-ink underline decoration-arcane/40 underline-offset-3 hover:decoration-arcane"
                  >
                    {s.name}
                  </Link>
                ))}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** The conditions affecting the character, and their Exhaustion level (from the play state). */
function Conditions({ character, editable }: { character: StoredCharacter; editable: boolean }) {
  const { t } = useTranslation();
  const state = character.data.state ?? {};
  const active = new Set(state.conditions ?? []);
  const exhaustion = state.exhaustion ?? 0;
  const toggle = (name: string, on: boolean) =>
    void updateState(character, (s) => ({ ...s, conditions: on ? (s.conditions ?? []).filter((x) => x !== name) : [...(s.conditions ?? []), name] }));
  const setExhaustion = (level: number) => void updateState(character, (s) => ({ ...s, exhaustion: level }));
  return (
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-display text-xl text-ink">{t("sheet.conditions")}</span>
        {exhaustion > 0 && <Badge tone={exhaustion >= 4 ? "danger" : "warning"}>{t("sheet.exhaustionLevel", { level: exhaustion })}</Badge>}
        {!editable && active.size === 0 && exhaustion === 0 && <span className="text-sm text-faint">{t("sheet.noConditions")}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("sheet.conditions")}>
        {CONDITIONS.map((name) => {
          const on = active.has(name);
          if (!editable && !on) return null;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              disabled={!editable}
              onClick={() => toggle(name, on)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors",
                on ? "border-warning/60 bg-warning/15 text-warning" : "border-line text-muted hover:border-arcane/50 hover:text-ink",
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField
            label={t("sheet.exhaustion")}
            hint={t("sheet.exhaustionHint")}
            type="number"
            min={0}
            max={6}
            className="w-28"
            value={exhaustion}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 0 && n <= 6) setExhaustion(n);
            }}
          />
        </div>
      )}
    </Card>
  );
}

/** The 2024 conditions besides Exhaustion (which has levels). */
const CONDITIONS = [
  "Blinded", "Charmed", "Deafened", "Frightened", "Grappled", "Incapacitated", "Invisible",
  "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious",
]; // prettier-ignore
