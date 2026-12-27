import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { Dnd5eCharacterBuild, SkillId } from "@waystone/schema";
import { Banner, Button, Card, Select, TextField, cn, playMoment } from "@waystone/ui";
import { ABILITIES, type Ability, type CharacterSheet, type LevelUpPlan, featChoices, levelUpPlan, proficientWeapons } from "@waystone/system-dnd5e-2024";
import { ChevronLeft, ChevronRight, CircleAlert, Sparkles, TriangleAlert, UserRound } from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { RulesText } from "../../../content/views/parts";
import { saveChanges } from "../../../data/save";
import { useCanEdit } from "../../../library";
import { StorageError, storage } from "../../../storage";
import { CardGridSkeleton, EmptyState, LoadError } from "../../common";
import { SpellsStep } from "../builder/SpellsStep";
import { Block, type Draft, IssueList, KEY_NAMES, PickMany, StepHeader, rememberNames, signed, useLabels } from "../builder/parts";
import { todos as builderTodos } from "../builder/todo";
import { contentLabel } from "../components";
import { type CharacterContext, useCharacter } from "../useCharacter";
import { type LevelChoices, composeLevelUp, emptyChoices, levelTodos } from "./compose";

const route = getRouteApi("/characters/$characterId/level-up");

type Step = "class" | "hitPoints" | "choices" | "spells" | "summary";

export function LevelUpPage() {
  const { characterId } = route.useParams();
  const context = useCharacter(characterId);
  const { t } = useTranslation();
  if (context.status === "loading") return <CardGridSkeleton count={2} />;
  if (context.status === "error") return <LoadError error={context.error instanceof StorageError ? context.error : new StorageError("storage_error", context.error.message)} />;
  if (context.status === "missing") return <EmptyState icon={<UserRound />} title={t("characters.title")} body={t("characters.notFound")} />;
  return <LevelUp context={context} />;
}

