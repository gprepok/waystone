import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { CharacterDetails, Dnd5eCharacterBuild } from "@waystone/schema";
import { Banner, Button, Card, cn, playMoment } from "@waystone/ui";
import { ABILITIES } from "@waystone/system-dnd5e-2024";
import { ChevronLeft, ChevronRight, CircleAlert, GitMerge, Save, UserRound } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Character, StoredCharacter } from "../../../data/characters";
import { diff } from "../../../data/merge";
import { saveChanges } from "../../../data/save";
import { useCanEdit } from "../../../library";
import { StorageError } from "../../../storage";
import { CardGridSkeleton, EmptyState, LoadError } from "../../common";
import { useCharacterSummary } from "../components";
import { type CharacterContext, useCharacter } from "../useCharacter";
import { AbilitiesStep } from "./AbilitiesStep";
import { ClassStep } from "./ClassStep";
import { DetailsStep } from "./DetailsStep";
import { EquipmentStep } from "./EquipmentStep";
import { OriginStep } from "./OriginStep";
import { SpellsStep } from "./SpellsStep";
import { type Draft, IssueList, type StepProps, rememberNames, signed, useLabels } from "./parts";
import { type Todo, todos } from "./todo";

const route = getRouteApi("/characters/$characterId/build");

const STEPS = ["class", "origin", "abilities", "equipment", "spells", "details"] as const;
type Step = (typeof STEPS)[number];

const STEP_VIEWS: Record<Step, (props: StepProps) => ReactNode> = {
  class: ClassStep,
  origin: OriginStep,
  abilities: AbilitiesStep,
  equipment: EquipmentStep,
  spells: SpellsStep,
  details: DetailsStep,
};

function draftOf(c: Character): Draft {
  return { name: c.name, playerId: c.playerId ?? "", visibility: c.visibility, build: c.build, details: c.details ?? {} };
}

/** Details without empty texts (an emptied field is removed, not saved as ""). */
function cleanDetails(details: CharacterDetails): CharacterDetails | undefined {
  const entries = Object.entries(details).filter(([, v]) => typeof v === "string" && v.trim() !== "");
  return entries.length ? (Object.fromEntries(entries) as CharacterDetails) : undefined;
}

export function BuilderPage() {
  const { characterId } = route.useParams();
  const context = useCharacter(characterId);
  const { t } = useTranslation();
  if (context.status === "loading") return <CardGridSkeleton count={2} />;
  if (context.status === "error") return <LoadError error={context.error instanceof StorageError ? context.error : new StorageError("storage_error", context.error.message)} />;
  if (context.status === "missing") return <EmptyState icon={<UserRound />} title={t("characters.title")} body={t("characters.notFound")} />;
  return <Builder context={context} />;
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; rev: string }
  | { kind: "conflict"; latest: StoredCharacter }
  | { kind: "error"; message: string };

