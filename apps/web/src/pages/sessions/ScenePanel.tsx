import { Link } from "@tanstack/react-router";
import type { CampaignSecret } from "@waystone/schema";
import { Badge, Button, Card, Checkbox, Select, TextField } from "@waystone/ui";
import { MapPin, MessageCircle, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { focusIn, usePlayAction } from "./playActions";
import { type LocationNode, type StoredLocation, ancestors, locationTree, useLocations } from "../../data/locations";
import { ATTITUDES, type Attitude, type StoredNpc, useNpcs } from "../../data/npcs";
import { itemId } from "../../data/quests";
import { saveChanges } from "../../data/save";
import type { StoredCampaign } from "../../data/worlds";
import { Prose } from "../common";

/**
 * The scene (PLANNING.md Phase 3.4): where the party is, what to read out, who is there and what
 * can be found. Moving the party, meeting NPCs and finding clues are logged.
 */

type Log = (type: string, data: Record<string, unknown>) => void;

/** The world's places in tree order, indented, for a picker. */
function treeOptions(nodes: LocationNode[], depth = 0): { value: string; label: string }[] {
  return nodes.flatMap((n) => [
    { value: n.location.data.id, label: `${" ".repeat(depth)}${n.location.data.name}` },
    ...treeOptions(n.children, depth + 1),
  ]);
}

export function ScenePanel({ campaign, editable, onLog }: { campaign: StoredCampaign; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const locations = useLocations(campaign.data.worldId);
  const npcs = useNpcs(campaign.data.worldId);
  const places = locations.status === "ready" ? locations.docs : [];
  const here = places.find((l) => l.data.id === campaign.data.partyLocationId);
  const [choosing, setChoosing] = useState(false);
  usePlayAction(
    "move",
    () => {
      setChoosing(true);
      focusIn("scene-picker", "select");
    },
    editable && places.length > 0,
  );

  usePlayAction(
    "moveTo",
    (id) => {
      const to = places.find((l) => l.data.id === id);
      if (to) move(to);
    },
    editable,
  );
  const move = (to: StoredLocation) => {
    setChoosing(false);
    if (to.data.id === here?.data.id) return;
    void saveChanges(campaign, { partyLocationId: to.data.id });
    onLog("scene.enter", { locationId: to.data.id, name: to.data.name, ...(here ? { from: here.data.id } : {}) });
  };

  // One click away: where this place is, what's inside it, and its neighbours.
  const nearby = here
    ? [
        ...places.filter((l) => l.data.id === here.data.parentId),
        ...places.filter((l) => l.data.parentId === here.data.id),
        ...places.filter((l) => here.data.parentId && l.data.parentId === here.data.parentId && l.data.id !== here.data.id),
      ]
    : places.filter((l) => campaign.data.involves?.locations?.includes(l.data.id));

  return (
    <section aria-labelledby="scene-title" className="grid gap-4">
      <Card className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {here && ancestors(here, places).length > 0 && (
              <p className="text-sm text-faint">{ancestors(here, places).map((a) => a.data.name).join(" › ")}</p>
            )}
            <h2 id="scene-title" className="font-display text-2xl text-ink">
              {here ? (
                <Link to="/locations/$locationId" params={{ locationId: here.data.id }} className="hover:text-arcane-ink">
                  {here.data.name}
                </Link>
              ) : (
                t("scene.nowhere")
              )}
            </h2>
            {here && <p className="text-sm text-muted">{t(`locations.types.${here.data.type}`)}</p>}
          </div>
          {editable && places.length > 0 && (
            <Button onClick={() => setChoosing((c) => !c)} aria-expanded={choosing}>
              <MapPin />
              {t("scene.move")}
            </Button>
          )}
        </div>

        {choosing && <PlacePicker places={places} current={here?.data.id} onPick={move} />}
        {editable && nearby.length > 0 && !choosing && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t(here ? "scene.nearby" : "scene.campaignPlaces")}>
            <span className="text-sm text-faint">{t(here ? "scene.nearby" : "scene.campaignPlaces")}:</span>
            {nearby.map((l) => (
              <button
                key={l.data.id}
                type="button"
                onClick={() => move(l)}
                className="cursor-pointer rounded-full border border-line px-3 py-0.5 text-sm text-muted hover:border-arcane/60 hover:text-ink"
              >
                {l.data.name}
              </button>
            ))}
          </div>
        )}
        {places.length === 0 && locations.status === "ready" && <p className="text-sm text-faint">{t("scene.noPlaces")}</p>}

        {here?.data.readAloud && (
          <blockquote aria-label={t("locations.readAloud")} className="rounded-lg border border-dashed border-line-strong bg-night/60 px-4 py-3 italic">
            <Prose text={here.data.readAloud} />
          </blockquote>
        )}
        {here && !here.data.readAloud && here.data.summary && <p className="text-muted">{here.data.summary}</p>}
      </Card>

      {here && (
        <div className="flex flex-wrap items-start gap-4">
          <NpcsHere npcs={npcs.status === "ready" ? npcs.docs.filter((n) => n.data.locationId === here.data.id) : []} editable={editable} onLog={onLog} />
          <Secrets campaign={campaign} here={here} editable={editable} onLog={onLog} />
        </div>
      )}
    </section>
  );
}