function LevelUp({ context }: { context: Extract<CharacterContext, { status: "ready" }> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canEdit = useCanEdit() && !context.character.readOnly;
  const { rules, calculate } = context;
  rememberNames(rules);
  const [base] = useState(context.character); // the version this level-up starts from
  const original = base.data.build;
  const level = original.classes.reduce((n, c) => n + c.level, 0);
  const [classKey, setClassKey] = useState(original.classes[0].key);
  const [choices, setChoices] = useState<LevelChoices>(emptyChoices);
  const [step, setStep] = useState<Step>("class");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);

  const plan = useMemo(() => levelUpPlan(original, rules, classKey), [original, rules, classKey]);
  const after = useMemo(() => composeLevelUp(original, plan, choices), [original, plan, choices]);
  const before = calculate(original);
  const sheet = calculate(after);
  const hasChoices =
    plan.subclass || plan.abilityScoreImprovement || plan.epicBoon || plan.fightingStyle || plan.expertise > 0 || plan.weaponMasteries > 0 ||
    plan.invocations > 0 || plan.metamagic > 0 || plan.classChoices.length > 0 || Boolean(plan.multiclassSkills);
  const casts = sheet.spellcasting.length > 0;
  const steps: Step[] = ["class", "hitPoints", ...(hasChoices ? (["choices"] as const) : []), ...(casts ? (["spells"] as const) : []), "summary"];
  const draft: Draft = { name: base.data.name, playerId: base.data.playerId ?? "", visibility: base.data.visibility, build: after, details: base.data.details ?? {} };
  const left = [...levelTodos(plan, choices), ...builderTodos(draft, rules, sheet).filter((x) => x.step === "spells").map((x) => `spells:${x.key}`)];

  if (level >= 20) {
    return <EmptyState icon={<Sparkles />} title={t("levelUp.title", { name: base.data.name })} body={t("levelUp.maxLevel")} />;
  }

  const set = <K extends keyof LevelChoices>(key: K, value: LevelChoices[K]) => setChoices((c) => ({ ...c, [key]: value }));
  const chooseClass = (key: string) => {
    setClassKey(key);
    setChoices(emptyChoices()); // choices belong to the class
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    // Gaining a level raises current Hit Points by as much as the maximum.
    const gained = sheet.hitPoints.total - before.hitPoints.total;
    const state = base.data.state;
    const changes = {
      build: after,
      ...(state?.hitPoints !== undefined ? { state: { ...state, hitPoints: state.hitPoints + gained } } : {}),
    };
    try {
      const result = await saveChanges(base, changes);
      if (result.status !== "saved") {
        setError(t(result.status === "deleted" ? "editor.deleted.body" : "levelUp.changedElsewhere"));
        setSaving(false);
        return;
      }
      // For later statistics (PLANNING.md principle 8); the level is saved even if this fails.
      const stream = base.path.slice(0, base.path.lastIndexOf("/characters/"));
      void storage
        .appendEvent(stream, "character.levelUp", {
          characterId: base.data.id,
          class: plan.classKey,
          classLevel: plan.classLevel,
          level: plan.totalLevel,
          hitPoints: gained,
          ...(plan.subclass && choices.subclass ? { subclass: choices.subclass } : {}),
        })
        .catch(() => {});
      playMoment("levelUp", { origin: saveRef.current ?? undefined });
      void navigate({ to: "/characters/$characterId", params: { characterId: base.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setSaving(false);
    }
  };

  const i = steps.indexOf(step);
  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <Link to="/characters/$characterId" params={{ characterId: base.data.id }} className="inline-flex w-fit items-center gap-1 text-sm text-muted hover:text-arcane-ink [&_svg]:size-4">
          <ChevronLeft aria-hidden />
          {t("builder.backToSheet")}
        </Link>
        <h1 className="text-4xl text-ink">{t("levelUp.title", { name: base.data.name })}</h1>
        <p className="text-lg text-muted">{t("levelUp.subtitle", { from: level, to: level + 1 })}</p>
      </header>

      <nav aria-label={t("levelUp.steps")} className="flex flex-wrap gap-1 rounded-lg border border-line bg-night/60 p-1">
        {steps.map((s, n) => (
          <button
            key={s}
            type="button"
            onClick={() => setStep(s)}
            aria-current={s === step ? "step" : undefined}
            className={cn("cursor-pointer rounded-md px-3 py-2 text-sm transition-colors", s === step ? "bg-raised text-ink shadow-glow-sm" : "text-muted hover:text-ink")}
          >
            <span className="mr-1.5 font-mono text-faint">{n + 1}</span>
            {t(`levelUp.stepNames.${s}`)}
          </button>
        ))}
      </nav>

      {error && <Banner tone="danger" icon={<CircleAlert />} title={t("editor.saveFailed")}>{error}</Banner>}

      <fieldset disabled={!canEdit} className="grid gap-6">
        {step === "class" && <ClassChoice original={original} plan={plan} rules={rules} onChoose={chooseClass} />}
        {step === "hitPoints" && <HitPointsChoice plan={plan} choices={choices} set={set} con={sheet.abilities.con.modifier} />}
        {step === "choices" && <LevelChoicesStep plan={plan} choices={choices} set={set} after={after} sheet={sheet} rules={rules} />}
        {step === "spells" && (
          <SpellsStep
            draft={draft}
            setBuild={(update: (b: Dnd5eCharacterBuild) => Dnd5eCharacterBuild) => set("spells", update(after).spells ?? [])}
            setDraft={() => {}}
            rules={rules}
            sheet={sheet}
          />
        )}
        {step === "summary" && <Summary before={before} after={sheet} plan={plan} left={left} />}
      </fieldset>

      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        <Button variant="ghost" disabled={i === 0} onClick={() => setStep(steps[i - 1]!)}>
          <ChevronLeft />
          {t("builder.previous")}
        </Button>
        {step !== "summary" ? (
          <Button onClick={() => setStep(steps[i + 1]!)}>
            {t("builder.next")}
            <ChevronRight />
          </Button>
        ) : (
          canEdit && (
            <Button ref={saveRef} variant="primary" onClick={() => void save()} disabled={saving || left.length > 0}>
              <Sparkles />
              {saving ? t("common.saving") : t("levelUp.confirm", { level: level + 1 })}
            </Button>
          )
        )}
      </div>
    </section>
  );
}

function ClassChoice({ original, plan, rules, onChoose }: { original: Dnd5eCharacterBuild; plan: LevelUpPlan; rules: LevelUpRules; onChoose: (key: string) => void }) {
  const { t } = useTranslation();
  const current = original.classes.map((c) => c.key);
  const options = [
    ...original.classes.map((c) => ({ value: c.key, label: t("levelUp.continueClass", { name: KEY_NAMES.get(c.key) ?? c.key, level: c.level + 1 }) })),
    ...[...rules.classes.values()].filter((c) => !current.includes(c.key)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.key, label: t("levelUp.multiclass", { name: contentLabel(c, t) }) })),
  ];
  return (
    <div className="grid gap-5">
      <StepHeader title={t("levelUp.stepNames.class")} intro={t("levelUp.classIntro")} />
      <Select label={t("levelUp.classLabel")} value={plan.classKey} onChange={(e) => onChoose(e.target.value)} options={options} />
      {!plan.prerequisites.met && (
        <Banner tone="warning" icon={<TriangleAlert />} title={t("levelUp.prerequisitesTitle")}>
          {t("levelUp.prerequisitesBody", { needs: plan.prerequisites.missing.map((m) => `${KEY_NAMES.get(m.class) ?? m.class}: ${m.text} 13`).join("; ") })}
        </Banner>
      )}
      <Block title={t("levelUp.featuresAt", { name: plan.className, level: plan.classLevel })}>
        {plan.features.length === 0 ? (
          <p className="text-faint">{t("levelUp.noNewFeatures")}</p>
        ) : (
          <div className="grid gap-3">
            {plan.features.map((f) => (
              <details key={f.name} className="rounded-md border border-line px-3 py-2">
                <summary className="cursor-pointer text-ink">
                  {f.name}
                  {f.subclass && <span className="ml-2 text-xs text-faint">{t("levelUp.subclassFeature")}</span>}
                </summary>
                <div className="pt-2">
                  <RulesText text={f.description} />
                </div>
              </details>
            ))}
          </div>
        )}
      </Block>
    </div>
  );
}

