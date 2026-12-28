import { Link, useNavigate } from "@tanstack/react-router";
import type { Dnd5eMonster, LightStatBlock } from "@waystone/schema";
import { Badge, type BadgeTone, Button, Card, Checkbox, Dialog, Select, TextArea, TextField, playMoment } from "@waystone/ui";
import { ABILITIES } from "@waystone/system-dnd5e-2024";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PictureField, usePictureDraft, worldFolder } from "../pictures";
import { MentionTextArea } from "../mentions";
import { useKind } from "../../content/api";
import { useFactions } from "../../data/factions";
import { useLocations } from "../../data/locations";
import { diff, parseList } from "../../data/merge";
import { ATTITUDES, type Attitude, NPC_STATUSES, type Npc, type NpcCategory, type NpcStatus, type StoredNpc, createNpc } from "../../data/npcs";
import type { StoredWorld } from "../../data/worlds";
import { StorageError } from "../../storage";
import { VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

const ATTITUDE_TONES: Record<Attitude, BadgeTone> = { friendly: "success", indifferent: "neutral", hostile: "danger" };

export function AttitudeBadge({ attitude }: { attitude?: Attitude }) {
  const { t } = useTranslation();
  if (!attitude) return null;
  return <Badge tone={ATTITUDE_TONES[attitude]}>{t(`npcs.attitudes.${attitude}`)}</Badge>;
}

export function NpcCard({ npc, worldName }: { npc: StoredNpc; worldName?: string }) {
  const { t } = useTranslation();
  const n = npc.data;
  return (
    <Link to="/bestiary/$npcId" params={{ npcId: n.id }} className="group block rounded-lg">
      <Card interactive className={n.status === "dead" ? "grid h-full content-start gap-2 opacity-70" : "grid h-full content-start gap-2"}>
        <div className="flex items-start justify-between gap-3">
          <span className="font-display text-xl break-words text-ink group-hover:text-arcane-ink">{n.name}</span>
          <Badge>{t(`npcs.categories.${n.category}`)}</Badge>
        </div>
        {(n.summary || n.stats?.creature) && <p className="line-clamp-2 text-muted">{n.summary || n.stats?.creature}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm text-faint">
          <AttitudeBadge attitude={n.attitude} />
          {n.status && n.status !== "alive" && <Badge tone="warning">{t(`npcs.statuses.${n.status}`)}</Badge>}
          {n.stats?.challenge && <span>{t("npcs.cr", { cr: n.stats.challenge.split(" ")[0] })}</span>}
          {worldName && <span>{worldName}</span>}
          <VisibilityBadge visibility={n.visibility} />
        </div>
      </Card>
    </Link>
  );
}

/** Compendium monsters for "start from a monster", by name. */
export function useMonsters(): Dnd5eMonster[] {
  const monsters = useKind("monsters");
  return useMemo(
    () =>
      monsters.status === "ready"
        ? ([...monsters.value.values()] as unknown as Dnd5eMonster[]).sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [monsters],
  );
}

export function CreateNpcDialog({
  worlds,
  monster: preset,
  onClose,
}: {
  worlds: StoredWorld[];
  /** Start from this monster (e.g. from its compendium page). */
  monster?: Dnd5eMonster;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const monsters = useMonsters();
  const [worldPath, setWorldPath] = useState(worlds[0]?.path ?? "");
  const [name, setName] = useState(preset?.name ?? "");
  const [category, setCategory] = useState<NpcCategory>(preset ? "creature" : "npc");
  const [monsterKey, setMonsterKey] = useState(preset?.key ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const world = worlds.find((w) => w.path === worldPath);
  const monster = preset?.key === monsterKey ? preset : monsters.find((m) => m.key === monsterKey);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!world) return;
    setBusy(true);
    setError(null);
    try {
      const npc = await createNpc(world, { name: name.trim(), category, ...(monster ? { monster } : {}) });
      playMoment("triumph", { origin: submitRef.current ?? undefined });
      onClose();
      void navigate({ to: "/bestiary/$npcId", params: { npcId: npc.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("npcs.createTitle")} description={t("npcs.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t("npcs.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("npcs.category")}
            value={category}
            onChange={(e) => setCategory(e.target.value as NpcCategory)}
            options={(["npc", "creature"] as const).map((c) => ({ value: c, label: t(`npcs.categories.${c}`) }))}
          />
          {worlds.length > 1 && (
            <Select
              label={t("campaigns.world")}
              value={worldPath}
              onChange={(e) => setWorldPath(e.target.value)}
              options={worlds.map((w) => ({ value: w.path, label: w.data.name }))}
            />
          )}
        </div>
        {!preset && (
          <Select
            label={t("npcs.fromMonster")}
            hint={t("npcs.fromMonsterHint")}
            value={monsterKey}
            onChange={(e) => {
              setMonsterKey(e.target.value);
              const m = monsters.find((x) => x.key === e.target.value);
              if (m && !name.trim()) setName(m.name);
            }}
            options={[{ value: "", label: t("npcs.noStatBlock") }, ...monsters.map((m) => ({ value: m.key, label: `${m.name} (${t("npcs.cr", { cr: m.challenge.rating })})` }))]}
          />
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy || !name.trim() || !world}>
            {t("npcs.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const STAT_TEXTS = ["creature", "armorClass", "initiative", "hitPoints", "speed", "skills", "senses", "languages", "challenge", "vulnerabilities", "resistances", "immunities", "gear"] as const;
const STAT_BLOCKS = ["traits", "actions", "bonusActions", "reactions", "legendaryActions"] as const;

function draftOf(n: Npc) {
  return {
    name: n.name,
    category: n.category,
    summary: n.summary ?? "",
    attitude: (n.attitude ?? "") as Attitude | "",
    status: (n.status ?? "") as NpcStatus | "",
    location: n.location ?? "",
    locationId: n.locationId ?? "",
    faction: n.faction ?? "",
    factionId: n.factionId ?? "",
    tags: (n.tags ?? []).join(", "),
    players: n.visibility === "players",
    description: n.description ?? "",
    dmNotes: n.dmNotes ?? "",
    stats: n.stats,
  };
}

/** Stat block texts without empty fields. */
function cleanStats(stats: LightStatBlock | undefined): LightStatBlock | undefined {
  if (!stats) return undefined;
  return Object.fromEntries(Object.entries(stats).filter(([, v]) => v !== "" && v !== undefined)) as LightStatBlock;
}

export function NpcForm({ npc, onClose }: { npc: StoredNpc; onClose: () => void }) {
  const { t } = useTranslation();
  const locations = useLocations(npc.data.worldId);
  const factions = useFactions(npc.data.worldId);
  const [draft, setDraft] = useState(() => draftOf(npc.data));
  const pictures = usePictureDraft(npc.data.picture);
  const saved = useRef(false);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setStat = (key: keyof LightStatBlock, value: unknown) =>
    setDraft((d) => (d.stats ? { ...d, stats: { ...d.stats, [key]: value } } : d));

  const changes = diff<Npc>(npc.data, {
    name: draft.name.trim(),
    category: draft.category,
    summary: draft.summary.trim(),
    picture: pictures.picture,
    attitude: draft.attitude || undefined,
    status: draft.status || undefined,
    location: draft.location.trim(),
    locationId: draft.locationId || undefined,
    faction: draft.faction.trim(),
    factionId: draft.factionId || undefined,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    description: draft.description,
    dmNotes: draft.dmNotes,
    stats: cleanStats(draft.stats),
  });
  const labels: Record<string, string> = { name: t("fields.name"), stats: t("npcs.statBlock"), description: t("fields.description"), dmNotes: t("fields.dmNotes") };

  return (
    <DocumentEditor
      stored={npc}
      changes={changes}
      onSaved={() => {
        saved.current = true;
        pictures.settle(true);
      }}
      onClose={() => {
        if (!saved.current) pictures.settle(false);
        onClose();
      }}
      fieldLabel={(f) => labels[f] ?? f}
      invalid={!draft.name.trim() || pictures.busy}
    >
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label={t("fields.name")} value={draft.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
        <Select
          label={t("npcs.category")}
          value={draft.category}
          onChange={(e) => set("category", e.target.value as NpcCategory)}
          options={(["npc", "creature"] as const).map((c) => ({ value: c, label: t(`npcs.categories.${c}`) }))}
        />
      </div>
      <TextArea label={t("fields.summary")} hint={t("fields.summaryHint")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} rows={2} maxLength={500} />
      <PictureField draft={pictures} world={worldFolder(npc.path)} label={t("pictures.portrait")} alt={draft.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t("npcs.attitude")}
          value={draft.attitude}
          onChange={(e) => set("attitude", e.target.value as Attitude | "")}
          options={[{ value: "", label: t("npcs.notSet") }, ...ATTITUDES.map((a) => ({ value: a, label: t(`npcs.attitudes.${a}`) }))]}
        />
        <Select
          label={t("npcs.status")}
          value={draft.status}
          onChange={(e) => set("status", e.target.value as NpcStatus | "")}
          options={[{ value: "", label: t("npcs.notSet") }, ...NPC_STATUSES.map((s) => ({ value: s, label: t(`npcs.statuses.${s}`) }))]}
        />
        <Select
          label={t("npcs.location")}
          value={draft.locationId}
          onChange={(e) => set("locationId", e.target.value)}
          options={[
            { value: "", label: t("npcs.notSet") },
            ...(locations.status === "ready" ? locations.docs.map((l) => ({ value: l.data.id, label: l.data.name })) : []),
          ]}
        />
        <TextField label={t("npcs.locationText")} hint={t("npcs.locationTextHint")} value={draft.location} onChange={(e) => set("location", e.target.value)} maxLength={200} />
        <Select
          label={t("npcs.faction")}
          value={draft.factionId}
          onChange={(e) => set("factionId", e.target.value)}
          options={[
            { value: "", label: t("npcs.notSet") },
            ...(factions.status === "ready" ? factions.docs.map((x) => ({ value: x.data.id, label: x.data.name })) : []),
          ]}
        />
        <TextField label={t("npcs.factionText")} hint={t("npcs.factionTextHint")} value={draft.faction} onChange={(e) => set("faction", e.target.value)} maxLength={200} />
      </div>
      <MentionTextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={draft.description} onChange={(e) => set("description", e.target.value)} rows={6} />
      <TextField label={t("fields.tags")} hint={t("fields.tagsHint")} value={draft.tags} onChange={(e) => set("tags", e.target.value)} />
      <Checkbox label={t("fields.visibility")} hint={t("fields.visibilityHint")} checked={draft.players} onChange={(e) => set("players", e.target.checked)} />
      <MentionTextArea label={t("fields.dmNotes")} hint={t("fields.dmNotesHint")} value={draft.dmNotes} onChange={(e) => set("dmNotes", e.target.value)} rows={4} />

      {draft.stats && (
        <fieldset className="grid gap-4 rounded-lg border border-line bg-surface/60 p-4">
          <legend className="px-1 font-display text-lg text-arcane-ink">{t("npcs.statBlock")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {STAT_TEXTS.map((key) => (
              <TextField key={key} label={t(`npcs.stats.${key}`)} value={draft.stats?.[key] ?? ""} onChange={(e) => setStat(key, e.target.value)} maxLength={500} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {ABILITIES.map((a) => (
              <TextField
                key={a}
                label={t(`compendium.monsters.abilities.${a}`)}
                type="number"
                min={1}
                max={30}
                value={draft.stats?.abilities[a] ?? 10}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 1 && n <= 30) setStat("abilities", { ...draft.stats!.abilities, [a]: n });
                }}
              />
            ))}
          </div>
          {STAT_BLOCKS.map((key) => (
            <TextArea
              key={key}
              label={t(`compendium.monsters.${key}`)}
              hint={t("npcs.statsMarkdownHint")}
              value={draft.stats?.[key] ?? ""}
              onChange={(e) => setStat(key, e.target.value)}
              rows={key === "actions" ? 6 : 3}
            />
          ))}
        </fieldset>
      )}
    </DocumentEditor>
  );
}
