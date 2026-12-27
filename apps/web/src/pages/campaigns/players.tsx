import { Badge, Button, Card, Checkbox, Dialog, TextArea, TextField } from "@waystone/ui";
import { Plus, Trash2, UserRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { diff } from "../../data/merge";
import { type Player, type StoredPlayer, createPlayer, trashPlayer, usePlayers } from "../../data/players";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { CardGridSkeleton, ConfirmDialog, LoadError, Section } from "../common";
import { DocumentEditor } from "../editing/DocumentEditor";

/** The real people playing in a campaign. */
export function PlayersSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const players = usePlayers(campaign);
  const [adding, setAdding] = useState(false);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const editing = players.status === "ready" ? players.docs.find((p) => p.path === editingPath) : undefined;

  return (
    <Section
      title={t("players.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus />
            {t("players.add")}
          </Button>
        )
      }
    >
      {players.status === "loading" && <CardGridSkeleton count={2} />}
      {players.status === "error" && <LoadError error={players.error} />}
      {players.status === "ready" &&
        (players.docs.length === 0 ? (
          <p className="text-faint">{t("players.empty")}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {players.docs.map((p) => (
              <li key={p.path}>
                <PlayerCard player={p} onOpen={editable ? () => setEditingPath(p.path) : undefined} />
              </li>
            ))}
          </ul>
        ))}
      {adding && <AddPlayerDialog campaign={campaign} onClose={() => setAdding(false)} />}
      {editing && <EditPlayerDialog player={editing} onClose={() => setEditingPath(null)} />}
    </Section>
  );
}

function PlayerCard({ player, onOpen }: { player: StoredPlayer; onOpen?: () => void }) {
  const { t } = useTranslation();
  const p = player.data;
  const body = (
    <Card interactive={!!onOpen} className={p.active ? "flex items-center gap-3" : "flex items-center gap-3 opacity-70"}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line-strong bg-night text-arcane [&_svg]:size-5" aria-hidden>
        <UserRound />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 text-left">
        <span className="truncate font-display text-lg text-ink">{p.name}</span>
        {p.pronouns && <span className="truncate text-sm text-faint">{p.pronouns}</span>}
      </span>
      {!p.active && <Badge>{t("players.inactive")}</Badge>}
    </Card>
  );
  return onOpen ? (
    <button type="button" onClick={onOpen} className="block w-full cursor-pointer rounded-lg" aria-label={t("players.edit", { name: p.name })}>
      {body}
    </button>
  ) : (
    body
  );
}

function AddPlayerDialog({ campaign, onClose }: { campaign: StoredCampaign; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createPlayer(campaign, { name: name.trim(), pronouns: pronouns.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("players.addTitle")} description={t("players.addDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        <TextField
          label={t("players.pronouns")}
          placeholder={t("players.pronounsPlaceholder")}
          value={pronouns}
          onChange={(e) => setPronouns(e.target.value)}
          maxLength={64}
        />
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {t("players.add")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditPlayerDialog({ player, onClose }: { player: StoredPlayer; onClose: () => void }) {
  const { t } = useTranslation();
  const p = player.data;
  const [name, setName] = useState(p.name);
  const [pronouns, setPronouns] = useState(p.pronouns ?? "");
  const [active, setActive] = useState(p.active);
  const [notes, setNotes] = useState(p.dmNotes ?? "");
  const [removing, setRemoving] = useState(false);

  const changes = diff<Player>(p, { name: name.trim(), pronouns: pronouns.trim(), active, dmNotes: notes });
  const labels: Record<string, string> = {
    name: t("fields.name"),
    pronouns: t("players.pronouns"),
    active: t("players.active"),
    dmNotes: t("players.notes"),
  };

  if (removing) {
    return (
      <ConfirmDialog
        title={t("players.removeTitle", { name: p.name })}
        body={t("players.removeBody")}
        confirmLabel={t("players.remove")}
        busyLabel={t("common.deleting")}
        onConfirm={() => trashPlayer(player)}
        onClose={onClose}
        errorText={(err) => deleteErrorText(err, t)}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={p.name}>
      <DocumentEditor stored={player} changes={changes} onClose={onClose} fieldLabel={(f) => labels[f] ?? f} invalid={!name.trim()}>
        <TextField label={t("fields.name")} value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        <TextField
          label={t("players.pronouns")}
          placeholder={t("players.pronounsPlaceholder")}
          value={pronouns}
          onChange={(e) => setPronouns(e.target.value)}
          maxLength={64}
        />
        <Checkbox
          label={t("players.active")}
          hint={t("players.activeHint")}
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        <TextArea
          label={t("players.notes")}
          hint={t("players.notesHint")}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
        />
        <div>
          <Button variant="ghost" size="sm" onClick={() => setRemoving(true)}>
            <Trash2 />
            {t("players.remove")}
          </Button>
        </div>
      </DocumentEditor>
    </Dialog>
  );
}
