import { Link } from "@tanstack/react-router";
import type { StashCoins, StashItem } from "@waystone/schema";
import { Button, Checkbox, Dialog, Menu, MenuItem, Select, TextField, cn } from "@waystone/ui";
import { Coins, Gem, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRules } from "../../content/rules";
import { type StoredCharacter, useCharacters } from "../../data/characters";
import {
  COIN_UNITS,
  type Coin,
  type Entry,
  addCoins,
  canPay,
  carriedBy,
  carriers,
  coinsText,
  giveCoins,
  giveItem,
  itemName,
  itemWeight,
  itemsText,
  namedCarriers,
  noCoins,
  putIn,
  splitCoins,
  takeFromBuild,
  takeOut,
  updateBuild,
  updateStash,
} from "../../data/stash";
import { useSessions } from "../../data/sessions";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { useItemNames } from "../quests/components";

/**
 * The party stash (#30): what the party owns together, on the campaign's Party tab (and, smaller,
 * in Play). Coins and items; give, split, spend or sell from it; who carries what (a character's
 * share counts on their sheet). Every change goes in its history, and in the session's log when
 * one is running.
 */

type Log = (type: string, data: Record<string, unknown>) => void;

/** What the stash needs around it: the party, item names and weights, the session it's used in. */
interface Kit {
  campaign: StoredCampaign;
  characters: StoredCharacter[];
  names: Map<string, string>;
  weightOf: (key: string) => number | undefined;
  needsAttunement: (key: string) => boolean;
  sessionId?: string;
  onLog?: Log;
}

export function useStashKit(campaign: StoredCampaign, sessionId?: string, onLog?: Log): Kit {
  const characters = useCharacters(campaign.data.id);
  const names = useItemNames();
  const rules = useRules();
  return useMemo(() => {
    const r = rules.status === "ready" ? rules.value : null;
    return {
      campaign,
      characters: characters.status === "ready" ? characters.docs : [],
      names,
      weightOf: (key: string) => r?.items.get(key)?.weight?.lb,
      needsAttunement: (key: string) => Boolean(r?.magicItems.get(key)?.attunement.required),
      ...(sessionId ? { sessionId } : {}),
      ...(onLog ? { onLog } : {}),
    };
  }, [campaign, characters, names, rules, sessionId, onLog]);
}

/** Record a change: in the stash (with its history entry) and, in a session, its log. */
async function record(kit: Kit, change: Parameters<typeof updateStash>[1], entry: Entry) {
  await updateStash(kit.campaign, change, { ...entry, ...(kit.sessionId ? { sessionId: kit.sessionId } : {}) });
  if (entry.visibility !== "dm") kit.onLog?.("stash.changed", { kind: entry.kind, ...(entry.what ? { what: entry.what } : {}), ...(entry.coins ? { coins: entry.coins } : {}), ...(entry.note ? { note: entry.note } : {}) });
}

const nameOf = (kit: Kit, id: string | undefined) => kit.characters.find((c) => c.data.id === id)?.data.name;

function CoinFields({ value, onChange, max }: { value: StashCoins; onChange: (c: StashCoins) => void; max?: StashCoins }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-5 gap-2">
      {COIN_UNITS.map((c) => (
        <TextField
          key={c}
          label={max ? t("stash.coinOf", { coin: c.toUpperCase(), count: max[c] ?? 0 }) : c.toUpperCase()}
          type="number"
          min={0}
          {...(max ? { max: max[c] ?? 0 } : {})}
          value={value[c] ? String(value[c]) : ""}
          onChange={(e) => onChange({ ...value, [c]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
        />
      ))}
    </div>
  );
}

function Who({ kit, chosen, onChange }: { kit: Kit; chosen: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {kit.characters.map((c) => {
        const on = chosen.includes(c.data.id);
        return (
          <button
            key={c.path}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? chosen.filter((x) => x !== c.data.id) : [...chosen, c.data.id])}
            className={cn("cursor-pointer rounded-full px-3 py-1 text-sm", on ? "bg-arcane/16 text-arcane-ink" : "border border-line-strong text-muted hover:text-ink")}
          >
            {c.data.name}
          </button>
        );
      })}
    </div>
  );
}

