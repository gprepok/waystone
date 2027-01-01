import { Badge, Button, Dialog, TextField, cn } from "@waystone/ui";
import { BookOpen, Clock, Coffee, Dices, EyeOff, Gem, Keyboard, MapPin, Moon, NotebookPen, SkipForward, Swords, X } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { entrySlug, useIndex, useKind } from "../../content/api";
import { EntryView } from "../../content/views/EntryView";
import { LinksProvider } from "../../content/views/parts";
import type { SessionFight } from "@waystone/schema";
import { DiceError, type Roll, roll as rollDice } from "../../dice/dice";
import { type RollEvent, useDice } from "../../dice/DiceTray";
import { type PlayAction, runPlayAction } from "./playActions";

/**
 * Play's action bar (PLANNING.md Phase 3.11): the DM's most used actions one key away, as in a
 * game's hotbar. A roll, a secret roll, a note, the fight, moving the party, time and rests, loot
 * found, and a rules lookup. Keys work when the keyboard isn't in a field.
 */

type Log = (type: string, data: Record<string, unknown>) => void;

interface Hot {
  key: string;
  label: string;
  hint: string;
  icon: ReactNode;
  run: () => void;
  /** Needs a library the DM can change. */
  writes?: boolean;
}

/** Whether a key press belongs to a field (or a dialog), not to the action bar. */
function typing(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  if (!el) return false;
  if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return true;
  return Boolean(el.closest?.('[role="dialog"]'));
}

export function ActionBar({ fight, editable, onLog }: { fight?: SessionFight; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const dice = useDice();
  const [panel, setPanel] = useState<"secret" | "keys" | null>(null);
  const [rules, setRules] = useState(false);
  const toggle = (p: "secret" | "keys") => setPanel((x) => (x === p ? null : p));
  const act = (a: PlayAction) => () => {
    setPanel(null);
    runPlayAction(a);
  };

  const hot: Hot[] = [
    { key: "1", label: t("actions.roll"), hint: t("actions.rollHint"), icon: <Dices />, run: () => dice.setOpen(!dice.open) },
    { key: "2", label: t("actions.secret"), hint: t("actions.secretHint"), icon: <EyeOff />, run: () => toggle("secret") },
    { key: "3", label: t("actions.note"), hint: t("actions.noteHint"), icon: <NotebookPen />, run: act("note"), writes: true },
    fight?.round
      ? { key: "4", label: t("actions.nextTurn"), hint: t("actions.nextTurnHint"), icon: <SkipForward />, run: act("fight"), writes: true }
      : fight
        ? { key: "4", label: t("actions.initiative"), hint: t("actions.initiativeHint"), icon: <Swords />, run: act("fight"), writes: true }
        : { key: "4", label: t("actions.fight"), hint: t("actions.fightHint"), icon: <Swords />, run: act("fight"), writes: true },
    { key: "5", label: t("actions.move"), hint: t("actions.moveHint"), icon: <MapPin />, run: act("move"), writes: true },
    { key: "6", label: t("actions.hour"), hint: t("actions.hourHint"), icon: <Clock />, run: act("time"), writes: true },
    { key: "7", label: t("actions.shortRest"), hint: t("actions.shortRestHint"), icon: <Coffee />, run: act("shortRest"), writes: true },
    { key: "8", label: t("actions.longRest"), hint: t("actions.longRestHint"), icon: <Moon />, run: act("longRest"), writes: true },
    { key: "9", label: t("actions.foundLoot"), hint: t("actions.foundLootHint"), icon: <Gem />, run: act("foundLoot"), writes: true },
    { key: "R", label: t("actions.rules"), hint: t("actions.rulesHint"), icon: <BookOpen />, run: () => (setPanel(null), setRules(true)) },
    { key: "?", label: t("actions.keys"), hint: t("actions.keysHint"), icon: <Keyboard />, run: () => toggle("keys") },
  ];
  const usable = hot.filter((h) => editable || !h.writes);

  // The keys, while the keyboard isn't in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setPanel(null);
      if (typing(e) || e.repeat) return;
      const h = usable.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (!h) return;
      e.preventDefault();
      h.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="sticky bottom-[env(safe-area-inset-bottom,0px)] z-30 grid gap-2">
      {panel === "secret" && <SecretRoll onLog={onLog} canLog={editable} onClose={() => setPanel(null)} />}
      {panel === "keys" && <Keys hot={usable} onClose={() => setPanel(null)} />}
      <nav aria-label={t("actions.label")} className="flex flex-wrap justify-center gap-2 rounded-xl border border-line bg-night/95 p-2 shadow-panel backdrop-blur">
        {usable.map((h) => (
          <button
            key={h.key}
            type="button"
            onClick={h.run}
            title={`${h.hint} (${h.key})`}
            aria-keyshortcuts={h.key}
            aria-pressed={(h.key === "2" && panel === "secret") || (h.key === "?" && panel === "keys") ? true : undefined}
            className={cn(
              "relative flex h-16 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-line bg-surface text-xs text-ink transition-colors",
              "hover:border-arcane/60 hover:bg-raised [&_svg]:size-5 [&_svg]:text-arcane-ink",
            )}
          >
            <kbd className="absolute top-1 left-1.5 font-mono text-[0.65rem] text-faint">{h.key}</kbd>
            {h.icon}
            <span className="max-w-full truncate px-1">{h.label}</span>
          </button>
        ))}
      </nav>
      {rules && <RulesLookup onClose={() => setRules(false)} />}
    </div>
  );
}

