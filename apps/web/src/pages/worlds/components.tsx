import { Link, useNavigate } from "@tanstack/react-router";
import { Button, Card, Checkbox, Dialog, TextArea, TextField, playMoment } from "@waystone/ui";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MentionTextArea } from "../mentions";
import { diff, parseList } from "../../data/merge";
import { type StoredWorld, type World, createWorld } from "../../data/worlds";
import { StorageError } from "../../storage";
import { VisibilityBadge } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

export function WorldCard({ world, campaignCount }: { world: StoredWorld; campaignCount?: number }) {
  const { t } = useTranslation();
  return (
    <Link to="/worlds/$worldId" params={{ worldId: world.data.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-2">
        <span className="font-display text-2xl break-words text-ink group-hover:text-arcane-ink">
          {world.data.name}
        </span>
        {world.data.summary && <p className="line-clamp-2 text-muted">{world.data.summary}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-sm text-faint">
          <VisibilityBadge visibility={world.data.visibility} />
          {campaignCount !== undefined && (
            <span>{t("worlds.campaignCount", { count: campaignCount })}</span>
          )}
        </div>
      </Card>
    </Link>
  );
}

export function CreateWorldDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const world = await createWorld({ name: name.trim(), summary: summary.trim() });
      playMoment("triumph", { origin: submitRef.current ?? undefined });
      onClose();
      void navigate({ to: "/worlds/$worldId", params: { worldId: world.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("worlds.createTitle")}
      description={t("worlds.createDescription")}
    >
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t("worlds.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        <TextArea
          label={t("fields.summary")}
          hint={t("fields.summaryHint")}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={2}
          maxLength={500}
        />
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy || !name.trim()}>
            {t("worlds.createTitle")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function draftOf(world: World) {
  return {
    name: world.name,
    summary: world.summary ?? "",
    description: world.description ?? "",
    tags: (world.tags ?? []).join(", "),
    players: world.visibility === "players",
    dmNotes: world.dmNotes ?? "",
  };
}

export function WorldForm({ world, onClose }: { world: StoredWorld; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => draftOf(world.data));
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const changes = diff<World>(world.data, {
    name: draft.name.trim(),
    summary: draft.summary.trim(),
    description: draft.description,
    tags: parseList(draft.tags),
    visibility: draft.players ? "players" : "dm",
    dmNotes: draft.dmNotes,
  });
  const labels: Record<string, string> = {
    name: t("fields.name"),
    summary: t("fields.summary"),
    description: t("fields.description"),
    tags: t("fields.tags"),
    visibility: t("fields.visibility"),
    dmNotes: t("fields.dmNotes"),
  };

  return (
    <DocumentEditor
      stored={world}
      changes={changes}
      onClose={onClose}
      fieldLabel={(f) => labels[f] ?? f}
      invalid={!draft.name.trim()}
    >
      <TextField
        label={t("fields.name")}
        value={draft.name}
        onChange={(e) => set("name", e.target.value)}
        required
        maxLength={200}
        autoFocus
      />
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
