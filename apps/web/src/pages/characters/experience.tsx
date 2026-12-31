import { Link } from "@tanstack/react-router";
import type { XpEntry } from "@waystone/schema";
import { Badge, Button, Dialog, TextField, cn } from "@waystone/ui";
import { xpProgress } from "@waystone/system-dnd5e-2024";
import { ArrowUpCircle, History, PlusCircle } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StoredCharacter, useCharacters } from "../../data/characters";
import { addXp, characterLevel, xpOf } from "../../data/experience";
import { useSessions } from "../../data/sessions";
import { StorageError } from "../../storage";

/**
 * Experience points on the sheet and in Wrap-up (in a campaign that advances by XP): the way to
 * the next level, a story award or a correction, and where the XP came from.
 */

const n = (x: number) => x.toLocaleString();

/** The bar from the character's level to the next; `adding` shows XP about to be awarded. */
export function XpBar({ xp, level, adding = 0, className }: { xp: number; level: number; adding?: number; className?: string }) {
  const { t } = useTranslation();
  const now = xpProgress(xp, level);
  const then = xpProgress(xp + adding, level);
  const label = now.to === undefined ? t("xp.maxLevel") : t("xp.progress", { xp: n(xp), next: n(now.to), level: level + 1 });
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={now.from}
      aria-valuemax={now.to ?? now.from}
      aria-valuenow={Math.min(xp + adding, now.to ?? xp + adding)}
      className={cn("flex h-2 flex-1 overflow-hidden rounded-full bg-line", className)}
    >
      <div className={then.ready ? "bg-success" : "bg-arcane"} style={{ width: `${now.fraction * 100}%` }} />
      {adding > 0 && <div className="bg-success/70" style={{ width: `${(then.fraction - now.fraction) * 100}%` }} />}
    </div>
  );
}

/** "Ready for level 4", or how much XP is still needed. */
export function XpNext({ xp, level }: { xp: number; level: number }) {
  const { t } = useTranslation();
  const p = xpProgress(xp, level);
  if (p.to === undefined) return <span className="text-xs text-faint">{t("xp.maxLevel")}</span>;
  return p.ready ? <Badge tone="success">{t("xp.ready", { level: level + 1 })}</Badge> : <span className="text-xs text-faint">{t("xp.toNext", { xp: n(p.left), level: level + 1 })}</span>;
}

/** The sheet's Experience strip: the total, the bar, and (for the DM) Adjust XP and the history. */
export function ExperienceStrip({ character, canEdit }: { character: StoredCharacter; canEdit: boolean }) {
  const { t } = useTranslation();
  const c = character.data;
  const level = characterLevel(c);
  const xp = xpOf(c);
  const p = xpProgress(xp, level);
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="sheet-xp" className="grid gap-2 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="sheet-xp" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
          {t("xp.title")}
        </h2>
        <span className="font-mono text-lg font-semibold text-ink">{t("xp.total", { xp: n(xp) })}</span>
        <XpNext xp={xp} level={level} />
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(true)}>
          {canEdit ? <PlusCircle /> : <History />}
          {canEdit ? t("xp.adjust") : t("xp.history")}
        </Button>
      </div>
      <div className="flex items-center gap-3 font-mono text-xs text-faint">
        <span>{t("xp.levelAt", { level, xp: n(p.from) })}</span>
        <XpBar xp={xp} level={level} />
        {p.to !== undefined && <span>{t("xp.levelAt", { level: level + 1, xp: n(p.to) })}</span>}
      </div>
      {p.ready && canEdit && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {t("xp.readyHint", { level: level + 1 })}
          <Link to="/characters/$characterId/level-up" params={{ characterId: c.id }} className="inline-flex items-center gap-1 text-success hover:underline">
            <ArrowUpCircle className="size-4" aria-hidden />
            {t("characters.levelUp")}
          </Link>
        </p>
      )}
      {open && <ExperienceDialog character={character} canEdit={canEdit} onClose={() => setOpen(false)} />}
    </section>
  );
}