function PlacePicker({ places, current, onPick }: { places: StoredLocation[]; current?: string; onPick: (l: StoredLocation) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(current ?? "");
  const chosen = places.find((l) => l.data.id === value);
  return (
    <form
      id="scene-picker"
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (chosen) onPick(chosen);
      }}
    >
      <Select
        className="min-w-64 flex-1"
        label={t("scene.moveTo")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        options={[{ value: "", label: t("builder.choose") }, ...treeOptions(locationTree(places))]}
      />
      <Button type="submit" variant="primary" disabled={!chosen || chosen.data.id === current}>
        {t("scene.go")}
      </Button>
    </form>
  );
}

function NpcsHere({ npcs, editable, onLog }: { npcs: StoredNpc[]; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  return (
    <Card className="grid min-w-0 flex-[1_1_18rem] content-start gap-2">
      <h3 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("scene.here")}</h3>
      {npcs.length === 0 && <p className="text-sm text-faint">{t("scene.nobody")}</p>}
      {npcs.map((n) => (
        <div key={n.path} className="flex flex-wrap items-center gap-2 rounded-md bg-raised px-3 py-2">
          <Link to="/bestiary/$npcId" params={{ npcId: n.data.id }} className="min-w-0 flex-1 truncate font-bold text-ink hover:text-arcane-ink">
            {n.data.name}
          </Link>
          {editable ? (
            <Select
              className="w-36"
              label={<span className="sr-only">{t("scene.attitudeOf", { name: n.data.name })}</span>}
              value={n.data.attitude ?? ""}
              onChange={(e) => {
                const to = (e.target.value || undefined) as Attitude | undefined;
                void saveChanges(n, { attitude: to });
                onLog("npc.attitude", { npcId: n.data.id, name: n.data.name, ...(n.data.attitude ? { from: n.data.attitude } : {}), ...(to ? { to } : {}) });
              }}
              options={[{ value: "", label: t("npcs.notSet") }, ...ATTITUDES.map((a) => ({ value: a, label: t(`npcs.attitudes.${a}`) }))]}
            />
          ) : (
            n.data.attitude && <Badge>{t(`npcs.attitudes.${n.data.attitude}`)}</Badge>
          )}
          {editable && (
            <Button size="sm" onClick={() => onLog("npc.met", { npcId: n.data.id, name: n.data.name })}>
              <MessageCircle />
              {t("scene.met")}
            </Button>
          )}
        </div>
      ))}
    </Card>
  );
}

function Secrets({ campaign, here, editable, onLog }: { campaign: StoredCampaign; here: StoredLocation; editable: boolean; onLog: Log }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [onlyHere, setOnlyHere] = useState(true);
  const all = campaign.data.secrets ?? [];
  // What can be found here, and what can be found anywhere.
  const shown = all.filter((s) => !s.locationId || s.locationId === here.data.id);
  const setSecrets = (secrets: CampaignSecret[]) => void saveChanges(campaign, { secrets });

  return (
    <Card className="grid min-w-0 flex-[1_1_18rem] content-start gap-2">
      <h3 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("scene.secrets")}</h3>
      {shown.length === 0 && <p className="text-sm text-faint">{t("scene.noSecrets")}</p>}
      {shown.map((s) => (
        <Checkbox
          key={s.id}
          label={s.text}
          hint={s.locationId ? undefined : t("scene.anywhere")}
          checked={s.found}
          disabled={!editable}
          onChange={(e) => {
            const found = e.target.checked;
            setSecrets(all.map((x) => (x.id === s.id ? { ...x, found } : x)));
            if (found) onLog("secret.found", { secretId: s.id, text: s.text, locationId: here.data.id });
          }}
        />
      ))}
      {editable && (
        <form
          className="grid gap-2 border-t border-line pt-3"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!text.trim()) return;
            setSecrets([...all, { id: itemId(), text: text.trim(), found: false, ...(onlyHere ? { locationId: here.data.id } : {}) }]);
            setText("");
          }}
        >
          <div className="flex items-end gap-2">
            <TextField className="flex-1" label={t("scene.newSecret")} placeholder={t("scene.newSecretPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} />
            <Button type="submit" size="sm" disabled={!text.trim()}>
              <Plus />
              {t("scene.addSecret")}
            </Button>
          </div>
          <Checkbox label={t("scene.onlyHere", { place: here.data.name })} checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} />
        </form>
      )}
    </Card>
  );
}
