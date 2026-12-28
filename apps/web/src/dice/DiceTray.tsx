import { Badge, Button, Select, TextField, cn, playMoment } from "@waystone/ui";
import { Dices, X } from "lucide-react";
import { type FormEvent, type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredCampaign, useCampaigns } from "../data/worlds";
import { useCanEdit, useLibrary } from "../library";
import { logEvent, useEventsChanged } from "../data/events";
import { type LoggedEvent, storage } from "../storage";
import { DiceError, type Roll, d20, roll as rollDice } from "./dice";

/**
 * The dice tray (PLANNING.md Phase 3): roll anything from anywhere. Rolls are logged to the
 * campaign's event log (ADR 0002 §event log) so a session's rolls can be read back later; in a
 * read-only library they are rolled but not kept.
 */

export type D20Mode = "normal" | "advantage" | "disadvantage";

export interface RollOptions {
  /** What was rolled, e.g. "Bryn: Perception". */
  label?: string;
  /** The campaign whose log it goes to (its folder); the tray's campaign otherwise. */
  stream?: string;
  characterId?: string;
  /** Where a natural 20 or 1 bursts from. */
  origin?: Element | null;
}

/** What a logged roll keeps (`type: "roll"`). */
export interface RollEvent extends Record<string, unknown> {
  /** Tells a roll shown at once from the same roll read back from the log. */
  rollId: string;
  expression: string;
  total: number;
  dice: [sides: number, value: number, kept: boolean][];
  natural?: 20 | 1;
  label?: string;
  characterId?: string;
  /** Rolled with real dice at the table and typed in: the total only, no dice faces. */
  table?: boolean;
  /** The DM's secret roll (PLANNING.md Phase 3.11): in the log, never in the tray the table may see. */
  secret?: boolean;
}

/** A roll made with real dice at the table, to log like the tray's own (`type: "roll"`). */
export function tableRoll(fields: { total: number; label?: string; expression?: string; natural?: 20 | 1; characterId?: string }): RollEvent {
  return {
    rollId: crypto.randomUUID().slice(0, 8),
    expression: fields.expression ?? "",
    total: fields.total,
    dice: [],
    table: true,
    ...(fields.natural ? { natural: fields.natural } : {}),
    ...(fields.label ? { label: fields.label } : {}),
    ...(fields.characterId ? { characterId: fields.characterId } : {}),
  };
}

interface DiceApi {
  roll: (expression: string, options?: RollOptions) => Roll | null;
  /** A d20 test with a bonus; Shift-click for Advantage, Alt-click for Disadvantage, else the tray's choice. */
  rollD20: (bonus: number, options?: RollOptions & { event?: { shiftKey: boolean; altKey: boolean } }) => Roll | null;
  open: boolean;
  setOpen: (open: boolean) => void;
}

const DiceContext = createContext<DiceApi | null>(null);

export function useDice(): DiceApi {
  const ctx = useContext(DiceContext);
  if (!ctx) throw new Error("useDice must be used inside <DiceProvider>");
  return ctx;
}

/** A campaign's folder: where its event log lives. */
export const campaignStream = (c: StoredCampaign) => c.path.slice(0, c.path.lastIndexOf("/"));

/** A roll made in this window, and the campaign log it went to (none when not logged). */
type Mine = RollEvent & { at: string; stream?: string };

const REMEMBERED = "waystone.dice.campaign";
const remembered = () => {
  try {
    return localStorage.getItem(REMEMBERED) ?? "";
  } catch {
    return "";
  }
};

const toEvent = (r: Roll, options: RollOptions): RollEvent => ({
  rollId: crypto.randomUUID().slice(0, 8),
  expression: r.expression,
  total: r.total,
  dice: r.dice.map((d) => [d.sides, d.value, d.kept]),
  ...(r.natural ? { natural: r.natural } : {}),
  ...(options.label ? { label: options.label } : {}),
  ...(options.characterId ? { characterId: options.characterId } : {}),
});

