import { Link, useNavigate } from "@tanstack/react-router";
import type { Dnd5eMonster, EncounterMonster } from "@waystone/schema";
import { Badge, type BadgeTone, Button, Card, Checkbox, Select, TextArea, TextField } from "@waystone/ui";
import type { Difficulty } from "@waystone/system-dnd5e-2024";
import { Minus, Plus, Swords, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCharacters } from "../../data/characters";
import { type Encounter, type EncounterRating, type StoredEncounter, createEncounter, groupId, groupInfo, rateEncounter, useEncounters, bonusXp, isFight } from "../../data/encounters";
import { useLocations } from "../../data/locations";
import { diff, parseList } from "../../data/merge";
import { type Npc, useNpcs } from "../../data/npcs";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, Section } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";
import { MentionTextArea } from "../mentions";
import { useMonsters } from "../npcs/components";
import { RewardsEditor, rewardsValid } from "../quests/components";

const TONES: Record<Difficulty, BadgeTone> = { trivial: "neutral", low: "success", moderate: "warning", high: "danger", beyond: "danger" };

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[difficulty]}>{t(`encounters.difficulty.${difficulty}`)}</Badge>;
}

/** What an encounter needs to be rated: the compendium's monsters, the world's NPCs and the party. */
export function useRating(campaign: StoredCampaign) {
  const monsters = useMonsters();
  const npcs = useNpcs(campaign.data.worldId);
  const characters = useCharacters(campaign.data.id);
  return useMemo(() => {
    const byKey = new Map(monsters.map((m) => [m.key, m]));
    const npcById = new Map(npcs.status === "ready" ? npcs.docs.map((n) => [n.data.id, n.data]) : []);
    const party = characters.status === "ready" ? characters.docs.map((c) => c.data) : [];
    return {
      monsters: byKey,
      npcs: npcById,
      partySize: party.length,
      partyLevels: party.map((c) => c.build.classes.reduce((n, cls) => n + cls.level, 0)),
      rate: (e: Encounter) => rateEncounter(e, byKey, npcById, party),
    };
  }, [monsters, npcs, characters]);
}

/** The XP budget as a bar: the encounter's XP against Low, Moderate and High. */
export function BudgetMeter({ rating }: { rating: EncounterRating }) {
  const { t } = useTranslation();
  const { xp, budget } = rating;
  const scale = Math.max(budget.high * 1.15, xp * 1.05, 1);
  const at = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const marks = [
    ["low", budget.low],
    ["moderate", budget.moderate],
    ["high", budget.high],
  ] as const;
  return (
    <div className="grid gap-1">
      <div
        role="img"
        aria-label={t("encounters.meter", { xp: xp.toLocaleString(), low: budget.low, moderate: budget.moderate, high: budget.high })}
        className="relative h-2.5 rounded-full bg-night"
      >
        <span className="absolute inset-y-0 left-0 rounded-full bg-warning" style={{ width: at(xp) }} />
        {marks.map(([id, n]) => (
          <span key={id} className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: at(n) }} />
        ))}
      </div>
      <div className="relative h-4 text-xs text-muted" aria-hidden>
        {marks.map(([id, n]) => (
          <span key={id} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: at(n) }}>
            {t(`encounters.difficulty.${id}`)} {n.toLocaleString()}
          </span>
        ))}
      </div>
    </div>
  );
}

/** "4 Sahuagin, Captain Vex". */
export function monsterLine(e: Encounter, monsters: Map<string, Dnd5eMonster>, npcs: Map<string, Npc>): string {
  return (e.monsters ?? []).map((g) => `${g.count > 1 ? `${g.count} ` : ""}${groupInfo(g, monsters, npcs).name}`).join(", ");
}

export function EncounterCard({ encounter, rating, line }: { encounter: StoredEncounter; rating: EncounterRating; line: string }) {
  const { t } = useTranslation();
  const e = encounter.data;
  const fight = isFight(e);
  const bonus = bonusXp(e);
  const treasure = (e.treasure ?? []).filter((x) => x.type !== "xp").length;
  return (
    <Link to="/encounters/$encounterId" params={{ encounterId: e.id }} className="block">
      <Card interactive className="grid gap-2">
        <span className="font-display text-xl text-ink">{e.name}</span>
        <span className="text-sm text-muted">{fight ? line : t("encounters.treasureCount", { count: treasure })}</span>
        <span className="flex flex-wrap items-center gap-2">
          {e.found ? <Badge tone="success">{t("encounters.found")}</Badge> : fight ? <DifficultyBadge difficulty={rating.difficulty} /> : <Badge tone="ember">{t("encounters.noFight")}</Badge>}
          <span className="font-mono text-sm text-muted">
            {fight && bonus ? t("encounters.xpPlus", { xp: rating.xp.toLocaleString(), bonus: bonus.toLocaleString() }) : t("encounters.xp", { xp: (fight ? rating.xp : bonus).toLocaleString() })}
          </span>
          {e.status === "done" && !e.found && <Badge>{t("encounters.done")}</Badge>}
        </span>
      </Card>
    </Link>
  );
}