function Builder({ context }: { context: Extract<CharacterContext, { status: "ready" }> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canEdit = useCanEdit() && !context.character.readOnly;
  const { step: stepParam } = route.useSearch();
  const [base, setBase] = useState(context.character); // the version this editing session started from
  const [draft, setDraft] = useState(() => draftOf(context.character.data));
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const saveRef = useRef<HTMLButtonElement>(null);
  rememberNames(context.rules);

  const sheet = context.calculate(draft.build);
  const todo = useMemo(() => todos(draft, context.rules, sheet), [draft, context.rules, sheet]);
  const hasSpells = sheet.spellcasting.length > 0 || (draft.build.feats ?? []).some((f) => f.key.endsWith(":magic-initiate"));
  const steps = STEPS.filter((s) => s !== "spells" || hasSpells);
  const step: Step = steps.includes(stepParam as Step) ? (stepParam as Step) : "class";
  const stepIndex = steps.indexOf(step);
  const goTo = (s: Step) => void navigate({ to: "/characters/$characterId/build", params: { characterId: base.data.id }, search: { step: s }, replace: true });

  const changes = useMemo(
    () =>
      diff<Character>(base.data, {
        name: draft.name.trim(),
        playerId: draft.playerId || undefined,
        visibility: draft.visibility,
        build: draft.build,
        details: cleanDetails(draft.details),
      }),
    [base, draft],
  );
  const dirty = Object.keys(changes).length > 0;

  // Once our save comes back through the change stream, it becomes the new base.
  useEffect(() => {
    if (save.kind === "saved" && context.character.rev === save.rev) setBase(context.character);
  }, [context.character, save]);

  // Don't lose unsaved choices to a closed tab.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const doSave = async (from: StoredCharacter) => {
    setSave({ kind: "saving" });
    try {
      const result = await saveChanges(from, changes);
      if (result.status === "saved") {
        setSave({ kind: "saved", rev: result.rev });
        if (sheet.issues.length === 0) playMoment("triumph", { origin: saveRef.current ?? undefined });
      } else if (result.status === "conflict") setSave({ kind: "conflict", latest: result.latest as StoredCharacter });
      else setSave({ kind: "error", message: t("editor.deleted.body") });
    } catch (err) {
      setSave({ kind: "error", message: err instanceof StorageError ? [err.message, ...err.issues.map((i) => `${i.path} ${i.message}`)].join(" · ") : String(err) });
    }
  };

  const setBuild = (update: (build: Dnd5eCharacterBuild) => Dnd5eCharacterBuild) => setDraft((d) => ({ ...d, build: update(d.build) }));
  const View = STEP_VIEWS[step];

  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <Link
            to="/characters/$characterId"
            params={{ characterId: base.data.id }}
            className="inline-flex w-fit items-center gap-1 text-sm text-muted hover:text-arcane-ink [&_svg]:size-4"
          >
            <ChevronLeft aria-hidden />
            {t("builder.backToSheet")}
          </Link>
          <h1 className="text-4xl text-ink">{draft.name || base.data.name}</h1>
        </div>
        {canEdit && (
          <div className="flex items-center gap-3">
            <span className="text-sm text-faint" role="status">
              {save.kind === "saving" ? t("common.saving") : dirty ? t("builder.unsaved") : save.kind === "saved" ? t("builder.saved") : ""}
            </span>
            <Button ref={saveRef} variant="primary" onClick={() => void doSave(base)} disabled={!dirty || !draft.name.trim() || save.kind === "saving"}>
              <Save />
              {t("common.save")}
            </Button>
          </div>
        )}
      </header>

      {save.kind === "conflict" && (
        <Banner
          tone="warning"
          icon={<GitMerge />}
          title={t("editor.conflict.title")}
          action={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => void doSave(save.latest)}>
                {t("editor.conflict.keepMine")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBase(save.latest);
                  setDraft(draftOf(save.latest.data));
                  setSave({ kind: "idle" });
                }}
              >
                {t("editor.conflict.keepTheirs")}
              </Button>
            </div>
          }
        >
          {t("builder.conflictBody")}
        </Banner>
      )}
      {save.kind === "error" && <Banner tone="danger" icon={<CircleAlert />} title={t("editor.saveFailed")}>{save.message}</Banner>}

      <nav aria-label={t("builder.stepsLabel")} className="flex flex-wrap gap-1 rounded-lg border border-line bg-night/60 p-1">
        {steps.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => goTo(s)}
            aria-current={s === step ? "step" : undefined}
            className={cn(
              "cursor-pointer rounded-md px-3 py-2 text-sm transition-colors duration-(--dur-fast)",
              s === step ? "bg-raised text-ink shadow-glow-sm" : "text-muted hover:text-ink",
            )}
          >
            <span className="mr-1.5 font-mono text-faint">{i + 1}</span>
            {t(`builder.steps.${s}`)}
            {todo.some((d) => d.step === s) && (
              <span className="ml-1.5 inline-block size-1.5 rounded-full bg-ember align-middle" aria-label={t("builder.todo.stepHasTodo")} />
            )}
          </button>
        ))}
      </nav>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid gap-6">
          <fieldset disabled={!canEdit} className="grid gap-6">
            <View draft={draft} setBuild={setBuild} setDraft={setDraft} rules={context.rules} sheet={sheet} {...(context.campaign ? { campaign: context.campaign } : {})} />
          </fieldset>
          <div className="flex justify-between gap-2 border-t border-line pt-4">
            <Button variant="ghost" disabled={stepIndex === 0} onClick={() => goTo(steps[stepIndex - 1]!)}>
              <ChevronLeft />
              {t("builder.previous")}
            </Button>
            {stepIndex < steps.length - 1 && (
              <Button onClick={() => goTo(steps[stepIndex + 1]!)}>
                {t("builder.next")}
                <ChevronRight />
              </Button>
            )}
          </div>
        </div>
        <Summary draft={draft} sheet={sheet} todo={todo} onGo={goTo} />
      </div>
    </section>
  );
}