type LevelUpRules = Extract<CharacterContext, { status: "ready" }>["rules"];

function HitPointsChoice({ plan, choices, set, con }: { plan: LevelUpPlan; choices: LevelChoices; set: <K extends keyof LevelChoices>(k: K, v: LevelChoices[K]) => void; con: number }) {
  const { t } = useTranslation();
  const hp = choices.hitPoints;
  const roll = Number.parseInt(hp.roll, 10);
  const gain = Math.max(1, (hp.mode === "rolled" && roll >= 1 ? Math.min(roll, plan.hitDie) : plan.fixedHitPoints) + con);
  return (
    <div className="grid gap-5">
      <StepHeader title={t("levelUp.stepNames.hitPoints")} intro={t("levelUp.hitPointsIntro", { die: plan.hitDie, fixed: plan.fixedHitPoints })} />
      <Select
        label={t("levelUp.hitPointsMethod")}
        value={hp.mode}
        onChange={(e) => set("hitPoints", { ...hp, mode: e.target.value as "fixed" | "rolled" })}
        options={[
          { value: "fixed", label: t("levelUp.fixed", { fixed: plan.fixedHitPoints }) },
          { value: "rolled", label: t("levelUp.rolled", { die: plan.hitDie }) },
        ]}
      />
      {hp.mode === "rolled" && (
        <TextField
          label={t("levelUp.roll", { die: plan.hitDie })}
          type="number"
          min={1}
          max={plan.hitDie}
          className="w-40"
          value={hp.roll}
          onChange={(e) => set("hitPoints", { ...hp, roll: e.target.value })}
          error={hp.roll && !(roll >= 1 && roll <= plan.hitDie) ? t("levelUp.rollRange", { die: plan.hitDie }) : undefined}
        />
      )}
      <p className="text-lg text-ink">{t("levelUp.gain", { gain, con: signed(con) })}</p>
    </div>
  );
}