/** The campaign's Encounters tab. */
export function EncountersSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const encounters = useEncounters(campaign.data.id);
  const rating = useRating(campaign);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setError(null);
    try {
      const e = await createEncounter(campaign, { name: t("encounters.newName") });
      void navigate({ to: "/encounters/$encounterId", params: { encounterId: e.data.id }, search: { edit: "1" } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
    }
  };

  return (
    <Section
      title={t("encounters.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => void create()}>
            <Plus />
            {t("encounters.new")}
          </Button>
        )
      }
    >
      {error && <p className="text-danger">{error}</p>}
      {encounters.status === "loading" && <CardGridSkeleton count={2} />}
      {encounters.status === "error" && <LoadError error={encounters.error} />}
      {encounters.status === "ready" && encounters.docs.length === 0 && (
        <EmptyState icon={<Swords />} title={t("encounters.empty.title")} body={t("encounters.empty.body")} />
      )}
      {encounters.status === "ready" && encounters.docs.length > 0 && (
        <>
          <p className="text-sm text-muted">{t("encounters.forParty", { count: rating.partySize, levels: rating.partyLevels.join(", ") })}</p>
          {(["ready", "done"] as const).map((status) => {
            const docs = encounters.docs.filter((e) => e.data.status === status);
            if (!docs.length) return null;
            return (
              <section key={status} aria-label={t(`encounters.group.${status}`)} className="grid gap-3">
                <h3 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t(`encounters.group.${status}`)}</h3>
                <CardGrid>
                  {docs.map((e) => (
                    <EncounterCard key={e.path} encounter={e} rating={rating.rate(e.data)} line={monsterLine(e.data, rating.monsters, rating.npcs)} />
                  ))}
                </CardGrid>
              </section>
            );
          })}
        </>
      )}
    </Section>
  );
}