/** The sheet as it stands, so every choice shows its effect at once. */
function Summary({ draft, sheet, todo, onGo }: { draft: Draft; sheet: StepProps["sheet"]; todo: Todo[]; onGo: (step: Todo["step"]) => void }) {
  const { t } = useTranslation();
  const labels = useLabels();
  const summary = useCharacterSummary();
  // One column the width of the box (a long label can't widen it and push the number aside), the
  // label on one or two lines above, and the numbers of a row level with each other.
  const fact = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto] justify-items-center gap-0.5 rounded-md border border-line bg-night/60 px-1 py-2 text-center">
      <span className="self-center text-[0.65rem] leading-tight font-bold tracking-[0.04em] break-words text-faint uppercase">{label}</span>
      <span className="font-mono text-xl text-ink">{value}</span>
    </div>
  );
  return (
    <aside className="grid gap-4 lg:sticky lg:top-4" aria-label={t("builder.summary")}>
      <Card className="grid gap-3">
        <p className="text-sm text-muted">{summary({ build: draft.build } as Character)}</p>
        <div className="grid grid-cols-3 gap-2">
          {fact(t("sheet.hp"), sheet.hitPoints.total)}
          {fact(t("sheet.ac"), sheet.armorClass.total)}
          {fact(t("sheet.initiative"), signed(sheet.initiative.total))}
          {fact(t("sheet.speed"), sheet.speed.total)}
          {fact(t("sheet.proficiency"), signed(sheet.proficiencyBonus))}
          {fact(t("sheet.passive"), sheet.passivePerception.total)}
        </div>
        <div className="grid grid-cols-6 gap-1 text-center">
          {ABILITIES.map((a) => (
            <div key={a} className="grid">
              <span className="text-[0.65rem] font-bold text-faint uppercase">{labels.abilityShort(a)}</span>
              <span className="font-mono text-ink">{sheet.abilities[a].score.total}</span>
            </div>
          ))}
        </div>
      </Card>
      {todo.length > 0 && (
        <Card className="grid gap-2">
          <p className="font-display text-lg text-ink">{t("builder.todo.title", { count: todo.length })}</p>
          <ul className="grid gap-1 text-sm">
            {todo.map((d, i) => (
              <li key={i}>
                <button type="button" onClick={() => onGo(d.step)} className="cursor-pointer text-left text-muted hover:text-arcane-ink">
                  <span className="text-faint">{t(`builder.steps.${d.step}`)}:</span> {t(`builder.todo.${d.key}`, d.params ?? {})}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {sheet.issues.length > 0 ? <IssueList issues={sheet.issues} /> : todo.length === 0 && <p className="text-sm text-success">{t("builder.noIssues")}</p>}
    </aside>
  );
}
