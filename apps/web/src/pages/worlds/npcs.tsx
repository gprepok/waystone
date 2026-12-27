import { Button } from "@waystone/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNpcs } from "../../data/npcs";
import type { StoredWorld } from "../../data/worlds";
import { CardGrid, CardGridSkeleton, LoadError, Section } from "../common";
import { CreateNpcDialog, NpcCard } from "../npcs/components";

/** The world's NPCs and creatures. */
export function NpcsSection({ world, editable }: { world: StoredWorld; editable: boolean }) {
  const { t } = useTranslation();
  const npcs = useNpcs(world.data.id);
  const [creating, setCreating] = useState(false);
  return (
    <Section
      title={t("npcs.title")}
      actions={
        editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            {t("npcs.new")}
          </Button>
        )
      }
    >
      {npcs.status === "loading" && <CardGridSkeleton count={2} />}
      {npcs.status === "error" && <LoadError error={npcs.error} />}
      {npcs.status === "ready" &&
        (npcs.docs.length === 0 ? (
          <p className="text-faint">{t("npcs.emptyWorld")}</p>
        ) : (
          <CardGrid>
            {npcs.docs.map((n) => (
              <NpcCard key={n.path} npc={n} />
            ))}
          </CardGrid>
        ))}
      {creating && <CreateNpcDialog worlds={[world]} onClose={() => setCreating(false)} />}
    </Section>
  );
}