export function DiceProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { state } = useLibrary();
  const canLog = useCanEdit();
  const campaigns = useCampaigns();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<D20Mode>("normal");
  const [campaignId, setCampaignId] = useState(remembered);
  const [last, setLast] = useState<(RollEvent & { at: string }) | null>(null);
  /** This window's rolls: shown until the log has them (or always, when they aren't logged). */
  const [mine, setMine] = useState<Mine[]>([]);
  const [error, setError] = useState<string | null>(null);

  const list = campaigns.status === "ready" ? [...campaigns.docs].sort((a, b) => a.data.name.localeCompare(b.data.name)) : [];
  const campaign = list.find((c) => c.data.id === campaignId) ?? list.find((c) => c.data.status === "active") ?? list[0];
  const stream = campaign ? campaignStream(campaign) : undefined;

  const chooseCampaign = useCallback((id: string) => {
    setCampaignId(id);
    try {
      localStorage.setItem(REMEMBERED, id);
    } catch {
      // a private window: just not remembered
    }
  }, []);

  const roll = useCallback(
    (expression: string, options: RollOptions = {}) => {
      let result: Roll;
      try {
        result = rollDice(expression);
      } catch (err) {
        setError(err instanceof DiceError ? err.message : String(err));
        setOpen(true);
        return null;
      }
      setError(null);
      setOpen(true);
      if (result.natural) playMoment(result.natural === 20 ? "critical" : "fumble", { origin: options.origin ?? undefined });
      const target = options.stream ?? stream;
      if (options.stream) {
        // A roll from a character's sheet goes to their campaign: show that campaign's log.
        const id = list.find((c) => campaignStream(c) === options.stream)?.data.id;
        if (id && id !== campaign?.data.id) chooseCampaign(id);
      }
      const event = toEvent(result, options);
      const at = new Date().toISOString();
      setLast({ ...event, at });
      const logTo = canLog ? target : undefined;
      setMine((m) => [...m.slice(-49), { ...event, at, ...(logTo ? { stream: logTo } : {}) }]);
      if (logTo) void logEvent(logTo, "roll", event).catch(() => {}); // still shown from `mine`
      return result;
    },
    [stream, canLog, list, campaign, chooseCampaign],
  );

  const rollD20 = useCallback<DiceApi["rollD20"]>(
    (bonus, options = {}) => {
      const chosen: D20Mode = options.event?.shiftKey ? "advantage" : options.event?.altKey ? "disadvantage" : mode;
      setMode("normal"); // Advantage and Disadvantage are for one roll
      const label = options.label && chosen !== "normal" ? `${options.label} (${t(`dice.modes.${chosen}`)})` : options.label;
      return roll(d20(bonus, chosen), { ...options, ...(label ? { label } : {}) });
    },
    [mode, roll, t],
  );

  const api = useMemo<DiceApi>(() => ({ roll, rollD20, open, setOpen }), [roll, rollD20, open]);
  return (
    <DiceContext.Provider value={api}>
      {children}
      {open && state.status !== "loading" && (
        <DiceTray
          onClose={() => setOpen(false)}
          campaigns={list}
          campaign={campaign}
          onCampaign={chooseCampaign}
          mode={mode}
          onMode={setMode}
          last={last}
          error={error}
          mine={mine}
          canLog={canLog}
        />
      )}
    </DiceContext.Provider>
  );
}

const QUICK = [4, 6, 8, 10, 12, 20, 100];