function Keys({ hot, onClose }: { hot: Hot[]; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t("actions.keys")} className="justify-self-center rounded-xl border border-line-strong bg-raised p-4 shadow-panel">
      <div className="mb-2 flex items-center justify-between gap-4">
        <h2 className="font-display text-lg text-ink">{t("actions.keysTitle")}</h2>
        <Button size="icon" variant="ghost" aria-label={t("actions.close")} onClick={onClose}>
          <X />
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {hot.map((h) => (
          <div key={h.key} className="contents">
            <dt>
              <kbd className="rounded border border-line px-1.5 font-mono text-ink">{h.key}</kbd>
            </dt>
            <dd className="text-muted">{h.hint}</dd>
          </div>
        ))}
        <div className="contents">
          <dt>
            <kbd className="rounded border border-line px-1.5 font-mono text-ink">Esc</kbd>
          </dt>
          <dd className="text-muted">{t("actions.escHint")}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-faint">{t("actions.keysNote")}</p>
    </section>
  );
}

/**
 * A roll only the DM sees: not in the dice tray (which the table may see), shown here, and kept
 * in the campaign's log marked secret.
 */
function SecretRoll({ onLog, canLog, onClose }: { onLog: Log; canLog: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [expression, setExpression] = useState("1d20");
  const [label, setLabel] = useState("");
  const [result, setResult] = useState<Roll | null>(null);
  const [error, setError] = useState("");
  const go = (expr: string) => {
    try {
      const r = rollDice(expr);
      setResult(r);
      setError("");
      if (canLog) {
        const what = label.trim();
        const event: RollEvent = {
          rollId: crypto.randomUUID().slice(0, 8),
          expression: r.expression,
          total: r.total,
          dice: r.dice.map((d) => [d.sides, d.value, d.kept]),
          secret: true,
          ...(r.natural ? { natural: r.natural } : {}),
          label: what || t("actions.secret"),
        };
        onLog("roll", event);
      }
    } catch (err) {
      setError(err instanceof DiceError ? err.message : String(err));
    }
  };
  return (
    <section aria-label={t("actions.secret")} className="justify-self-center grid w-[min(92vw,26rem)] gap-3 rounded-xl border border-line-strong bg-raised p-4 shadow-panel">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink">
          <EyeOff className="size-4 text-arcane" aria-hidden />
          {t("actions.secretTitle")}
        </h2>
        <Button size="icon" variant="ghost" aria-label={t("actions.close")} onClick={onClose}>
          <X />
        </Button>
      </div>
      <form
        className="grid gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          go(expression);
        }}
      >
        <TextField label={t("actions.secretFor")} placeholder={t("actions.secretForPlaceholder")} value={label} onChange={(e) => setLabel(e.target.value)} />
        <div className="flex items-end gap-2">
          <TextField className="flex-1" label={t("dice.expression")} value={expression} onChange={(e) => setExpression(e.target.value)} error={error || undefined} spellCheck={false} autoFocus />
          <Button type="submit" variant="primary">
            {t("dice.roll")}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["1d20", "1d100", "1d6", "2d6"].map((x) => (
            <Button key={x} size="sm" variant="ghost" onClick={() => (setExpression(x), go(x))}>
              {x}
            </Button>
          ))}
        </div>
      </form>
      {result && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-night/60 px-3 py-2">
          <span className="font-mono text-3xl text-ink" aria-label={t("dice.total", { total: result.total })}>
            {result.total}
          </span>
          {result.natural && <Badge tone={result.natural === 20 ? "success" : "danger"}>{t(result.natural === 20 ? "dice.natural20" : "dice.natural1")}</Badge>}
          <span className="text-xs text-faint">{result.expression}</span>
        </div>
      )}
      <p className="text-xs text-faint">{t(canLog ? "actions.secretNote" : "actions.secretNotLogged")}</p>
    </section>
  );
}