export function EncounterForm({ encounter, campaign, onClose }: { encounter: StoredEncounter; campaign: StoredCampaign; onClose: () => void }) {
  const { t } = useTranslation();
  const monsters = useMonsters();
  const npcs = useNpcs(campaign.data.worldId);
  const locations = useLocations(campaign.data.worldId);
  const rating = useRating(campaign);
  const e = encounter.data;
  const [draft, setDraft] = useState(() => ({
    name: e.name,
    summary: e.summary ?? "",
    locationId: e.locationId ?? "",
    done: e.status === "done",
    monsters: e.monsters ?? [],
    treasure: e.treasure ?? [],
    xp: e.xp ? String(e.xp) : "",
    tags: (e.tags ?? []).join(", "),
    players: e.visibility === "players",
    dmNotes: e.dmNotes ?? "",
  }));
  const [adding, setAdding] = useState("");
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setGroup = (i: number, g: EncounterMonster | null) => set("monsters", draft.monsters.flatMap((x, j) => (j === i ? (g ? [g] : []) : [x])));
  const changes = diff<Encounter>(e, {
    name: draft.name.trim(),
    summary: draft.summary.trim(),
    locationId: draft.locationId || undefined,
    status: draft.done ? "done" : "ready",
    monsters: draft.monsters,
    treasure: draft.treasure,
    xp: Math.max(0, Math.floor(Number(draft.xp) || 0)) || undefined,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
  });
  const preview = rating.rate({ ...e, monsters: draft.monsters });
  const npcList = npcs.status === "ready" ? npcs.docs : [];
  const add = () => {
    if (!adding) return;
    const [kind, value] = adding.split("|") as ["m" | "n", string];
    // Another of a creature already in it: count it up instead.
    const i = draft.monsters.findIndex((g) => (kind === "m" ? g.monster === value : g.npcId === value));
    if (i >= 0) setGroup(i, { ...draft.monsters[i]!, count: draft.monsters[i]!.count + 1 });
    else set("monsters", [...draft.monsters, { id: groupId(), count: 1, ...(kind === "m" ? { monster: value } : { npcId: value }) }]);
    setAdding("");
  };

  return (
    <DocumentEditor stored={encounter} changes={changes} onClose={onClose} fieldLabel={(f) => f} invalid={!draft.name.trim() || !rewardsValid(draft.treasure)}>
      <TextField label={t("fields.name")} value={draft.name} onChange={(ev) => set("name", ev.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextArea label={t("fields.summary")} hint={t("fields.summaryHint")} value={draft.summary} onChange={(ev) => set("summary", ev.target.value)} rows={2} maxLength={500} />
        <Select
          label={t("encounters.place")}
          value={draft.locationId}
          onChange={(ev) => set("locationId", ev.target.value)}
          options={[{ value: "", label: t("encounters.anywhere") }, ...(locations.status === "ready" ? locations.docs.map((l) => ({ value: l.data.id, label: l.data.name })) : [])]}
        />
      </div>

      <fieldset className="grid gap-3 rounded-lg border border-line bg-surface/60 p-4">
        <legend className="px-1 font-display text-lg text-arcane-ink">{t("encounters.monsters")}</legend>
        {draft.monsters.map((g, i) => {
          const info = groupInfo(g, rating.monsters, rating.npcs);
          return (
            <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md bg-raised px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="font-bold text-ink">{info.name}</span>{" "}
                <span className="text-sm text-muted">
                  {info.cr ? t("encounters.cr", { cr: info.cr }) : ""} {info.xp !== undefined ? t("encounters.xpEach", { xp: info.xp.toLocaleString() }) : t("encounters.xpUnknown")}
                </span>
              </span>
              <Button variant="ghost" size="icon" aria-label={t("encounters.fewer", { name: info.name })} disabled={g.count <= 1} onClick={() => setGroup(i, { ...g, count: g.count - 1 })}>
                <Minus />
              </Button>
              <span className="w-8 text-center font-mono text-ink" aria-label={t("encounters.countOf", { name: info.name, count: g.count })}>
                {g.count}
              </span>
              <Button variant="ghost" size="icon" aria-label={t("encounters.more", { name: info.name })} onClick={() => setGroup(i, { ...g, count: g.count + 1 })}>
                <Plus />
              </Button>
              <Button variant="ghost" size="icon" aria-label={t("encounters.remove", { name: info.name })} onClick={() => setGroup(i, null)}>
                <Trash2 />
              </Button>
            </div>
          );
        })}
        <div className="flex flex-wrap items-end gap-2">
          <Select
            className="min-w-64 flex-1"
            label={t("encounters.addMonster")}
            value={adding}
            onChange={(ev) => setAdding(ev.target.value)}
            options={[
              { value: "", label: t("builder.choose") },
              ...npcList.filter((n) => n.data.stats).map((n) => ({ value: `n|${n.data.id}`, label: t("encounters.npcOption", { name: n.data.name }) })),
              ...monsters.map((m) => ({ value: `m|${m.key}`, label: t("encounters.monsterOption", { name: m.name, cr: m.challenge.rating ?? "?" }) })),
            ]}
          />
          <Button onClick={add} disabled={!adding}>
            <Plus />
            {t("encounters.add")}
          </Button>
        </div>
        <div className="grid gap-1">
          <p className="text-sm">
            <span className="font-mono text-ink">{t("encounters.xp", { xp: preview.xp.toLocaleString() })}</span> · <DifficultyBadge difficulty={preview.difficulty} />
          </p>
          <BudgetMeter rating={preview} />
        </div>
      </fieldset>

      <TextField
        className="max-w-md"
        label={t("encounters.xpForResolving")}
        hint={draft.monsters.length ? t("encounters.xpForResolvingFight") : t("encounters.xpForResolvingHint", { xp: preview.budget.low.toLocaleString() })}
        type="number"
        min={0}
        max={1000000}
        value={draft.xp}
        onChange={(ev) => set("xp", ev.target.value)}
      />
      <RewardsEditor rewards={draft.treasure} onChange={(treasure) => set("treasure", treasure)} legend={t("encounters.treasure")} hint={t("encounters.treasureHint")} types={["item", "coins", "other"]} />
      <MentionTextArea label={t("encounters.tactics")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(ev) => set("dmNotes", ev.target.value)} rows={4} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(ev) => set("tags", ev.target.value)} />
      <Checkbox label={t("encounters.markDone")} hint={t("encounters.markDoneHint")} checked={draft.done} onChange={(ev) => set("done", ev.target.checked)} />
      <Checkbox label={t("fields.visibility")} hint={t("encounters.visibilityHint")} checked={draft.players} onChange={(ev) => set("players", ev.target.checked)} />
    </DocumentEditor>
  );
}