function DiceTray({
  onClose,
  campaigns,
  campaign,
  onCampaign,
  mode,
  onMode,
  last,
  error,
  mine,
  canLog,
}: {
  onClose: () => void;
  campaigns: StoredCampaign[];
  campaign?: StoredCampaign;
  onCampaign: (id: string) => void;
  mode: D20Mode;
  onMode: (m: D20Mode) => void;
  last: (RollEvent & { at: string }) | null;
  error: string | null;
  mine: Mine[];
  canLog: boolean;
}) {
  const { t } = useTranslation();
  const dice = useDice();
  const [expression, setExpression] = useState("");
  const [history, setHistory] = useState<LoggedEvent<RollEvent>[]>([]);
  const stream = campaign ? campaignStream(campaign) : undefined;
  const panel = useRef<HTMLDivElement>(null);

  const reload = useRef(() => {});
  // The campaign's recent rolls, kept up to date as rolls are logged here or elsewhere.
  useEffect(() => {
    if (!stream) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    const load = () =>
      storage.readEvents(stream, { types: ["roll"], limit: 30, last: true }).then(
        (events) => !cancelled && setHistory((events as LoggedEvent<RollEvent>[]).filter((e) => !e.data.secret)),
        () => !cancelled && setHistory([]),
      );
    void load();
    reload.current = () => void load();
    return () => {
      cancelled = true;
    };
  }, [stream]);
  useEventsChanged(stream, () => reload.current());
  // This window's rolls show at once; the log (with other windows' rolls) catches up.
  const shown = useMemo(() => {
    const logged = history.map((e) => ({ ...e.data, at: e.ts }));
    const ids = new Set(logged.map((e) => e.rollId));
    // Rolls logged elsewhere belong to that campaign's history; unlogged ones show everywhere.
    const own = mine.filter((r) => !ids.has(r.rollId) && (!r.stream || r.stream === stream));
    return [...logged, ...own].sort((a, b) => a.at.localeCompare(b.at)).slice(-30).reverse();
  }, [history, mine, stream]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (expression.trim() && dice.roll(expression)) setExpression("");
  };
  const quick = (sides: number) => (sides === 20 ? dice.rollD20(0) : dice.roll(`1d${sides}`));

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={t("dice.title")}
      className="ws-fade fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 grid max-h-[min(40rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-2rem))] grid-rows-[auto_auto_1fr] gap-3 overflow-hidden rounded-xl border border-line-strong bg-raised p-4 shadow-panel"
    >
      <div className="flex items-center gap-2">
        <Dices className="size-5 text-arcane-ink" aria-hidden />
        <h2 className="flex-1 font-display text-xl text-ink">{t("dice.title")}</h2>
        <Button variant="ghost" size="icon" aria-label={t("dice.close")} onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="grid gap-3">
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((sides) => (
            <Button key={sides} size="sm" onClick={() => quick(sides)} aria-label={t("dice.rollOne", { sides })}>
              d{sides}
            </Button>
          ))}
        </div>
        <div role="radiogroup" aria-label={t("dice.nextD20")} className="flex gap-1 rounded-md border border-line p-0.5 text-sm">
          {(["normal", "advantage", "disadvantage"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => onMode(m)}
              className={cn("flex-1 cursor-pointer rounded-sm px-2 py-1", mode === m ? "bg-arcane/20 text-ink" : "text-muted hover:text-ink")}
            >
              {t(`dice.modes.${m}`)}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-end gap-2">
          <TextField
            className="flex-1"
            label={t("dice.expression")}
            placeholder="2d6 + 3"
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            error={error ?? undefined}
            spellCheck={false}
          />
          <Button type="submit" variant="primary">
            {t("dice.roll")}
          </Button>
        </form>
        {last && <RollCard roll={last} latest />}
        {campaigns.length > 0 ? (
          <Select
            label={t("dice.logTo")}
            value={campaign?.data.id ?? ""}
            onChange={(e) => onCampaign(e.target.value)}
            options={campaigns.map((c) => ({ value: c.data.id, label: c.data.name }))}
          />
        ) : null}
        {!canLog && <p className="text-xs text-faint">{t("dice.notLogged")}</p>}
      </div>

      <div className="min-h-0 overflow-y-auto">
        <h3 className="mb-1 text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("dice.history")}</h3>
        {shown.length ? (
          <ol className="grid gap-1" aria-label={t("dice.history")}>
            {shown.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rolls are shown in time order and never reordered
              <li key={`${r.at}-${i}`}>
                <RollCard roll={r} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-faint">{t("dice.noRolls")}</p>
        )}
      </div>
    </div>
  );
}

function RollCard({ roll, latest }: { roll: RollEvent & { at: string }; latest?: boolean }) {
  const { t } = useTranslation();
  const time = new Date(roll.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div className={cn("grid gap-1 rounded-md border border-line px-3 py-2", latest ? "bg-night/60" : "bg-surface/50")} aria-live={latest ? "polite" : undefined}>
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-muted">{roll.label ?? roll.expression}</span>
        {!latest && <span className="text-xs text-faint">{time}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("font-mono text-ink", latest ? "text-3xl" : "text-lg")} aria-label={t("dice.total", { total: roll.total })}>
          {roll.total}
        </span>
        {roll.natural && <Badge tone={roll.natural === 20 ? "success" : "danger"}>{t(roll.natural === 20 ? "dice.natural20" : "dice.natural1")}</Badge>}
        <span className="text-xs text-faint">
          {roll.table && `${t("dice.atTable")}${roll.expression ? ` · ${roll.expression}` : ""}`}
          {!roll.table && roll.label ? `${roll.expression}: ` : ""}
          {roll.dice.map(([sides, value, kept], i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: dice keep their rolled order
            <span key={i} className={cn("mr-1 font-mono", kept ? "text-muted" : "text-faint line-through")} title={`d${sides}`}>
              {value}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