function Form({ title, description, onClose, onSubmit, children, submit, disabled }: { title: string; description?: string; onClose: () => void; onSubmit: () => Promise<void>; children: ReactNode; submit: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={title} {...(description ? { description } : {})}>
      <form onSubmit={(e) => void go(e)} className="grid gap-4">
        {children}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || disabled}>
            {submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Give an item to a character: into their equipment, attuned if it needs it and they want. */
function GiveDialog({ kit, item, onClose }: { kit: Kit; item: StashItem; onClose: () => void }) {
  const { t } = useTranslation();
  const [to, setTo] = useState(item.carriedBy ?? kit.characters[0]?.data.id ?? "");
  const [quantity, setQuantity] = useState(String(item.quantity));
  const needs = Boolean(item.item && kit.needsAttunement(item.item));
  const [attune, setAttune] = useState(needs);
  const who = kit.characters.find((c) => c.data.id === to);
  const attuned = (who?.data.build.equipment ?? []).map((e, i) => ({ e, i })).filter(({ e }) => e.attuned);
  const [end, setEnd] = useState("");
  const full = attuned.length >= 3;
  const n = Math.min(item.quantity, Math.max(1, Math.floor(Number(quantity) || 1)));
  const name = itemName(item, kit.names);
  return (
    <Form
      title={t("stash.giveTitle", { name })}
      description={t("stash.giveBody")}
      onClose={onClose}
      submit={t("stash.give")}
      disabled={!who || (attune && full && !end)}
      onSubmit={async () => {
        if (!who) return;
        await updateBuild(who, (b) => giveItem(b, item, n, attune && needs, attune && full && end ? Number(end) : undefined));
        await record(kit, (s) => takeOut(s, item.id, n), { kind: "given", what: itemsText([{ ...item, quantity: n }], kit.names), characters: [who.data.id], ...(item.visibility === "dm" ? { visibility: "dm" } : {}) });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <Select label={t("stash.to")} value={to} onChange={(e) => setTo(e.target.value)} options={kit.characters.map((c) => ({ value: c.data.id, label: c.data.name }))} />
        {item.quantity > 1 && <TextField label={t("stash.howMany")} type="number" min={1} max={item.quantity} value={quantity} onChange={(e) => setQuantity(e.target.value)} />}
      </div>
      {needs && who && (
        <div className="grid gap-2 rounded-md border border-line p-3">
          <p className="text-sm text-ink">{t("stash.needsAttunement")}</p>
          <Checkbox label={t("stash.attuneNow", { name: who.data.name, count: attuned.length })} checked={attune} onChange={(e) => setAttune(e.target.checked)} />
          {attune && full && (
            <Select
              label={t("stash.endAttunement")}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              options={[{ value: "", label: t("stash.chooseOne") }, ...attuned.map(({ e, i }) => ({ value: String(i), label: e.item ? (kit.names.get(e.item) ?? e.item) : (e.name ?? "?") }))]}
            />
          )}
        </div>
      )}
    </Form>
  );
}

/** Sold: the item (or some of it) leaves the stash, and its price comes in. */
function SellDialog({ kit, item, onClose }: { kit: Kit; item: StashItem; onClose: () => void }) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<Coin>("gp");
  const n = Math.min(item.quantity, Math.max(1, Math.floor(Number(quantity) || 1)));
  const price = Math.max(0, Math.floor(Number(amount) || 0));
  return (
    <Form
      title={t("stash.sellTitle", { name: itemName(item, kit.names) })}
      onClose={onClose}
      submit={t("stash.sell")}
      onSubmit={() =>
        record(kit, (s) => ({ ...takeOut(s, item.id, n), coins: addCoins(s.coins, { [unit]: price }) }), {
          kind: "sold",
          what: itemsText([{ ...item, quantity: n }], kit.names),
          ...(price ? { coins: { [unit]: price } } : {}),
          ...(item.visibility === "dm" ? { visibility: "dm" as const } : {}),
        })
      }
    >
      <div className="grid gap-4 sm:grid-cols-[7rem_1fr_6rem]">
        <TextField label={t("stash.howMany")} type="number" min={1} max={item.quantity} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <TextField label={t("stash.for")} type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        <Select label={t("stash.coin")} value={unit} onChange={(e) => setUnit(e.target.value as Coin)} options={COIN_UNITS.map((c) => ({ value: c, label: c.toUpperCase() }))} />
      </div>
    </Form>
  );
}

/** Spend coins from the stash, for something. */
function SpendDialog({ kit, onClose }: { kit: Kit; onClose: () => void }) {
  const { t } = useTranslation();
  const [coins, setCoins] = useState<StashCoins>({});
  const [note, setNote] = useState("");
  const have = kit.campaign.data.stash?.coins;
  const ok = !noCoins(coins) && canPay(have, coins);
  return (
    <Form
      title={t("stash.spendTitle")}
      onClose={onClose}
      submit={ok ? t("stash.spendThese", { coins: coinsText(coins) }) : t("stash.spend")}
      disabled={!ok}
      onSubmit={() => record(kit, (s) => ({ ...s, coins: addCoins(s.coins, coins, -1) }), { kind: "spent", coins, ...(note.trim() ? { note: note.trim() } : {}) })}
    >
      <CoinFields value={coins} onChange={setCoins} max={have ?? {}} />
      <TextField label={t("stash.whatFor")} placeholder={t("stash.whatForPlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
    </Form>
  );
}

/** Split coins from the stash between the characters ticked. */
function SplitDialog({ kit, onClose }: { kit: Kit; onClose: () => void }) {
  const { t } = useTranslation();
  const have = kit.campaign.data.stash?.coins ?? {};
  const [coins, setCoins] = useState<StashCoins>(have);
  const [who, setWho] = useState<string[]>(kit.characters.map((c) => c.data.id));
  const chosen = kit.characters.filter((c) => who.includes(c.data.id));
  const shares = chosen.length ? splitCoins(coins, chosen.length) : [];
  const ok = chosen.length > 0 && !noCoins(coins) && canPay(have, coins);
  return (
    <Form
      title={t("stash.splitTitle")}
      onClose={onClose}
      submit={t("stash.split")}
      disabled={!ok}
      onSubmit={async () => {
        await Promise.all(chosen.map((c, i) => updateBuild(c, (b) => giveCoins(b, shares[i]!))));
        await record(kit, (s) => ({ ...s, coins: addCoins(s.coins, coins, -1) }), { kind: "split", coins, characters: chosen.map((c) => c.data.id) });
      }}
    >
      <CoinFields value={coins} onChange={setCoins} max={have} />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm text-muted">{t("stash.between")}</legend>
        <Who kit={kit} chosen={who} onChange={setWho} />
      </fieldset>
      {ok && (
        <ul className="grid gap-1 rounded-md bg-raised px-3 py-2 text-sm">
          {chosen.map((c, i) => (
            <li key={c.path} className="flex justify-between gap-2">
              <span>{c.data.name}</span>
              <b className="font-mono text-success">{coinsText(shares[i])}</b>
            </li>
          ))}
        </ul>
      )}
    </Form>
  );
}

/** Coins put in by hand (found, paid, lent). */
function AddCoinsDialog({ kit, onClose }: { kit: Kit; onClose: () => void }) {
  const { t } = useTranslation();
  const [coins, setCoins] = useState<StashCoins>({});
  const [note, setNote] = useState("");
  return (
    <Form
      title={t("stash.addCoinsTitle")}
      onClose={onClose}
      submit={t("stash.putIn")}
      disabled={noCoins(coins)}
      onSubmit={() => record(kit, (s) => ({ ...s, coins: addCoins(s.coins, coins) }), { kind: "in", coins, ...(note.trim() ? { note: note.trim() } : {}) })}
    >
      <CoinFields value={coins} onChange={setCoins} />
      <TextField label={t("stash.whereFrom")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
    </Form>
  );
}

/** Who carries it: "" (nobody), a character ("c:<id>"), a named carrier ("n:<name>"), or a new name ("new"). */
function carrierValue(item: Pick<StashItem, "carriedBy" | "carrier">) {
  return item.carriedBy ? `c:${item.carriedBy}` : item.carrier ? `n:${item.carrier}` : "";
}

/** A new item (from the compendium, written in, or from a character's equipment), or an item's details. */
function ItemDialog({ kit, item, onClose }: { kit: Kit; item?: StashItem; onClose: () => void }) {
  const { t } = useTranslation();
  const [source, setSource] = useState<"compendium" | "written" | "character">(item ? (item.item ? "compendium" : "written") : "compendium");
  const [key, setKey] = useState(item?.item ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [weight, setWeight] = useState(item?.weight !== undefined ? String(item.weight) : "");
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [carrier, setCarrier] = useState(item ? carrierValue(item) : "");
  const [newCarrier, setNewCarrier] = useState("");
  const [secret, setSecret] = useState(item?.visibility === "dm");
  const [cover, setCover] = useState(item?.cover ?? "");
  const [from, setFrom] = useState(kit.characters[0]?.data.id ?? "");
  const [entry, setEntry] = useState("");
  const options = useMemo(() => [...kit.names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })), [kit.names]);
  const owner = kit.characters.find((c) => c.data.id === from);
  const owned = (owner?.data.build.equipment ?? []).map((e, i) => ({ e, i })).filter(({ e }) => e.item || (e.name && !COIN_UNITS.includes(e.name.trim().toLowerCase() as Coin)));
  const picked = source === "character" ? owned.find(({ i }) => String(i) === entry)?.e : undefined;
  const n = Math.max(1, Math.floor(Number(quantity) || 1));
  const carry = carrier === "new" ? (newCarrier.trim() ? { carrier: newCarrier.trim() } : {}) : carrier.startsWith("c:") ? { carriedBy: carrier.slice(2) } : carrier.startsWith("n:") ? { carrier: carrier.slice(2) } : {};
  const details = {
    ...(source === "compendium" ? { item: key } : source === "written" ? { name: name.trim(), ...(weight ? { weight: Math.max(0, Number(weight)) } : {}) } : picked?.item ? { item: picked.item } : { name: picked?.name ?? "" }),
    quantity: source === "character" ? Math.min(n, picked?.quantity ?? 1) : n,
    ...carry,
    ...(secret ? { visibility: "dm" as const, ...(cover.trim() ? { cover: cover.trim() } : {}) } : {}),
  };
  const valid = source === "compendium" ? Boolean(key) : source === "written" ? Boolean(name.trim()) : Boolean(picked);
  return (
    <Form
      title={item ? t("stash.editTitle", { name: itemName(item, kit.names) }) : t("stash.addItemTitle")}
      onClose={onClose}
      submit={item ? t("common.save") : t("stash.putIn")}
      disabled={!valid}
      onSubmit={async () => {
        if (item) {
          await updateStash(kit.campaign, (s) => ({ ...s, items: (s.items ?? []).map((x) => (x.id === item.id ? ({ id: x.id, ...details } as StashItem) : x)) }));
          return;
        }
        if (source === "character" && owner && picked) {
          await updateBuild(owner, (b) => takeFromBuild(b, Number(entry), details.quantity));
          await record(kit, (s) => putIn(s, [{ ...details, carriedBy: details.carriedBy ?? owner.data.id } as Omit<StashItem, "id">]), { kind: "from", what: itemsText([details], kit.names), characters: [owner.data.id] });
          return;
        }
        await record(kit, (s) => putIn(s, [details as Omit<StashItem, "id">]), { kind: "in", what: itemsText([details], kit.names), ...(secret ? { visibility: "dm" as const } : {}) });
      }}
    >
      {!item && (
        <div role="group" aria-label={t("stash.source")} className="flex flex-wrap gap-0.5 self-start rounded-md border border-line-strong p-0.5">
          {(["compendium", "written", "character"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)} className={cn("h-8 rounded-sm px-3 text-sm", source === s ? "bg-raised text-ink" : "text-muted hover:text-ink")}>
              {t(`stash.sources.${s}`)}
            </button>
          ))}
        </div>
      )}
      {source === "compendium" && <Select label={t("stash.item")} value={key} onChange={(e) => setKey(e.target.value)} options={[{ value: "", label: t("builder.choose") }, ...options]} />}
      {source === "written" && (
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <TextField label={t("stash.name")} placeholder={t("stash.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          <TextField label={t("stash.weight")} type="number" min={0} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
      )}
      {source === "character" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t("stash.fromWhom")} value={from} onChange={(e) => (setFrom(e.target.value), setEntry(""))} options={kit.characters.map((c) => ({ value: c.data.id, label: c.data.name }))} />
          <Select
            label={t("stash.item")}
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            options={[{ value: "", label: t("builder.choose") }, ...owned.map(({ e, i }) => ({ value: String(i), label: `${e.quantity > 1 ? `${e.quantity} × ` : ""}${e.item ? (kit.names.get(e.item) ?? e.item) : e.name}` }))]}
          />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-[7rem_1fr]">
        <TextField label={t("stash.howMany")} type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <Select
          label={t("stash.carriedBy")}
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          options={[
            { value: "", label: source === "character" && !item ? t("stash.stillThem") : t("stash.nobody") },
            ...kit.characters.map((c) => ({ value: `c:${c.data.id}`, label: c.data.name })),
            ...namedCarriers(kit.campaign.data.stash).map((n) => ({ value: `n:${n}`, label: n })),
            { value: "new", label: t("stash.newCarrier") },
          ]}
        />
      </div>
      {carrier === "new" && <TextField label={t("stash.carrierName")} placeholder={t("stash.carrierPlaceholder")} value={newCarrier} onChange={(e) => setNewCarrier(e.target.value)} maxLength={100} />}
      <Checkbox label={t("stash.secret")} hint={t("stash.secretHint")} checked={secret} onChange={(e) => setSecret(e.target.checked)} />
      {secret && <TextField label={t("stash.cover")} placeholder={t("stash.coverPlaceholder")} value={cover} onChange={(e) => setCover(e.target.value)} maxLength={200} />}
    </Form>
  );
}

type Open = { kind: "give" | "sell" | "edit"; item: StashItem } | { kind: "add" | "coins" | "split" | "spend" } | null;

/** The dialogs, opened from the stash or Play. */
function Dialogs({ kit, open, onClose }: { kit: Kit; open: Open; onClose: () => void }) {
  if (!open) return null;
  if (open.kind === "give") return <GiveDialog kit={kit} item={open.item} onClose={onClose} />;
  if (open.kind === "sell") return <SellDialog kit={kit} item={open.item} onClose={onClose} />;
  if (open.kind === "edit") return <ItemDialog kit={kit} item={open.item} onClose={onClose} />;
  if (open.kind === "add") return <ItemDialog kit={kit} onClose={onClose} />;
  if (open.kind === "coins") return <AddCoinsDialog kit={kit} onClose={onClose} />;
  if (open.kind === "split") return <SplitDialog kit={kit} onClose={onClose} />;
  return <SpendDialog kit={kit} onClose={onClose} />;
}

function carrierText(kit: Kit, item: StashItem, words: { someone: string; nobody: string }) {
  return item.carriedBy ? (nameOf(kit, item.carriedBy) ?? words.someone) : (item.carrier ?? words.nobody);
}

/** The whole stash, on the campaign's Party tab: its own card, as the mockup has it. */
export function PartyStashSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t, i18n } = useTranslation();
  const kit = useStashKit(campaign);
  const sessions = useSessions(campaign.data.id);
  const [open, setOpen] = useState<Open>(null);
  const stash = campaign.data.stash ?? {};
  const items = stash.items ?? [];
  const who = carriers(stash, kit.weightOf);
  const history = [...(stash.history ?? [])].reverse().slice(0, 30);
  const numberOf = (id?: string) => (id && sessions.status === "ready" ? sessions.docs.find((s) => s.data.id === id)?.data.number : undefined);
  const when = (h: HistoryEntry) => {
    const n = numberOf(h.sessionId);
    return n !== undefined ? t("stash.sessionShort", { n }) : new Date(h.at).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
  };
  const words = { someone: t("stash.someone"), nobody: t("stash.nobody") };
  return (
    <section aria-labelledby="party-stash" className="grid min-w-0 gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="party-stash" className="font-display text-2xl text-ink">
          {t("stash.title")}
        </h2>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setOpen({ kind: "add" })}>
              <Plus />
              {t("stash.addItem")}
            </Button>
            <Button size="sm" onClick={() => setOpen({ kind: "coins" })}>
              <Plus />
              {t("stash.addCoins")}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <dl aria-label={t("stash.coins")} className="grid min-w-0 flex-[1_1_20rem] grid-cols-5 gap-2">
          {COIN_UNITS.map((c) => (
            <div key={c} className={cn("rounded-md bg-raised px-2 py-2 text-center", c === "gp" && "ring-1 ring-warning/40")}>
              <dt className={cn("text-[0.7rem] tracking-[0.12em] uppercase", c === "gp" ? "text-warning" : "text-faint")}>{c}</dt>
              <dd className={cn("font-mono text-lg", stash.coins?.[c] ? "text-ink" : "text-faint")}>{(stash.coins?.[c] ?? 0).toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        {editable && (
          <div className="grid gap-1.5">
            <Button size="sm" variant="primary" disabled={noCoins(stash.coins) || !kit.characters.length} onClick={() => setOpen({ kind: "split" })}>
              {t("stash.splitCoins")}
            </Button>
            <Button size="sm" disabled={noCoins(stash.coins)} onClick={() => setOpen({ kind: "spend" })}>
              {t("stash.spend")}
            </Button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-sm text-faint">{t("stash.noItems")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-night/60 text-left text-xs font-bold tracking-[0.06em] text-faint uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">{t("stash.item")}</th>
                <th scope="col" className="w-16 px-3 py-2">{t("stash.qty")}</th>
                <th scope="col" className="px-3 py-2">{t("stash.carriedByWeight")}</th>
                {editable && <th scope="col" className="w-px px-3 py-2"><span className="sr-only">{t("stash.actions")}</span></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((x) => {
                const lb = Math.round(itemWeight(x, kit.weightOf) * x.quantity * 100) / 100;
                const name = itemName(x, kit.names);
                return (
                  <tr key={x.id} aria-label={name} className={cn("border-t border-line", x.visibility === "dm" && "bg-arcane/5")}>
                    <td className="px-3 py-2.5">
                      <span className={x.item ? "text-arcane-ink" : "text-ink"}>{name}</span>
                      {x.visibility === "dm" && (
                        <span className="ml-2 inline-block rounded border border-dashed border-arcane/70 px-1.5 text-xs text-arcane-ink">{x.cover ? t("stash.shownAs", { cover: x.cover }) : t("common.dmOnly")}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-ink">{x.quantity}</td>
                    <td className="px-3 py-2.5 text-muted">
                      {x.carriedBy || x.carrier ? carrierText(kit, x, words) : <span className="text-faint">{words.nobody}</span>}
                      {lb > 0 && <span className="text-faint"> · {t("stash.lb", { lb })}</span>}
                    </td>
                    {editable && (
                      <td className="px-3 py-2">
                        <span className="flex items-center justify-end gap-1">
                          <Button size="sm" disabled={!kit.characters.length} onClick={() => setOpen({ kind: "give", item: x })} aria-label={t("stash.giveNamed", { name })}>
                            {t("stash.giveShort")}
                          </Button>
                          <Menu
                            align="end"
                            trigger={
                              <Button size="icon" variant="ghost" aria-label={t("stash.moreNamed", { name })}>
                                <MoreHorizontal />
                              </Button>
                            }
                          >
                            <MenuItem icon={<Coins />} onSelect={() => setOpen({ kind: "sell", item: x })}>
                              {t("stash.sold")}
                            </MenuItem>
                            <MenuItem icon={<Pencil />} onSelect={() => setOpen({ kind: "edit", item: x })}>
                              {t("stash.edit")}
                            </MenuItem>
                            <MenuItem
                              icon={<Trash2 />}
                              onSelect={() => void updateStash(campaign, (s) => takeOut(s, x.id, x.quantity), { kind: "removed", what: itemsText([x], kit.names), ...(x.visibility === "dm" ? { visibility: "dm" } : {}) })}
                            >
                              {t("stash.remove")}
                            </MenuItem>
                          </Menu>
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {who.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="text-faint">{t("stash.carrying")}</span>
          {who.map((w) => (
            <span key={w.character ?? `n:${w.carrier}`} className="rounded-full bg-raised px-2.5 py-0.5">
              {t("stash.carrierWeight", { who: w.character ? (nameOf(kit, w.character) ?? words.someone) : w.carrier, lb: w.weight })}
            </span>
          ))}
        </p>
      )}

      {history.length > 0 && (
        <section aria-labelledby="stash-history" className="grid gap-1.5">
          <h3 id="stash-history" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
            {t("stash.history")}
          </h3>
          <ul className="grid gap-1 text-sm text-muted">
            {history.map((h) => (
              <li key={h.id} className="flex gap-2.5">
                <span className="w-12 shrink-0 font-mono text-xs leading-5 text-faint">{when(h)}</span>
                <span className={h.visibility === "dm" ? "opacity-70" : undefined}>
                  <HistoryLine entry={h} kit={kit} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialogs kit={kit} open={open} onClose={() => setOpen(null)} />
    </section>
  );
}

/** The stash in a few lines, beside a session's loot: the coins, how many items, a way to it. */
export function StashSummary({ campaign }: { campaign: StoredCampaign }) {
  const { t } = useTranslation();
  const stash = campaign.data.stash ?? {};
  const count = (stash.items ?? []).length;
  return (
    <section aria-labelledby="stash-summary" className="grid gap-2 rounded-xl border border-line bg-surface p-4">
      <h2 id="stash-summary" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("stash.title")}
      </h2>
      <p className="font-mono text-sm text-ink">{coinsText(stash.coins) || t("stash.noCoins")}</p>
      <p className="text-sm text-muted">{t("stash.itemCount", { count })}</p>
      <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "party" }} className="w-fit text-sm text-arcane-ink hover:underline">
        {t("stash.openStash")}
      </Link>
    </section>
  );
}

type HistoryEntry = NonNullable<NonNullable<StoredCampaign["data"]["stash"]>["history"]>[number];

/** A history entry, in words. */
function HistoryLine({ entry: h, kit }: { entry: HistoryEntry; kit: Pick<Kit, "characters"> }) {
  const { t } = useTranslation();
  const who = (h.characters ?? []).map((id) => kit.characters.find((c) => c.data.id === id)?.data.name ?? t("stash.someone")).join(", ");
  const coins = coinsText(h.coins);
  const what = h.kind === "sold" ? (h.what ?? "") : [h.what, coins].filter(Boolean).join(", ");
  const line = h.kind === "sold" && coins ? t("stash.entries.soldFor", { what, coins }) : t(`stash.entries.${h.kind}`, { what, coins, who });
  return <>{h.note ? `${line}${h.kind === "spent" ? ": " : " · "}${h.note}` : line}</>;
}

/** The stash at hand in Play: the coins, a few items, and Spend, Give and Sold. */
export function StashPanel({ campaign, sessionId, editable, onLog }: { campaign: StoredCampaign; sessionId: string; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const kit = useStashKit(campaign, sessionId, onLog);
  const [open, setOpen] = useState<Open>(null);
  const [choosing, setChoosing] = useState<"give" | "sell" | null>(null);
  const stash = campaign.data.stash ?? {};
  const items = stash.items ?? [];
  if (!items.length && noCoins(stash.coins) && !editable) return null;
  return (
    <section aria-labelledby="play-stash" className="grid gap-2 rounded-lg border border-line bg-surface px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="play-stash" className="flex items-center gap-1.5 text-xs font-bold tracking-[0.08em] text-faint uppercase [&_svg]:size-3.5">
          <Gem aria-hidden />
          {t("stash.title")}
        </h2>
        <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "party" }} className="text-xs text-arcane-ink hover:underline">
          {t("stash.open")}
        </Link>
      </div>
      <p className="font-mono text-sm text-ink">{coinsText(stash.coins) || t("stash.noCoins")}</p>
      {items.length > 0 && (
        <ul className="grid gap-0.5 text-sm text-muted">
          {items.slice(0, 4).map((x) => (
            <li key={x.id}>
              {choosing ? (
                <button type="button" onClick={() => (setOpen({ kind: choosing, item: x }), setChoosing(null))} className="cursor-pointer text-left text-arcane-ink hover:underline">
                  {itemsText([x], kit.names)}
                </button>
              ) : (
                <>
                  {itemsText([x], kit.names)}
                  {(x.carriedBy || x.carrier) && <span className="text-faint"> · {carrierText(kit, x, { someone: t("stash.someone"), nobody: t("stash.nobody") })}</span>}
                </>
              )}
            </li>
          ))}
          {items.length > 4 && <li className="text-faint">{t("stash.more", { count: items.length - 4 })}</li>}
        </ul>
      )}
      {choosing && <p className="text-xs text-faint">{t(choosing === "give" ? "stash.pickToGive" : "stash.pickToSell")}</p>}
      {editable && (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" disabled={noCoins(stash.coins)} onClick={() => setOpen({ kind: "spend" })}>
            {t("stash.spend")}
          </Button>
          <Button size="sm" aria-pressed={choosing === "give"} disabled={!items.length || !kit.characters.length} onClick={() => setChoosing((c) => (c === "give" ? null : "give"))}>
            {t("stash.giveShort")}
          </Button>
          <Button size="sm" aria-pressed={choosing === "sell"} disabled={!items.length} onClick={() => setChoosing((c) => (c === "sell" ? null : "sell"))}>
            {t("stash.sold")}
          </Button>
        </div>
      )}
      <Dialogs kit={kit} open={open} onClose={() => setOpen(null)} />
    </section>
  );
}

/** How much of the party's gear a character carries, for their sheet. */
export function useStashCarried(campaign: StoredCampaign | undefined, characterId: string): { weight: number; items: StashItem[] } {
  const rules = useRules();
  const r = rules.status === "ready" ? rules.value : null;
  const stash = campaign?.data.stash;
  return useMemo(
    () => ({ weight: carriedBy(stash, characterId, (k) => r?.items.get(k)?.weight?.lb), items: (stash?.items ?? []).filter((x) => x.carriedBy === characterId) }),
    [stash, characterId, r],
  );
}
