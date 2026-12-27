import { Link } from "@tanstack/react-router";
import { Button } from "@waystone/ui";
import { Plus, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCharacters } from "../../data/characters";
import { type StoredCampaign, useCampaigns } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, PageHeader, Section } from "../common";
import { CharacterCard, CreateCharacterDialog } from "./components";
import { usePlayerNames } from "./players";

export function CharactersPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const characters = useCharacters();
  const campaigns = useCampaigns();
  const [creating, setCreating] = useState(false);
  const hasCampaigns = campaigns.status === "ready" && campaigns.docs.length > 0;

  return (
    <section className="grid gap-8">
      <PageHeader
        title={t("characters.title")}
        subtitle={t("characters.intro")}
        actions={
          canEdit &&
          hasCampaigns && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus />
              {t("characters.new")}
            </Button>
          )
        }
      />
      {(characters.status === "loading" || campaigns.status === "loading") && <CardGridSkeleton />}
      {characters.status === "error" && <LoadError error={characters.error} />}
      {characters.status === "ready" && campaigns.status === "ready" && characters.docs.length === 0 && (
        <EmptyState
          icon={<Users />}
          title={t("characters.empty.title")}
          body={hasCampaigns ? t("characters.empty.body") : t("characters.needCampaign")}
          action={
            !hasCampaigns && (
              <Link to="/campaigns" className="text-arcane-ink underline-offset-4 hover:underline">
                {t("campaigns.title")}
              </Link>
            )
          }
        />
      )}
      {characters.status === "ready" &&
        campaigns.status === "ready" &&
        campaigns.docs.map((campaign) => <CampaignGroup key={campaign.path} campaign={campaign} />)}
      {creating && campaigns.status === "ready" && (
        <CreateCharacterDialog campaigns={campaigns.docs} onClose={() => setCreating(false)} />
      )}
    </section>
  );
}

function CampaignGroup({ campaign }: { campaign: StoredCampaign }) {
  const characters = useCharacters(campaign.data.id);
  const playerName = usePlayerNames(campaign);
  if (characters.status !== "ready" || characters.docs.length === 0) return null;
  return (
    <Section title={campaign.data.name}>
      <CardGrid>
        {characters.docs.map((c) => (
          <CharacterCard key={c.path} character={c} playerName={playerName(c.data.playerId)} />
        ))}
      </CardGrid>
    </Section>
  );
}
