import { Link } from "@tanstack/react-router";
import { Button } from "@waystone/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCharacters } from "../../data/characters";
import type { StoredCampaign } from "../../data/worlds";
import { CharacterCard, CreateCharacterDialog, useCharacterSummary } from "../characters/components";
import { usePlayerNames } from "../characters/players";
import { CardGrid, CardGridSkeleton, LoadError, Section } from "../common";

/** The campaign's player characters. */
export function CharactersSection({ campaign, editable, compact = false }: { campaign: StoredCampaign; editable: boolean; compact?: boolean }) {
  const { t } = useTranslation();
  const characters = useCharacters(campaign.data.id);
  const playerName = usePlayerNames(campaign);
  const summary = useCharacterSummary();
  const [creating, setCreating] = useState(false);

  return (
    <Section
      title={t("characters.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("characters.new")}
          </Button>
        )
      }
    >
      {characters.status === "loading" && <CardGridSkeleton count={2} />}
      {characters.status === "error" && <LoadError error={characters.error} />}
      {characters.status === "ready" &&
        (characters.docs.length === 0 ? (
          <p className="text-faint">{t("characters.emptyCampaign")}</p>
        ) : compact ? (
          // Beside the party stash: one line each.
          <ul className="grid gap-2">
            {characters.docs.map((c) => (
              <li key={c.path}>
                <Link
                  to="/characters/$characterId"
                  params={{ characterId: c.data.id }}
                  className="grid rounded-lg border border-line bg-surface px-3 py-2.5 transition-colors hover:border-arcane/50 hover:bg-raised"
                >
                  <span className="truncate text-ink">{c.data.name}</span>
                  <span className="truncate text-sm text-muted">
                    {summary(c.data)}
                    {playerName(c.data.playerId) && <span className="text-faint"> · {playerName(c.data.playerId)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <CardGrid>
            {characters.docs.map((c) => (
              <CharacterCard key={c.path} character={c} playerName={playerName(c.data.playerId)} />
            ))}
          </CardGrid>
        ))}
      {creating && <CreateCharacterDialog campaigns={[campaign]} onClose={() => setCreating(false)} />}
    </Section>
  );
}