function LevelChoicesStep({
  plan,
  choices,
  set,
  after,
  sheet,
  rules,
}: {
  plan: LevelUpPlan;
  choices: LevelChoices;
  set: <K extends keyof LevelChoices>(k: K, v: LevelChoices[K]) => void;
  after: Dnd5eCharacterBuild;
  sheet: CharacterSheet;
  rules: LevelUpRules;
}) {
  const { t } = useTranslation();
  const labels = useLabels();
  const entry = after.classes.find((c) => c.key === plan.classKey);
  const chosenSubclass = choices.subclass ? rules.subclasses.get(choices.subclass) : undefined;
  const proficientSkills = (Object.entries(sheet.skills) as [SkillId, CharacterSheet["skills"][SkillId]][])
    .filter(([id, s]) => s.proficiency === "proficient" || choices.expertise.includes(id))
    .map(([id]) => id);
  const weapons = [...rules.items.values()].filter((i) => i.weapon?.mastery && proficientWeapons(after, rules).has(i.key));
  const existingMasteries = (entry?.weaponMasteries ?? []).filter((k) => !choices.masteries.includes(k));
  const fightingStyles = [...rules.feats.values()].filter((f) => f.category === "Fighting Style" && !(after.feats ?? []).some((x) => x.key === f.key && choices.fightingStyle !== f.key));
  const takenInvocations = Object.entries(entry?.choices ?? {}).filter(([k]) => k.startsWith("eldritch-invocation")).map(([, v]) => v);
  const increases = choices.improvement.increases;
  const setIncrease = (a: Ability, n: number) => {
    const next = { ...increases, [a]: n };
    if (!n) delete next[a];
    set("improvement", { ...choices.improvement, increases: next });
  };
  const feat = choices.improvement.feat ? rules.feats.get(choices.improvement.feat) : undefined;

  return (
    <div className="grid gap-6">
      <StepHeader title={t("levelUp.stepNames.choices")} intro={t("levelUp.choicesIntro", { name: plan.className, level: plan.classLevel })} />

      {plan.subclass && (
        <Block title={t("levelUp.subclass")}>
          <Select
            label={t("levelUp.subclass")}
            value={choices.subclass}
            onChange={(e) => set("subclass", e.target.value)}
            options={[{ value: "", label: t("builder.choose") }, ...plan.subclassOptions.map((s) => ({ value: s.key, label: s.name }))]}
          />
          {chosenSubclass && (
            <div className="grid gap-2">
              <p className="text-muted italic">{chosenSubclass.tagline}</p>
              {chosenSubclass.description && <RulesText text={chosenSubclass.description} />}
              {chosenSubclass.features
                .filter((f) => f.level === plan.classLevel)
                .map((f) => (
                  <RulesText key={f.name} text={`***${f.name}.*** ${f.description}`} />
                ))}
            </div>
          )}
        </Block>
      )}

      {plan.abilityScoreImprovement && (
        <Block title={t("levelUp.improvement")} hint={t("levelUp.improvementHint")}>
          <Select
            label={t("levelUp.improvementMode")}
            value={choices.improvement.mode}
            onChange={(e) => set("improvement", { mode: e.target.value as "asi" | "feat", feat: "", increases: {} })}
            options={[
              { value: "asi", label: t("levelUp.asi") },
              { value: "feat", label: t("levelUp.feat") },
            ]}
          />
          {choices.improvement.mode === "feat" && (
            <>
              <Select
                label={t("levelUp.feat")}
                value={choices.improvement.feat}
                onChange={(e) => set("improvement", { mode: "feat", feat: e.target.value, increases: {} })}
                options={[
                  { value: "", label: t("builder.choose") },
                  ...plan.generalFeats.filter((f) => !f.key.endsWith(":ability-score-improvement")).map((f) => ({ value: f.key, label: contentLabel(f, t) })),
                ]}
              />
              {feat?.description && <RulesText text={feat.description} />}
              {feat && featChoices(feat).skills && (
                <PickMany
                  options={featChoices(feat).skills!.options}
                  selected={choices.improvement.skills ?? []}
                  max={featChoices(feat).skills!.count}
                  label={labels.skill}
                  onChange={(skills) => set("improvement", { ...choices.improvement, skills })}
                />
              )}
            </>
          )}
          {(choices.improvement.mode === "asi" || feat) && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {ABILITIES.map((a) => (
                <Select
                  key={a}
                  label={`${labels.abilityShort(a)} (${sheet.abilities[a].score.total})`}
                  value={String(increases[a] ?? 0)}
                  onChange={(e) => setIncrease(a, Number(e.target.value))}
                  options={(choices.improvement.mode === "asi" ? [0, 1, 2] : [0, 1]).map((n) => ({ value: String(n), label: n ? `+${n}` : "—" }))}
                />
              ))}
            </div>
          )}
        </Block>
      )}

      {plan.epicBoon && (
        <Block title={t("levelUp.epicBoon")}>
          <Select
            label={t("levelUp.epicBoon")}
            value={choices.epicBoon.feat}
            onChange={(e) => set("epicBoon", { ...choices.epicBoon, feat: e.target.value })}
            options={[{ value: "", label: t("builder.choose") }, ...plan.epicBoons.map((f) => ({ value: f.key, label: contentLabel(f, t) }))]}
          />
          <Select
            label={t("levelUp.epicBoonAbility")}
            value={choices.epicBoon.ability}
            onChange={(e) => set("epicBoon", { ...choices.epicBoon, ability: e.target.value as Ability })}
            options={[{ value: "", label: t("builder.choose") }, ...ABILITIES.map((a) => ({ value: a, label: labels.ability(a) }))]}
          />
        </Block>
      )}

      {plan.fightingStyle && (
        <Block title={t("builder.class.fightingStyle")}>
          <Select
            label={t("builder.class.fightingStyle")}
            value={choices.fightingStyle}
            onChange={(e) => set("fightingStyle", e.target.value)}
            options={[{ value: "", label: t("builder.choose") }, ...fightingStyles.map((f) => ({ value: f.key, label: contentLabel(f, t) }))]}
          />
        </Block>
      )}

      {plan.expertise > 0 && (
        <Block title={t("builder.class.expertise")} hint={t("builder.class.expertiseHint")}>
          <PickMany options={proficientSkills} selected={choices.expertise} max={plan.expertise} label={labels.skill} onChange={(v) => set("expertise", v)} />
        </Block>
      )}

      {plan.weaponMasteries > 0 && (
        <Block title={t("builder.class.weaponMastery")} hint={t("levelUp.masteriesHint", { count: plan.weaponMasteries })}>
          <PickMany
            options={weapons.map((w) => w.key).filter((k) => !existingMasteries.includes(k))}
            selected={choices.masteries}
            max={plan.weaponMasteries}
            label={(k) => `${rules.items.get(k)?.name} (${rules.items.get(k)?.weapon?.mastery})`}
            onChange={(v) => set("masteries", v)}
          />
        </Block>
      )}

      {plan.invocations > 0 && (
        <Block title={t("levelUp.invocations")} hint={t("levelUp.pickN", { count: plan.invocations })}>
          <PickMany
            options={plan.invocationOptions.filter((o) => !takenInvocations.includes(o))}
            selected={choices.invocations}
            max={plan.invocations}
            label={(o) => o}
            onChange={(v) => set("invocations", v)}
            columns={2}
          />
        </Block>
      )}

      {plan.metamagic > 0 && (
        <Block title={t("levelUp.metamagic")} hint={t("levelUp.pickN", { count: plan.metamagic })}>
          <PickMany options={plan.metamagicOptions} selected={choices.metamagic} max={plan.metamagic} label={(o) => o} onChange={(v) => set("metamagic", v)} columns={2} />
        </Block>
      )}

      {plan.multiclassSkills && (
        <Block title={t("levelUp.multiclassSkill")}>
          <PickMany options={plan.multiclassSkills.options} selected={choices.skills} max={plan.multiclassSkills.count} label={labels.skill} onChange={(v) => set("skills", v)} />
        </Block>
      )}

      {plan.classChoices.map((choice) => (
        <Block key={choice.id} title={choice.feature}>
          <Select
            label={choice.feature}
            value={choices.classChoices[choice.id] ?? ""}
            onChange={(e) => set("classChoices", { ...choices.classChoices, [choice.id]: e.target.value })}
            options={[{ value: "", label: t("builder.choose") }, ...choice.options.map((o) => ({ value: o, label: o }))]}
          />
        </Block>
      ))}
    </div>
  );
}