/** Look up a rule, condition, spell, monster or item without leaving the table. */
export function RulesLookup({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const index = useIndex();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<{ kind: string; key: string } | null>(null);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || index.status !== "ready") return [];
    return index.value
      .filter((e) => e.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) ||
          Number(b.kind === "rules") - Number(a.kind === "rules") ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 30);
  }, [query, index]);

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("actions.rulesTitle")}
      description={t("actions.rulesDescription")}
      className="max-h-[88dvh] w-[min(94vw,46rem)] overflow-y-auto"
    >
      <div className="grid gap-3">
        <TextField
          label={t("actions.rulesSearch")}
          placeholder={t("actions.rulesPlaceholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setChosen(null);
          }}
          autoFocus
        />
        {chosen ? (
          <div className="grid gap-3">
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setChosen(null)}>
              {t("actions.rulesBack")}
            </Button>
            {index.status === "ready" && (
              <LinksProvider index={index.value}>
                <Entry kind={chosen.kind} entryKey={chosen.key} />
              </LinksProvider>
            )}
          </div>
        ) : (
          <>
            {query.trim() && found.length === 0 && index.status === "ready" && <p className="text-sm text-faint">{t("actions.rulesNone")}</p>}
            <ul className="grid gap-1" aria-label={t("actions.rulesResults")}>
              {found.map((e) => (
                <li key={e.key}>
                  <button
                    type="button"
                    onClick={() => setChosen({ kind: e.kind, key: e.key })}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left hover:bg-raised"
                  >
                    <span className="text-ink">{e.name}</span>
                    <Badge>{t(`compendium.kinds.${e.kind}` as "compendium.kinds.spells")}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}

function Entry({ kind, entryKey }: { kind: string; entryKey: string }) {
  const { t } = useTranslation();
  const entries = useKind(kind);
  if (entries.status === "loading") return <p className="text-sm text-faint">{t("actions.loading")}</p>;
  if (entries.status === "error") return <p className="text-sm text-danger">{entries.error.message}</p>;
  const entry = entries.value.get(entrySlug(entryKey)) ?? [...entries.value.values()].find((e) => e.key === entryKey);
  if (!entry) return <p className="text-sm text-faint">{t("compendium.notFound")}</p>;
  return (
    <article aria-label={entry.name} className="grid gap-3">
      <h3 className="font-display text-xl text-ink">{entry.name}</h3>
      <EntryView kind={kind} entry={entry} />
    </article>
  );
}
