import { Link } from "@tanstack/react-router";
import type { CampaignInvolves } from "@waystone/schema";
import { Banner, Button, Checkbox, Dialog } from "@waystone/ui";
import { CircleAlert, MapPin, Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFactions, useLore } from "../../data/factions";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { saveChanges } from "../../data/save";
import type { StoredCampaign } from "../../data/worlds";
import { StorageError } from "../../storage";
import { CardGrid, Section } from "../common";
import { FactionCard, LoreRow } from "../factions/components";
import { LocationTypeBadge } from "../locations/components";
import { NpcCard } from "../npcs/components";

type Kind = "locations" | "npcs" | "factions" | "lore";

/** Set which of the world's locations, NPCs, factions or lore this campaign involves (merged with edits elsewhere). */
async function saveInvolves(campaign: StoredCampaign, kind: Kind, ids: string[]) {
  const make = (base: StoredCampaign) => {
    const involves: CampaignInvolves = { ...base.data.involves, [kind]: ids };
    if (!involves[kind]?.length) delete involves[kind];
    return { involves: Object.keys(involves).length ? involves : undefined };
  };
  const result = await saveChanges(campaign, make(campaign));
  // Someone changed the list meanwhile: apply ours on top of theirs.
  if (result.status === "conflict") await saveChanges(result.latest as StoredCampaign, make(result.latest as StoredCampaign));
}

interface Option {
  id: string;
  name: string;
  /** How it shows in the list (a card or a row). */
  view: ReactNode;
  card: boolean;
}

/** The world's locations, NPCs, factions or lore that this campaign involves. */
export function InvolvedSection({ campaign, kind, editable }: { campaign: StoredCampaign; kind: Kind; editable: boolean }) {
  const { t } = useTranslation();
  const worldId = campaign.data.worldId;
  const locations = useLocations(worldId);
  const npcs = useNpcs(worldId);
  const factions = useFactions(worldId);
  const lore = useLore(worldId);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = campaign.data.involves?.[kind] ?? [];

  const source = { locations, npcs, factions, lore }[kind];
  const loaded = source.status === "ready";
  const all: Option[] = !loaded
    ? []
    : kind === "locations"
      ? (locations.status === "ready" ? locations.docs : []).map((l) => ({
          id: l.data.id,
          name: l.data.name,
          card: false,
          view: (
            <Link to="/locations/$locationId" params={{ locationId: l.data.id }} className="group flex flex-1 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-raised/70">
              <MapPin className="size-4 text-arcane" aria-hidden />
              <span className="text-ink group-hover:text-arcane-ink">{l.data.name}</span>
              <LocationTypeBadge type={l.data.type} />
            </Link>
          ),
        }))
      : kind === "npcs"
        ? (npcs.status === "ready" ? npcs.docs : []).map((n) => ({ id: n.data.id, name: n.data.name, card: true, view: <NpcCard npc={n} /> }))
        : kind === "factions"
          ? (factions.status === "ready" ? factions.docs : []).map((f) => ({ id: f.data.id, name: f.data.name, card: true, view: <FactionCard faction={f} /> }))
          : (lore.status === "ready" ? lore.docs : []).map((l) => ({ id: l.data.id, name: l.data.name, card: false, view: <div className="flex-1"><LoreRow lore={l} /></div> }));
  const involved = all.filter((x) => ids.includes(x.id));
  const save = (next: string[]) =>
    saveInvolves(campaign, kind, next).catch((err: unknown) => setError(err instanceof StorageError ? err.message : String(err)));
  const remove = (id: string) => void save(ids.filter((i) => i !== id));

  return (
    <Section
      title={t(`campaigns.involves.${kind}`)}
      actions={
        editable && (
          <Button size="sm" onClick={() => setAdding(true)} disabled={!loaded || all.length === involved.length}>
            <Plus />
            {t(`campaigns.involves.add.${kind}`)}
          </Button>
        )
      }
    >
      <p className="max-w-[65ch] text-sm text-muted">{t(`campaigns.involves.hint.${kind}`)}</p>
      {error && <Banner tone="danger" icon={<CircleAlert />} title={t("editor.saveFailed")}>{error}</Banner>}
      {involved.length === 0 ? (
        <p className="text-faint">{all.length ? t(`campaigns.involves.none.${kind}`) : t(`campaigns.involves.emptyWorld.${kind}`)}</p>
      ) : involved[0]?.card ? (
        <CardGrid>
          {involved.map((x) => (
            <div key={x.id} className="relative">
              {x.view}
              {editable && <RemoveButton name={x.name} onClick={() => remove(x.id)} />}
            </div>
          ))}
        </CardGrid>
      ) : (
        <ul className="grid gap-1">
          {involved.map((x) => (
            <li key={x.id} className="flex items-center gap-2">
              {x.view}
              {editable && <RemoveButton name={x.name} onClick={() => remove(x.id)} inline />}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddDialog
          kind={kind}
          options={all.filter((x) => !ids.includes(x.id))}
          onAdd={(added) => save([...ids, ...added])}
          onClose={() => setAdding(false)}
        />
      )}
    </Section>
  );
}

function RemoveButton({ name, onClick, inline }: { name: string; onClick: () => void; inline?: boolean }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("campaigns.involves.remove", { name })}
      onClick={onClick}
      className={inline ? undefined : "absolute top-2 right-2"}
    >
      <X />
    </Button>
  );
}

function AddDialog({
  kind,
  options,
  onAdd,
  onClose,
}: {
  kind: Kind;
  options: { id: string; name: string }[];
  onAdd: (ids: string[]) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`campaigns.involves.add.${kind}`)}
      description={t(`campaigns.involves.hint.${kind}`)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={chosen.length === 0}
            onClick={() => {
              void onAdd(chosen);
              onClose();
            }}
          >
            {t("campaigns.involves.addChosen", { count: chosen.length })}
          </Button>
        </>
      }
    >
      <div className="grid max-h-80 gap-2 overflow-y-auto">
        {options.map((o) => (
          <Checkbox
            key={o.id}
            label={o.name}
            checked={chosen.includes(o.id)}
            onChange={(e) => setChosen((c) => (e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id)))}
          />
        ))}
      </div>
    </Dialog>
  );
}
