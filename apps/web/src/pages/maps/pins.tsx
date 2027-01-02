import { Link } from "@tanstack/react-router";
import type { MapLabel, MapPin, MapPinLink } from "@waystone/schema";
import { Badge, Button, Checkbox, Select, TextArea, TextField, cn } from "@waystone/ui";
import { Anchor, Castle, DoorOpen, House, MapPin as MapPinIcon, Plus, Skull, Star, Swords, Tent, Trash2, TriangleAlert } from "lucide-react";
import { type PointerEvent, type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEncounters } from "../../data/encounters";
import { type LocationType, useLocations } from "../../data/locations";
import { type StoredWorldMap, pinsFor, updateMapItems, useMaps } from "../../data/maps";
import { useFactions } from "../../data/factions";
import { useNpcs } from "../../data/npcs";
import { useQuests } from "../../data/quests";
import { useCampaigns, useWorlds } from "../../data/worlds";
import { Prose } from "../common";
import { CreateLocationDialog } from "../locations/components";
import type { MapPoint, Overlay } from "./MapViewer";

/**
 * Pins and labels on a map (PLANNING.md Phase 3b, M3). A pin stands for a place, an NPC, an
 * encounter or a quest (or just a note), keeps its size on screen and opens what it stands for; a
 * label is a name written on the map, which grows and shrinks with it. Each is DM-only or shared.
 */

export const PIN_ICONS = {
  pin: MapPinIcon,
  tower: Castle,
  house: House,
  anchor: Anchor,
  door: DoorOpen,
  camp: Tent,
  fight: Swords,
  danger: TriangleAlert,
  skull: Skull,
  star: Star,
} as const;
export type PinIcon = keyof typeof PIN_ICONS;

export const PIN_COLORS = {
  violet: "#8d6bff",
  gold: "#e6b450",
  orange: "#ff9d5c",
  green: "#4fbf8a",
  red: "#e5566b",
  blue: "#5aa7e8",
} as const;
export type PinColor = keyof typeof PIN_COLORS;

/** A label's lettering, per 1000 picture pixels of the map's width: it is part of the map. */
const LABEL_SIZES = { small: 16, medium: 26, large: 42 } as const;

export type Selected = { kind: "pin" | "label" | "area"; id: string } | null;

/** What pins can stand for in a world, by kind: names to show and where they open. */
export function usePinTargets(worldId: string) {
  const locations = useLocations(worldId);
  const npcs = useNpcs(worldId);
  const campaigns = useCampaigns(worldId);
  const encounters = useEncounters();
  const quests = useQuests();
  const factions = useFactions(worldId);
  return useMemo(() => {
    const inWorld = new Set(campaigns.status === "ready" ? campaigns.docs.map((c) => c.data.id) : []);
    const list = (state: { status: string; docs?: { data: { id: string; name: string; campaignId?: string; worldId?: string } }[] }, campaignScoped: boolean) =>
      (state.status === "ready" ? (state.docs ?? []) : [])
        .filter((d) => !campaignScoped || inWorld.has(d.data.campaignId ?? ""))
        .map((d) => ({ id: d.data.id, name: d.data.name }));
    const byKind: Record<MapPinLink["kind"], { id: string; name: string }[]> = {
      location: list(locations, false),
      npc: list(npcs, false),
      encounter: list(encounters, true),
      quest: list(quests, true),
      faction: list(factions, false),
    };
    const names = new Map(Object.values(byKind).flatMap((l) => l.map((x) => [x.id, x.name] as const)));
    return { byKind, name: (link?: MapPinLink) => (link ? names.get(link.id) : undefined) };
  }, [locations, npcs, campaigns, encounters, quests, factions]);
}

export type PinTargets = ReturnType<typeof usePinTargets>;

/** Where a pin's link opens. */
export function PinLinkTo({ link, children, className }: { link: MapPinLink; children: ReactNode; className?: string }) {
  const props = { className };
  switch (link.kind) {
    case "location":
      return <Link to="/locations/$locationId" params={{ locationId: link.id }} {...props}>{children}</Link>;
    case "npc":
      return <Link to="/bestiary/$npcId" params={{ npcId: link.id }} {...props}>{children}</Link>;
    case "encounter":
      return <Link to="/encounters/$encounterId" params={{ encounterId: link.id }} {...props}>{children}</Link>;
    case "quest":
      return <Link to="/quests/$questId" params={{ questId: link.id }} {...props}>{children}</Link>;
    case "faction":
      return <Link to="/factions/$factionId" params={{ factionId: link.id }} {...props}>{children}</Link>;
  }
}

