import { Link, useNavigate } from "@tanstack/react-router";
import type { Dnd5eClass } from "@waystone/schema";
import { Button, Card, Dialog, Select, TextField, playMoment } from "@waystone/ui";
import { UserRoundPlus } from "lucide-react";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIndex, useKind } from "../../content/api";
import { type Character, type StoredCharacter, createCharacter } from "../../data/characters";
import { usePlayers } from "../../data/players";
import { HOMEBREW_PACK } from "../../data/homebrew";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";

/** Content names by key, from the compendium index (small; no full rules needed for lists). */
export function useContentNames(): Map<string, string> {
  const index = useIndex();
  return useMemo(() => new Map(index.status === "ready" ? index.value.map((e) => [e.key, e.name]) : []), [index]);
}

/** "Level 3 Human Fighter 2 / Wizard 1" */
export function useCharacterSummary(): (c: Character) => string {
  const { t } = useTranslation();
  const names = useContentNames();
  return (c) => {
    const classes = c.build.classes;
    const level = classes.reduce((n, cls) => n + cls.level, 0);
    const classText =
      classes.length === 1
        ? (names.get(classes[0]?.key ?? "") ?? "")
        : classes.map((cls) => `${names.get(cls.key) ?? ""} ${cls.level}`).join(" / ");
    const species = c.build.species ? names.get(c.build.species.key) : undefined;
    return t("characters.summary", { level, species: species ?? "", classes: classText }).replace(/\s+/g, " ").trim();
  };
}

export function CharacterCard({ character, playerName }: { character: StoredCharacter; playerName?: string }) {
  const summary = useCharacterSummary();
  const c = character.data;
  return (
    <Link to="/characters/$characterId" params={{ characterId: c.id }} className="group block rounded-lg">
      <Card interactive className="grid h-full content-start gap-1">
        <span className="font-display text-2xl break-words text-ink group-hover:text-arcane-ink">{c.name}</span>
        <span className="text-muted">{summary(c)}</span>
        {playerName && <span className="text-sm text-faint">{playerName}</span>}
      </Card>
    </Link>
  );
}

/** A content name (species, item...), marked when it's the library's own (a homebrew "Elf" next to the SRD's). */
export const contentLabel = (s: { name: string; source?: { pack?: string } }, t: (key: "homebrew.badge") => string) =>
  s.source?.pack === HOMEBREW_PACK ? `${s.name} (${t("homebrew.badge")})` : s.name;

export function CreateCharacterDialog({ campaigns, onClose }: { campaigns: StoredCampaign[]; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const classes = useKind("classes");
  const species = useKind("species");
  const [campaignPath, setCampaignPath] = useState(campaigns[0]?.path ?? "");
  const campaign = campaigns.find((c) => c.path === campaignPath);
  const [name, setName] = useState("");
  const [classKey, setClassKey] = useState("");
  const [speciesKey, setSpeciesKey] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const classOptions =
    classes.status === "ready"
      ? [...classes.value.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.key, label: contentLabel(c, t) }))
      : [];
  const cls = classes.status === "ready" ? ([...classes.value.values()].find((c) => c.key === classKey) as unknown as Dnd5eClass | undefined) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!campaign || !cls) return;
    setBusy(true);
    setError(null);
    try {
      const character = await createCharacter(campaign, {
        name: name.trim(),
        cls,
        ...(speciesKey ? { speciesKey } : {}),
        ...(playerId ? { playerId } : {}),
      });
      playMoment("triumph", { origin: submitRef.current ?? undefined });
      onClose();
      void navigate({ to: "/characters/$characterId/build", params: { characterId: character.data.id } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("characters.createTitle")} description={t("characters.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t("characters.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        {campaigns.length > 1 && (
          <Select
            label={t("characters.campaign")}
            value={campaignPath}
            onChange={(e) => {
              setCampaignPath(e.target.value);
              setPlayerId("");
            }}
            options={campaigns.map((c) => ({ value: c.path, label: c.data.name }))}
          />
        )}
        <Select
          label={t("characters.class")}
          value={classKey}
          onChange={(e) => setClassKey(e.target.value)}
          options={[{ value: "", label: t("characters.chooseClass") }, ...classOptions]}
          required
        />
        <Select
          label={t("characters.species")}
          value={speciesKey}
          onChange={(e) => setSpeciesKey(e.target.value)}
          options={[
            { value: "", label: t("characters.chooseSpeciesLater") },
            ...(species.status === "ready"
              ? [...species.value.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ value: s.key, label: contentLabel(s, t) }))
              : []),
          ]}
        />
        {campaign && <PlayerSelect campaign={campaign} value={playerId} onChange={setPlayerId} />}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy || !name.trim() || !cls || !campaign}>
            <UserRoundPlus />
            {t("characters.createAndBuild")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Pick which of the campaign's players plays the character (or nobody yet). */
export function PlayerSelect({
  campaign,
  value,
  onChange,
}: {
  campaign: StoredCampaign;
  value: string;
  onChange: (playerId: string) => void;
}) {
  const { t } = useTranslation();
  const players = usePlayers(campaign);
  const options = players.status === "ready" ? players.docs.map((p) => ({ value: p.data.id, label: p.data.name })) : [];
  return (
    <Select
      label={t("characters.player")}
      hint={options.length === 0 ? t("characters.noPlayers") : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: "", label: t("characters.noPlayer") }, ...options]}
    />
  );
}
