import { Button } from "@waystone/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCharacters } from "../../data/characters";
import type { StoredCampaign } from "../../data/worlds";
import { CharacterCard, CreateCharacterDialog } from "../characters/components";
import { usePlayerNames } from "../characters/players";
import { CardGrid, CardGridSkeleton, LoadError, Section } from "../common";

/** The campaign's player characters. */
export function CharactersSection({ campaign, editable }: { campaign: StoredCampaign; editable: boolean }) {
  const { t } = useTranslation();
  const characters = useCharacters(campaign.data.id);
  const playerName = usePlayerNames(campaign);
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