/**
 * A new place to link a pin or an area to, made from the map: named after it, inside the place
 * the map shows, and linked as soon as it's created (the map stays open).
 */
export function NewPlaceButton({ map, name, type, onCreated }: { map: StoredWorldMap; name: string; type?: LocationType; onCreated: (link: MapPinLink) => void }) {
  const { t } = useTranslation();
  const worlds = useWorlds();
  const locations = useLocations(map.data.worldId);
  const [open, setOpen] = useState(false);
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === map.data.worldId) : undefined;
  if (!world || locations.status !== "ready") return null;
  return (
    <>
      <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setOpen(true)}>
        <Plus />
        {t("maps.pins.newPlace")}
      </Button>
      {open && (
        <CreateLocationDialog
          world={world}
          locations={locations.docs}
          parentId={map.data.locationId}
          name={name}
          type={type}
          onCreated={(location) => onCreated({ kind: "location", id: location.data.id })}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** What a pin or an area stands for, chosen from the world's places, NPCs, factions, encounters and quests. */
export function LinkSelect({ link, targets, onChange }: { link?: MapPinLink | undefined; targets: PinTargets; onChange: (link: MapPinLink | undefined) => void }) {
  const { t } = useTranslation();
  const kinds: MapPinLink["kind"][] = ["location", "npc", "faction", "encounter", "quest"];
  return (
    <Select
      label={t("maps.pins.linksTo")}
      value={link ? `${link.kind}|${link.id}` : ""}
      onChange={(e) => {
        const [kind, id] = e.target.value.split("|") as [MapPinLink["kind"], string];
        onChange(e.target.value ? { kind, id } : undefined);
      }}
      options={[
        { value: "", label: t("maps.pins.justANote") },
        ...kinds.flatMap((kind) => targets.byKind[kind].map((x) => ({ value: `${kind}|${x.id}`, label: `${t(`maps.pins.kinds.${kind}`)}: ${x.name}` }))),
      ]}
    />
  );
}

export const pinLabel = (pin: MapPin, targets: PinTargets, unnamed: string) => pin.label || targets.name(pin.link) || unnamed;

/** Dragging a pin or label to a new place: it follows the pointer, and is saved when let go. */
function useDrag(overlay: Overlay, enabled: boolean, onMove: (to: MapPoint) => void, onClick: () => void) {
  const [at, setAt] = useState<MapPoint | null>(null);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  return {
    at,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (!enabled) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setStart({ x: e.clientX, y: e.clientY });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!start) return;
        if (at || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) setAt(overlay.toMap(e.clientX, e.clientY));
      },
      onPointerUp: () => {
        if (start && at) onMove(at);
        setStart(null);
        setAt(null);
      },
      onClick: (e: { stopPropagation: () => void }) => {
        e.stopPropagation();
        if (!at) onClick();
      },
    },
  };
}

export function PinMarker({ pin, label, overlay, selected, editing, onSelect, onMove }: { pin: MapPin; label: string; overlay: Overlay; selected: boolean; editing: boolean; onSelect: () => void; onMove: (to: MapPoint) => void }) {
  const { t } = useTranslation();
  const drag = useDrag(overlay, editing, onMove, onSelect);
  const Icon = PIN_ICONS[(pin.icon ?? "pin") as PinIcon];
  const color = PIN_COLORS[(pin.color ?? "violet") as PinColor];
  const at = drag.at ?? pin;
  return (
    <button
      type="button"
      data-map-item
      aria-label={pin.visibility === "dm" ? t("maps.pins.labelDm", { name: label }) : label}
      aria-pressed={selected}
      {...drag.handlers}
      className="absolute flex cursor-pointer items-end gap-1 border-0 bg-transparent p-0"
      style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: `translate(-14px, -100%) scale(${1 / overlay.scale})`, transformOrigin: "14px 100%", touchAction: "none" }}
    >
      <span
        aria-hidden
        className={cn("grid size-7 place-items-center rounded-full rounded-bl-none border-2 text-night shadow-panel [&_svg]:size-4", selected ? "border-white ring-2 ring-arcane" : "border-night/60", pin.visibility === "dm" && "border-dashed")}
        style={{ background: color, transform: "rotate(-45deg)" }}
      >
        <Icon style={{ transform: "rotate(45deg)" }} />
      </span>
      <span aria-hidden className="mb-3 max-w-48 truncate rounded bg-night/85 px-1.5 py-0.5 text-xs text-ink">
        {label}
      </span>
    </button>
  );
}

