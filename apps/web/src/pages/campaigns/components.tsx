import { Link, useNavigate } from "@tanstack/react-router";
import { Button, Card, Checkbox, Dialog, Select, TextArea, TextField, playMoment } from "@waystone/ui";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MentionTextArea } from "../mentions";
import { diff, parseList } from "../../data/merge";
import {
  CAMPAIGN_STATUSES,
  type Campaign,
  type CampaignStatus,
  type StoredCampaign,
  type StoredWorld,
  createCampaign,
} from "../../data/worlds";
import { StorageError } from "../../storage";
import { AdvancementField } from "./advancement";
import { StatusBadge, VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

export function CampaignCard({ campaign, worldName }: { campaign: StoredCampaign; worldName?: string }) {
  const c = campaign.data;
  return (
    <Link to="/campaigns/$campaignId" params={{ campaignId: c.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-2">
        <div className="flex items-start justify-between gap-3">
          <span className="font-display text-2xl break-words text-ink group-hover:text-arcane-ink">
            {c.name}
          </span>
          <StatusBadge status={c.status} />
        </div>
        {worldName && <span className="text-sm text-faint">{worldName}</span>}
        {c.summary && <p className="line-clamp-2 text-muted">{c.summary}</p>}
        <div className="mt-auto pt-2">
          <VisibilityBadge visibility={c.visibility} />
        </div>
      </Card>
    </Link>
  );
}

function useStatusOptions() {
  const { t } = useTranslation();
  return CAMPAIGN_STATUSES.map((s) => ({ value: s, label: t(`campaigns.statuses.${s}`) }));
}

export function CreateCampaignDialog({ worlds, onClose }: { worlds: StoredWorld[]; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const statusOptions = useStatusOptions();
  const [name, setName] = useState("");
  const [worldPath, setWorldPath] = useState(worlds[0]?.path ?? "");
  const [status, setStatus] = useState<CampaignStatus>("planning");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const world = worlds.find((w) => w.path === worldPath);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!world) return;
    setBusy(true);
    setError(null);
    try {
      const campaign = await createCampaign(world, { name: name.trim(), status });
      playMoment("triumph", { origin: submitRef.current ?? undefined });
      onClose();
      void navigate({ to: "/campaigns/$campaignId", params: { campaignId: campaign.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("campaigns.createTitle")}
      description={t("campaigns.createDescription")}
    >
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t("campaigns.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        {worlds.length > 1 && (
          <Select
            label={t("campaigns.world")}
            value={worldPath}
            onChange={(e) => setWorldPath(e.target.value)}
            options={worlds.map((w) => ({ value: w.path, label: w.data.name }))}
          />
        )}
        <Select
          label={t("campaigns.status")}
          value={status}
          onChange={(e) => setStatus(e.target.value as CampaignStatus)}
          options={statusOptions}
        />
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy || !name.trim() || !world}>
            {t("campaigns.createTitle")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function draftOf(c: Campaign) {
  return {
    name: c.name,
    status: c.status,
    summary: c.summary ?? "",
    description: c.description ?? "",
    levelMin: c.levelRange ? String(c.levelRange.min) : "",
    levelMax: c.levelRange ? String(c.levelRange.max) : "",
    tone: c.tone ?? "",
    themes: (c.themes ?? []).join(", "),
    startDate: c.startDate ?? "",
    inWorldDate: c.inWorldDate ?? "",
    tags: (c.tags ?? []).join(", "),
    players: c.visibility === "players",
    dmNotes: c.dmNotes ?? "",
    advancement: c.advancement ?? "milestone",
  };
}

/** Both bounds, or neither; one given means a single level. */
function levelRange(min: string, max: string): Campaign["levelRange"] {
  if (!min && !max) return undefined;
  const lo = Number(min || max);
  const hi = Number(max || min);
  return { min: lo, max: hi };
}

export function CampaignForm({ campaign, onClose }: { campaign: StoredCampaign; onClose: () => void }) {
  const { t } = useTranslation();
  const statusOptions = useStatusOptions();
  const [draft, setDraft] = useState(() => draftOf(campaign.data));
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const range = levelRange(draft.levelMin, draft.levelMax);
  const rangeInvalid = range !== undefined && range.min > range.max;
  const changes = diff<Campaign>(campaign.data, {
    name: draft.name.trim(),
    status: draft.status,
    summary: draft.summary.trim(),
    description: draft.description,
    levelRange: range,
    tone: draft.tone.trim(),
    themes: parseList(draft.themes),
    startDate: draft.startDate,
    inWorldDate: draft.inWorldDate.trim(),
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
    // Milestone is the default: left out of the file.
    advancement: draft.advancement === "xp" ? "xp" : undefined,
  });
  const labels: Record<string, string> = {
    name: t("fields.name"),
    status: t("campaigns.status"),
    summary: t("fields.summary"),
    description: t("fields.description"),
    levelRange: t("campaigns.levelRange"),
    tone: t("campaigns.tone"),
    themes: t("campaigns.themes"),
    startDate: t("campaigns.startDate"),
    inWorldDate: t("campaigns.inWorldDate"),
    tags: t("fields.tags"),
    visibility: t("fields.visibility"),
    dmNotes: t("fields.dmNotes"),
    advancement: t("campaigns.advancement.label"),
  };

  return (
    <DocumentEditor
      stored={campaign}
      changes={changes}
      onClose={onClose}
      fieldLabel={(f) => labels[f] ?? f}
      invalid={!draft.name.trim() || rangeInvalid}
    >
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField
          label={t("fields.name")}
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
          required
          maxLength={200}
          autoFocus
        />
        <Select
          label={t("campaigns.status")}
          value={draft.status}
          onChange={(e) => set("status", e.target.value as CampaignStatus)}
          options={statusOptions}
        />
      </div>
      <TextArea
        label={t("fields.summary")}
        hint={t("fields.summaryHint")}
        value={draft.summary}
        onChange={(e) => set("summary", e.target.value)}
        rows={2}
        maxLength={500}
      />
      <MentionTextArea
        label={t("fields.description")}
        hint={t("fields.descriptionHint")}
        value={draft.description}
        onChange={(e) => set("description", e.target.value)}
        rows={8}
      />
      <AdvancementField campaign={campaign} value={draft.advancement} onChange={(v) => set("advancement", v)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("campaigns.levelMin")}
          type="number"
          min={1}
          max={20}
          value={draft.levelMin}
          onChange={(e) => set("levelMin", e.target.value)}
          error={rangeInvalid ? t("campaigns.levelError") : undefined}
        />
        <TextField
          label={t("campaigns.levelMax")}
          type="number"
          min={1}
          max={20}
          value={draft.levelMax}
          onChange={(e) => set("levelMax", e.target.value)}
        />
        <TextField
          label={t("campaigns.tone")}
          placeholder={t("campaigns.tonePlaceholder")}
          value={draft.tone}
          onChange={(e) => set("tone", e.target.value)}
          maxLength={200}
        />
        <TextField
          label={t("campaigns.themes")}
          hint={t("fields.tagsHint")}
          value={draft.themes}
          onChange={(e) => set("themes", e.target.value)}
        />
        <TextField
          label={t("campaigns.startDate")}
          type="date"
          value={draft.startDate}
          onChange={(e) => set("startDate", e.target.value)}
        />
        <TextField
          label={t("campaigns.inWorldDate")}
          placeholder={t("campaigns.inWorldDatePlaceholder")}
          value={draft.inWorldDate}
          onChange={(e) => set("inWorldDate", e.target.value)}
          maxLength={200}
        />
      </div>
      <TextField
        label={t("fields.tags")}
        hint={t("fields.tagsHint")}
        value={draft.tags}
        onChange={(e) => set("tags", e.target.value)}
      />
      <Checkbox
        label={t("fields.visibility")}
        hint={t("fields.visibilityHint")}
        checked={draft.players}
        onChange={(e) => set("players", e.target.checked)}
      />
      <MentionTextArea
        label={t("fields.dmNotes")}
        hint={t("fields.dmNotesHint")}
        value={draft.dmNotes}
        onChange={(e) => set("dmNotes", e.target.value)}
        rows={5}
      />
    </DocumentEditor>
  );
}
