import { Link, useNavigate } from "@tanstack/react-router";
import type { QuestObjective, QuestReward } from "@waystone/schema";
import { Badge, type BadgeTone, Button, Card, Checkbox, Dialog, Select, TextArea, TextField, cn } from "@waystone/ui";
import { ArrowDown, ArrowUp, EyeOff, Plus, ScrollText, Trash2 } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MentionTextArea } from "../mentions";
import { entrySlug, useIndex } from "../../content/api";
import { useLocations } from "../../data/locations";
import { diff, parseList } from "../../data/merge";
import { useNpcs } from "../../data/npcs";
import { COIN_UNITS, QUEST_STATUSES, type Quest, type QuestStatus, type StoredQuest, createQuest, newObjective, newReward, useQuests } from "../../data/quests";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { CardGrid, Section, VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

const STATUS_TONES: Record<QuestStatus, BadgeTone> = { active: "success", rumoured: "arcane", completed: "neutral", failed: "danger", abandoned: "warning" };

export function QuestStatusBadge({ status }: { status: QuestStatus }) {
  const { t } = useTranslation();
  return <Badge tone={STATUS_TONES[status]}>{t(`quests.statuses.${status}`)}</Badge>;
}

/** Compendium names of reward items, by key. */
export function useItemNames(): Map<string, string> {
  const index = useIndex();
  return useMemo(
    () => new Map(index.status === "ready" ? index.value.filter((e) => e.kind === "equipment" || e.kind === "magic-items").map((e) => [e.key, e.name]) : []),
    [index],
  );
}

/** A reward in words: "Trident of Fish Command", "500 gp", "300 XP", "A favour". */
export function RewardText({ reward, names }: { reward: QuestReward; names: Map<string, string> }) {
  const { t } = useTranslation();
  if (reward.type === "item") {
    const name = names.get(reward.item) ?? entrySlug(reward.item);
    const kind = reward.item.includes(":magic-item:") ? "magic-items" : "equipment";
    return (
      <>
        {reward.quantity > 1 && `${reward.quantity} × `}
        <Link to="/compendium/$kind/$slug" params={{ kind, slug: entrySlug(reward.item) }} className="text-arcane-ink underline decoration-arcane/40 underline-offset-3 hover:decoration-arcane">
          {name}
        </Link>
      </>
    );
  }
  if (reward.type === "coins") return <>{t("quests.coins", { amount: reward.amount.toLocaleString(), unit: reward.unit })}</>;
  if (reward.type === "xp") return <>{t("quests.xp", { amount: reward.amount.toLocaleString() })}</>;
  return <>{reward.text}</>;
}

export function QuestCard({ quest, giverName }: { quest: StoredQuest; giverName?: string }) {
  const { t } = useTranslation();
  const q = quest.data;
  const objectives = q.objectives ?? [];
  const done = objectives.filter((o) => o.done).length;
  return (
    <Link to="/quests/$questId" params={{ questId: q.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-2">
        <div className="flex items-start justify-between gap-3">
          <span className="font-display text-xl break-words text-ink group-hover:text-arcane-ink">{q.name}</span>
          <QuestStatusBadge status={q.status} />
        </div>
        {q.summary && <p className="line-clamp-2 text-muted">{q.summary}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm text-faint">
          {giverName && <span>{t("quests.givenBy", { name: giverName })}</span>}
          {objectives.length > 0 && <span>{t("quests.progress", { done, total: objectives.length })}</span>}
          {(q.rewards ?? []).length > 0 && <span>{t("quests.rewardCount", { count: q.rewards?.length ?? 0 })}</span>}
          <VisibilityBadge visibility={q.visibility} />
        </div>
      </Card>
    </Link>
  );
}

export function CreateQuestDialog({ campaign, onClose }: { campaign: StoredCampaign; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const npcs = useNpcs(campaign.data.worldId);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<QuestStatus>("active");
  const [giverId, setGiverId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const quest = await createQuest(campaign, { name: name.trim(), status, ...(giverId ? { giverId } : {}) });
      onClose();
      void navigate({ to: "/quests/$questId", params: { questId: quest.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("quests.createTitle")} description={t("quests.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField label={t("fields.name")} placeholder={t("quests.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} required maxLength={200} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t("quests.status")} value={status} onChange={(e) => setStatus(e.target.value as QuestStatus)} options={QUEST_STATUSES.map((s) => ({ value: s, label: t(`quests.statuses.${s}`) }))} />
          <GiverSelect npcs={npcs.status === "ready" ? npcs.docs : []} value={giverId} onChange={setGiverId} />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            <ScrollText />
            {t("quests.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function GiverSelect({ npcs, value, onChange }: { npcs: { data: { id: string; name: string } }[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <Select
      label={t("quests.giver")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: "", label: t("quests.noGiver") }, ...npcs.map((n) => ({ value: n.data.id, label: n.data.name }))]}
    />
  );
}

function draftOf(q: Quest) {
  return {
    name: q.name,
    status: q.status,
    summary: q.summary ?? "",
    description: q.description ?? "",
    giverId: q.giverId ?? "",
    locationIds: q.locationIds ?? [],
    objectives: q.objectives ?? [],
    rewards: q.rewards ?? [],
    tags: (q.tags ?? []).join(", "),
    players: q.visibility === "players",
    dmNotes: q.dmNotes ?? "",
  };
}

/** Move an entry up or down a list. */
function move<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j] as T, next[i] as T];
  return next;
}

export function QuestForm({ quest, worldId, onClose }: { quest: StoredQuest; worldId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const npcs = useNpcs(worldId);
  const locations = useLocations(worldId);
  const [draft, setDraft] = useState(() => draftOf(quest.data));
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setObjective = (i: number, o: QuestObjective | null) =>
    set("objectives", draft.objectives.flatMap((x, j) => (j === i ? (o ? [o] : []) : [x])));

  const objectives = draft.objectives.filter((o) => o.text.trim()).map((o) => ({ ...o, text: o.text.trim() }));
  const changes = diff<Quest>(quest.data, {
    name: draft.name.trim(),
    status: draft.status,
    summary: draft.summary.trim(),
    description: draft.description,
    giverId: draft.giverId || undefined,
    locationIds: draft.locationIds,
    objectives,
    rewards: draft.rewards,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
  });
  const labels: Record<string, string> = { objectives: t("quests.objectives"), rewards: t("quests.rewards"), status: t("quests.status") };

  return (
    <DocumentEditor stored={quest} changes={changes} onClose={onClose} fieldLabel={(f) => labels[f] ?? f} invalid={!draft.name.trim() || !rewardsValid(draft.rewards)}>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
        <Select label={t("quests.status")} value={draft.status} onChange={(e) => set("status", e.target.value as QuestStatus)} options={QUEST_STATUSES.map((s) => ({ value: s, label: t(`quests.statuses.${s}`) }))} />
      </div>
      <TextArea label={t("fields.summary")} hint={t("fields.summaryHint")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={500} />
      <MentionTextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={draft.description} onChange={(e) => set("description", e.target.value)} rows={6} />
      <GiverSelect npcs={npcs.status === "ready" ? npcs.docs : []} value={draft.giverId} onChange={(id) => set("giverId", id)} />

      {locations.status === "ready" && locations.docs.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">{t("quests.locations")}</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {locations.docs.map((l) => (
              <Checkbox
                key={l.path}
                label={l.data.name}
                checked={draft.locationIds.includes(l.data.id)}
                onChange={(e) => set("locationIds", e.target.checked ? [...draft.locationIds, l.data.id] : draft.locationIds.filter((x) => x !== l.data.id))}
              />
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="grid gap-3 rounded-lg border border-line bg-surface/60 p-4">
        <legend className="px-1 font-display text-lg text-arcane-ink">{t("quests.objectives")}</legend>
        {draft.objectives.length === 0 && <p className="text-sm text-faint">{t("quests.noObjectives")}</p>}
        {draft.objectives.map((o, i) => (
          <div key={o.id} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <TextField label={t("quests.objectiveN", { n: i + 1 })} value={o.text} onChange={(e) => setObjective(i, { ...o, text: e.target.value })} maxLength={500} />
            <Checkbox label={t("quests.secret")} checked={o.visibility === "dm"} onChange={(e) => setObjective(i, { ...o, visibility: e.target.checked ? "dm" : "players" })} />
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" aria-label={t("quests.moveUp")} disabled={i === 0} onClick={() => set("objectives", move(draft.objectives, i, -1))}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon" aria-label={t("quests.moveDown")} disabled={i === draft.objectives.length - 1} onClick={() => set("objectives", move(draft.objectives, i, 1))}>
                <ArrowDown />
              </Button>
              <Button variant="ghost" size="icon" aria-label={t("quests.removeObjective", { n: i + 1 })} onClick={() => setObjective(i, null)}>
                <Trash2 />
              </Button>
            </div>
          </div>
        ))}
        <div>
          <Button size="sm" onClick={() => set("objectives", [...draft.objectives, newObjective("")])}>
            <Plus />
            {t("quests.addObjective")}
          </Button>
        </div>
      </fieldset>

      <RewardsEditor rewards={draft.rewards} onChange={(rewards) => set("rewards", rewards)} />

      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("quests.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
      <MentionTextArea label={t("fields.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={4} />
    </DocumentEditor>
  );
}

/** Rewards (a quest's possible rewards, an encounter's treasure): items, coins, XP or anything else. */
const REWARD_TYPES = ["item", "coins", "xp", "other"] as const;

export function RewardsEditor({
  rewards,
  onChange,
  legend,
  hint,
  types = REWARD_TYPES,
  secrets = true,
}: {
  rewards: QuestReward[];
  onChange: (rewards: QuestReward[]) => void;
  legend?: string;
  hint?: string;
  /** The kinds of reward offered (a reward of another kind already there keeps its own). */
  types?: readonly QuestReward["type"][];
  /** Offer to keep each reward secret (not for loot found in front of the players). */
  secrets?: boolean;
}) {
  const { t } = useTranslation();
  const names = useItemNames();
  const itemOptions = useMemo(() => [...names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })), [names]);
  const setReward = (i: number, r: QuestReward | null) => onChange(rewards.flatMap((x, j) => (j === i ? (r ? [r] : []) : [x])));
  return (
  <fieldset className="grid gap-3 rounded-lg border border-line bg-surface/60 p-4">
    <legend className="px-1 font-display text-lg text-arcane-ink">{legend ?? t("quests.rewards")}</legend>
    <p className="-mt-1 text-sm text-muted">{hint ?? t("quests.rewardsHint")}</p>
    {rewards.map((r, i) => (
      <div key={r.id} className="grid items-end gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto_auto]">
        <Select
          label={t("quests.rewardType")}
          value={r.type}
          onChange={(e) => setReward(i, { ...newReward(e.target.value as QuestReward["type"]), id: r.id, visibility: r.visibility })}
          options={REWARD_TYPES.filter((type) => types.includes(type) || type === r.type).map((type) => ({ value: type, label: t(`quests.rewardTypes.${type}`) }))}
        />
        {r.type === "item" && (
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <Select label={t("quests.item")} value={r.item} onChange={(e) => setReward(i, { ...r, item: e.target.value })} options={[{ value: "", label: t("builder.choose") }, ...itemOptions]} />
            <TextField label={t("quests.quantity")} type="number" min={1} value={r.quantity} onChange={(e) => setReward(i, { ...r, quantity: Math.max(1, Number(e.target.value) || 1) })} />
          </div>
        )}
        {r.type === "coins" && (
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <TextField label={t("quests.amount")} type="number" min={1} value={r.amount} onChange={(e) => setReward(i, { ...r, amount: Math.max(1, Number(e.target.value) || 1) })} />
            <Select label={t("quests.unit")} value={r.unit} onChange={(e) => setReward(i, { ...r, unit: e.target.value as (typeof COIN_UNITS)[number] })} options={COIN_UNITS.map((u) => ({ value: u, label: u.toUpperCase() }))} />
          </div>
        )}
        {r.type === "xp" && <TextField label={t("quests.amount")} type="number" min={1} value={r.amount} onChange={(e) => setReward(i, { ...r, amount: Math.max(1, Number(e.target.value) || 1) })} />}
        {r.type === "other" && <TextField label={t("quests.rewardText")} placeholder={t("quests.rewardTextPlaceholder")} value={r.text} onChange={(e) => setReward(i, { ...r, text: e.target.value })} maxLength={500} />}
        {secrets && <Checkbox label={t("quests.secret")} checked={r.visibility === "dm"} onChange={(e) => setReward(i, { ...r, visibility: e.target.checked ? "dm" : "players" })} />}
        <Button variant="ghost" size="icon" aria-label={t("quests.removeReward", { n: i + 1 })} onClick={() => setReward(i, null)}>
          <Trash2 />
        </Button>
      </div>
    ))}
    <div className="flex flex-wrap gap-2">
      {types.map((type) => (
        <Button key={type} size="sm" onClick={() => onChange([...rewards, newReward(type)])}>
          <Plus />
          {t(`quests.addReward.${type}`)}
        </Button>
      ))}
    </div>
  </fieldset>  );
}

/** Whether every reward is filled in (an item chosen, a text written). */
export const rewardsValid = (rewards: QuestReward[]) => rewards.every((r) => (r.type === "item" ? !!r.item : r.type === "other" ? !!r.text.trim() : true));

/** "Secret" marker for objectives and rewards players don't see. */
export function SecretMark() {
  const { t } = useTranslation();
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-faint")} title={t("quests.secretHint")}>
      <EyeOff className="size-3.5" aria-hidden />
      {t("quests.secret")}
    </span>
  );
}

/** Quests linked to this page (given by an NPC, or set in a location). */
export function LinkedQuests({ title, filter }: { title: string; filter: (q: StoredQuest) => boolean }) {
  const quests = useQuests();
  if (quests.status !== "ready") return null;
  const linked = quests.docs.filter(filter);
  if (linked.length === 0) return null;
  return (
    <Section title={title}>
      <CardGrid>
        {linked.map((q) => (
          <QuestCard key={q.path} quest={q} />
        ))}
      </CardGrid>
    </Section>
  );
}