export function LabelMark({ label, overlay, pictureWidth, selected, editing, onSelect, onMove }: { label: MapLabel; overlay: Overlay; pictureWidth: number; selected: boolean; editing: boolean; onSelect: () => void; onMove: (to: MapPoint) => void }) {
  const drag = useDrag(overlay, editing, onMove, onSelect);
  const at = drag.at ?? label;
  const size = (LABEL_SIZES[(label.size ?? "medium") as keyof typeof LABEL_SIZES] * pictureWidth) / 1000;
  const style = {
    left: `${at.x * 100}%`,
    top: `${at.y * 100}%`,
    fontSize: size,
    transform: "translate(-50%, -50%)",
    textShadow: "0 0 0.18em #efe4cc, 0 0 0.35em #efe4cc",
    touchAction: "none" as const,
  };
  const text = "absolute whitespace-nowrap font-display tracking-[0.12em] text-[#3b2f22]";
  if (!editing) {
    return (
      <span className={cn(text, "pointer-events-none select-none", label.visibility === "dm" && "opacity-70")} style={style}>
        {label.text}
      </span>
    );
  }
  return (
    <button type="button" data-map-item aria-pressed={selected} {...drag.handlers} className={cn(text, "cursor-move border-0 bg-transparent p-0", selected && "outline-2 outline-offset-4 outline-arcane")} style={style}>
      {label.text}
    </button>
  );
}

/** Editing one pin: what it is, how it looks, who sees it. Text is saved when the field is left. */
export function PinInspector({ map, pin, targets, onDone }: { map: StoredWorldMap; pin: MapPin; targets: PinTargets; onDone: () => void }) {
  const { t } = useTranslation();
  const [label, setLabel] = useState(pin.label ?? "");
  const [note, setNote] = useState(pin.note ?? "");
  const change = (fn: (p: MapPin) => MapPin | null) =>
    void updateMapItems(map, "pins", (list) => list.flatMap((p) => (p.id === pin.id ? [fn(p)].filter((x): x is MapPin => x !== null) : [p])));
  const set = <K extends keyof MapPin>(key: K, value: MapPin[K] | undefined) =>
    change((p) => {
      const { [key]: _, ...rest } = p;
      return (value === undefined || value === "" ? rest : { ...rest, [key]: value }) as MapPin;
    });
  return (
    <section aria-label={t("maps.pins.editing")} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.pins.pin")}</h2>
      <TextField label={t("maps.pins.label")} placeholder={targets.name(pin.link) ?? ""} hint={t("maps.pins.labelHint")} value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (pin.label ?? "") && set("label", label.trim())} />
      <LinkSelect link={pin.link} targets={targets} onChange={(link) => set("link", link)} />
      <NewPlaceButton map={map} name={label.trim()} onCreated={(link) => set("link", link)} />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-medium text-ink">{t("maps.pins.icon")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PIN_ICONS) as PinIcon[]).map((key) => {
            const Icon = PIN_ICONS[key];
            const on = (pin.icon ?? "pin") === key;
            return (
              <button key={key} type="button" aria-label={t(`maps.pins.icons.${key}`)} aria-pressed={on} onClick={() => set("icon", key === "pin" ? undefined : key)} className={cn("grid size-10 cursor-pointer place-items-center rounded-md border [&_svg]:size-5", on ? "border-arcane bg-arcane/20" : "border-line hover:border-arcane/50")}>
                <Icon aria-hidden />
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-medium text-ink">{t("maps.pins.color")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PIN_COLORS) as PinColor[]).map((key) => {
            const on = (pin.color ?? "violet") === key;
            return <button key={key} type="button" aria-label={t(`maps.pins.colors.${key}`)} aria-pressed={on} onClick={() => set("color", key === "violet" ? undefined : key)} className={cn("size-9 cursor-pointer rounded-full border-2", on ? "border-white ring-2 ring-arcane" : "border-transparent")} style={{ background: PIN_COLORS[key] }} />;
          })}
        </div>
      </fieldset>
      <TextArea label={t("maps.pins.note")} value={note} rows={3} maxLength={2000} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (pin.note ?? "") && set("note", note)} />
      <Checkbox label={t("maps.pins.playersSee")} hint={t("maps.pins.playersSeeHint")} checked={pin.visibility === "players"} onChange={(e) => set("visibility", e.target.checked ? "players" : "dm")} />
      <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={() => (change(() => null), onDone())}>
          <Trash2 />
          {t("maps.pins.remove")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {t("maps.pins.done")}
        </Button>
      </div>
    </section>
  );
}