function Summary({ before, after, plan, left }: { before: CharacterSheet; after: CharacterSheet; plan: LevelUpPlan; left: string[] }) {
  const { t } = useTranslation();
  const rows: [string, ReactNode, ReactNode][] = [
    [t("levelUp.level"), before.level, after.level],
    [t("sheet.hitPoints"), before.hitPoints.total, after.hitPoints.total],
    [t("sheet.proficiency"), signed(before.proficiencyBonus), signed(after.proficiencyBonus)],
    [t("sheet.ac"), before.armorClass.total, after.armorClass.total],
    [t("sheet.initiative"), signed(before.initiative.total), signed(after.initiative.total)],
    [t("levelUp.slots"), before.spellSlots.filter(Boolean).join(" / ") || "—", after.spellSlots.filter(Boolean).join(" / ") || "—"],
  ];
  const resources = after.resources.filter((r) => before.resources.find((b) => b.class === r.class && b.name === r.name)?.value !== r.value);
  return (
    <div className="grid gap-5">
      <StepHeader title={t("levelUp.stepNames.summary")} intro={t("levelUp.summaryIntro", { name: plan.className, level: plan.classLevel })} />
      <div className="max-w-full overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-left">
          <thead className="bg-raised/70 text-sm text-muted">
            <tr>
              <th scope="col" className="px-3 py-2" />
              <th scope="col" className="px-3 py-2">{t("levelUp.before")}</th>
              <th scope="col" className="px-3 py-2">{t("levelUp.after")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, b, a]) => (
              <tr key={label} className="border-t border-line">
                <th scope="row" className="px-3 py-2 font-medium text-ink">{label}</th>
                <td className="px-3 py-2 font-mono text-muted">{b}</td>
                <td className={cn("px-3 py-2 font-mono", String(a) !== String(b) ? "text-arcane-ink" : "text-muted")}>{a}</td>
              </tr>
            ))}
            {resources.map((r) => (
              <tr key={`${r.class}:${r.name}`} className="border-t border-line">
                <th scope="row" className="px-3 py-2 font-medium text-ink">{r.name}</th>
                <td className="px-3 py-2 font-mono text-muted">{before.resources.find((b) => b.class === r.class && b.name === r.name)?.value ?? "—"}</td>
                <td className="px-3 py-2 font-mono text-arcane-ink">{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.features.length > 0 && (
        <p className="text-muted">
          <span className="font-bold text-ink">{t("levelUp.newFeatures")}:</span> {plan.features.map((f) => f.name).join(", ")}
        </p>
      )}
      {left.length > 0 ? (
        <Card className="grid gap-1">
          <p className="font-display text-lg text-ink">{t("builder.todo.title", { count: left.length })}</p>
          <ul className="grid list-disc gap-0.5 pl-5 text-sm text-muted">
            {left.map((k) => (
              <li key={k}>{t(`levelUp.todo.${k.startsWith("spells:") ? "spells" : k}` as "levelUp.todo.subclass")}</li>
            ))}
          </ul>
        </Card>
      ) : (
        <p className="text-success">{t("levelUp.ready")}</p>
      )}
      <IssueList issues={after.issues} />
    </div>
  );
}