/** Add or take away XP (for this character and, if wanted, others in the party), and the history. */
function ExperienceDialog({ character, canEdit, onClose }: { character: StoredCharacter; canEdit: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const c = character.data;
  const party = useCharacters(c.campaignId);
  const others = party.status === "ready" ? party.docs.filter((o) => o.data.id !== c.id) : [];
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [also, setAlso] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = Math.floor(Number(amount));
  const valid = Number.isFinite(value) && value > 0 && value <= 1_000_000;
  const xp = xpOf(c);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const entry = { amount: sign * value, ...(reason.trim() ? { reason: reason.trim() } : {}) };
      await Promise.all([character, ...others.filter((o) => also.includes(o.data.id))].map((who) => addXp(who, entry)));
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t("xp.dialogTitle", { name: c.name })} description={t("xp.dialogBody", { xp: n(xp) })}>
      <form onSubmit={submit} className="grid gap-4">
        {canEdit && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div role="group" aria-label={t("xp.direction")} className="flex gap-0.5 rounded-md border border-line-strong p-0.5">
                {([1, -1] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={sign === s}
                    onClick={() => setSign(s)}
                    className={cn("h-9 rounded-sm px-3 text-sm", sign === s ? "bg-raised text-ink" : "text-muted hover:text-ink")}
                  >
                    {s === 1 ? t("xp.add") : t("xp.takeAway")}
                  </button>
                ))}
              </div>
              <TextField className="w-28" label={t("xp.amount")} type="number" min={1} max={1000000} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
              <TextField className="min-w-48 flex-1" label={t("xp.reason")} placeholder={t("xp.reasonPlaceholder")} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </div>
            {others.length > 0 && (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm text-muted">{t("xp.alsoTo")}</legend>
                <div className="flex flex-wrap gap-2">
                  {others.map((o) => {
                    const on = also.includes(o.data.id);
                    return (
                      <button
                        key={o.path}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setAlso((a) => (on ? a.filter((id) => id !== o.data.id) : [...a, o.data.id]))}
                        className={cn("rounded-full px-3 py-1 text-sm", on ? "bg-arcane/16 text-arcane-ink" : "border border-line-strong text-muted hover:text-ink")}
                      >
                        {o.data.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </>
        )}
        <XpHistory entries={c.xpHistory ?? []} campaignId={c.campaignId} />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {canEdit && valid && (
            <span className="mr-auto font-mono text-sm text-muted">
              {n(xp)} → <b className="text-ink">{t("xp.total", { xp: n(Math.max(0, xp + sign * value)) })}</b>
            </span>
          )}
          <Button variant="ghost" onClick={onClose}>
            {canEdit ? t("common.cancel") : t("common.close")}
          </Button>
          {canEdit && (
            <Button type="submit" variant="primary" disabled={busy || !valid}>
              {t(sign === 1 ? "xp.submitAdd" : "xp.submitTake", { xp: valid ? n(value) : "", count: 1 + also.length })}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** Where the XP came from, newest first. */
function XpHistory({ entries, campaignId }: { entries: XpEntry[]; campaignId: string }) {
  const { t } = useTranslation();
  const sessions = useSessions(campaignId);
  const sessionName = (id: string) => (sessions.status === "ready" ? sessions.docs.find((s) => s.data.id === id)?.data.name : undefined);
  const kind = (e: XpEntry) => {
    if (!e.sessionId) return e.amount < 0 ? t("xp.correction") : t("xp.storyAward");
    const parts = [...(e.fights ? [t("xp.fights", { count: e.fights })] : []), ...(e.quests ? [t("xp.quests", { count: e.quests })] : [])];
    return parts.join(", ") || t("xp.session");
  };
  return (
    <section aria-labelledby="xp-history" className="grid gap-1.5">
      <h3 id="xp-history" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("xp.history")}
      </h3>
      {entries.length === 0 ? (
        <p className="text-sm text-faint">{t("xp.noHistory")}</p>
      ) : (
        <ul className="max-h-64 overflow-y-auto rounded-md border border-line text-sm">
          {[...entries].reverse().map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex items-baseline gap-3 border-line px-3 py-2 not-first:border-t">
              <span className="min-w-0 flex-1 break-words text-ink">{e.reason ?? (e.sessionId && sessionName(e.sessionId)) ?? t("xp.noReason")}</span>
              <span className="text-xs text-faint">{kind(e)}</span>
              <b className={cn("w-20 text-right font-mono", e.amount < 0 ? "text-danger" : "text-ink")}>
                {e.amount > 0 ? "+" : ""}
                {n(e.amount)}
              </b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