export function LabelInspector({
  map,
  label,
  onDone,
  onChange,
}: {
  map: StoredWorldMap;
  label: MapLabel;
  onDone: () => void;
  /** Makes the changes instead (the drawing page, to undo them); otherwise they're saved as they are. */
  onChange?: (fn: (list: MapLabel[]) => MapLabel[]) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(label.text);
  const change = (fn: (l: MapLabel) => MapLabel | null) => {
    const apply = (list: MapLabel[]) => list.flatMap((l) => (l.id === label.id ? [fn(l)].filter((x): x is MapLabel => x !== null) : [l]));
    if (onChange) onChange(apply);
    else void updateMapItems(map, "labels", apply);
  };
  return (
    <section aria-label={t("maps.labels.editing")} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.labels.label")}</h2>
      <TextField label={t("maps.labels.text")} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() && text !== label.text && change((l) => ({ ...l, text: text.trim() }))} />
      <Select
        label={t("maps.labels.size")}
        value={label.size ?? "medium"}
        onChange={(e) => change((l) => ({ ...l, size: e.target.value as MapLabel["size"] }))}
        options={(["small", "medium", "large"] as const).map((s) => ({ value: s, label: t(`maps.labels.sizes.${s}`) }))}
      />
      <Checkbox label={t("maps.pins.playersSee")} checked={label.visibility === "players"} onChange={(e) => change((l) => ({ ...l, visibility: e.target.checked ? "players" : "dm" }))} />
      <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={() => (change(() => null), onDone())}>
          <Trash2 />
          {t("maps.labels.remove")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {t("maps.pins.done")}
        </Button>
      </div>
    </section>
  );
}

/** "On this map": the pins, to open from the list; one chosen shows what it stands for. */
export function OnThisMap({ map, targets, selected, onSelect, asPlayers = false }: { map: StoredWorldMap; targets: PinTargets; selected: Selected; onSelect: (s: Selected) => void; asPlayers?: boolean }) {
  const { t } = useTranslation();
  const pins = (map.data.pins ?? []).filter((p) => !asPlayers || p.visibility === "players");
  const chosen = selected?.kind === "pin" ? pins.find((p) => p.id === selected.id) : undefined;
  return (
    <section aria-labelledby="on-this-map" className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h2 id="on-this-map" className="text-xs font-bold tracking-[0.08em] text-faint uppercase">
        {t("maps.pins.onThisMap")}
      </h2>
      {pins.length === 0 && <p className="text-sm text-faint">{t("maps.pins.none")}</p>}
      {chosen && (
        <div className="grid gap-2 rounded-lg border border-arcane/50 bg-raised p-3">
          <p className="font-bold text-ink">{pinLabel(chosen, targets, t("maps.pins.unnamed"))}</p>
          {chosen.note && <Prose text={chosen.note} />}
          {chosen.link && targets.name(chosen.link) && (
            <PinLinkTo link={chosen.link} className="w-fit text-sm text-arcane-ink underline-offset-4 hover:underline">
              {t("maps.pins.open", { name: targets.name(chosen.link) })}
            </PinLinkTo>
          )}
        </div>
      )}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {pins.map((p) => {
          const Icon = PIN_ICONS[(p.icon ?? "pin") as PinIcon];
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={selected?.kind === "pin" && selected.id === p.id}
                onClick={() => onSelect({ kind: "pin", id: p.id })}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md bg-raised px-2.5 py-2 text-left text-sm hover:bg-surface"
              >
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full text-night [&_svg]:size-3.5" style={{ background: PIN_COLORS[(p.color ?? "violet") as PinColor] }}>
                  <Icon />
                </span>
                <span title={pinLabel(p, targets, t("maps.pins.unnamed"))} className="min-w-0 flex-1 truncate text-ink">{pinLabel(p, targets, t("maps.pins.unnamed"))}</span>
                {p.link && <span className="text-xs text-faint">{t(`maps.pins.kinds.${p.link.kind}`)}</span>}
                {p.visibility === "dm" && <Badge>{t("common.dmOnly")}</Badge>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** On a place's, an NPC's or a faction's page: the maps it's on, each opening at its pin or area. */
export function PinnedOn({ id }: { id: string }) {
  const { t } = useTranslation();
  const maps = useMaps();
  if (maps.status !== "ready") return null;
  const found = pinsFor(maps.docs, id);
  if (!found.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      <span>{t("maps.pins.pinnedOn")}</span>
      {found.map((f) => (
        <Link
          key={`${f.map.path}-${"pinId" in f ? f.pinId : f.areaId}`}
          to="/maps/$mapId"
          params={{ mapId: f.map.data.id }}
          search={"pinId" in f ? { pin: f.pinId } : { area: f.areaId }}
          className="inline-flex items-center gap-1 text-arcane-ink underline-offset-4 hover:underline"
        >
          <MapPinIcon className="size-3.5" aria-hidden />
          {f.map.data.name}
        </Link>
      ))}
    </p>
  );
}
