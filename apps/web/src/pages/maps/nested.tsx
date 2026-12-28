import type { MapPlacement } from "@waystone/schema";
import { type PointerEvent, type ReactNode, useRef } from "react";
import type { StoredWorldMap } from "../../data/maps";
import { storage } from "../../storage";
import { type ChildGroup, childGroups, fade, frameOf } from "./atlas";
import { type Overlay, copyFor } from "./MapViewer";

/**
 * Placed maps drawn on the map they're placed on (PLANNING.md Phase 3b, M4): a dashed frame with
 * the place's name, whose own picture fades in as you zoom in, then its pins and labels, and the
 * maps placed on it in turn. What's too small to see isn't loaded at all.
 */

/** How much of the view a placed map must fill before its pins, labels and placed maps show. */
const DETAIL_FROM = 0.75;

export interface NestedProps {
  all: StoredWorldMap[];
  parent: StoredWorldMap;
  overlay: Overlay;
  floors: Record<string, string>;
  asPlayers: boolean;
  placeName: (locationId: string | undefined) => string;
  /** The pins and labels of a map, laid out in its pixels. */
  items: (map: StoredWorldMap, overlay: Overlay) => ReactNode;
  /** A map being placed is drawn by the placement editor instead. */
  skip?: string;
  seen?: Set<string>;
}

export function PlacedMaps(props: NestedProps) {
  const { all, parent, floors, asPlayers, skip } = props;
  const seen = props.seen ?? new Set([parent.data.id]);
  const groups = childGroups(all, parent, floors).filter((g) => g.shown.data.id !== skip && !g.maps.some((m) => m.data.id === skip) && !seen.has(g.shown.data.id) && !(asPlayers && g.shown.data.visibility === "dm"));
  return (
    <>
      {groups.map((g) => (
        <PlacedMap key={g.shown.path} {...props} group={g} seen={new Set([...seen, g.shown.data.id])} />
      ))}
    </>
  );
}

function PlacedMap({ group, ...props }: NestedProps & { group: ChildGroup }) {
  const { parent, overlay, placeName, items } = props;
  const picture = parent.data.picture!;
  const child = group.shown.data.picture!;
  const f = frameOf(group.placement, picture, child);
  const screenWidth = f.width * overlay.scale;
  const shown = fade(screenWidth, overlay.viewport.width);
  const detail = Math.max(0, Math.min(1, (screenWidth / Math.max(1, overlay.viewport.width) - DETAIL_FROM) / 0.15));
  const childScale = overlay.scale * f.k;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const inner: Overlay = { ...overlay, scale: childScale, toMap: () => ({ x: 0, y: 0 }) };
  const name = placeName(group.locationId) || group.shown.data.name;
  return (
    <div
      data-placed={group.shown.data.id}
      aria-label={name}
      className="pointer-events-none absolute"
      style={{ left: f.cx - f.width / 2, top: f.cy - f.height / 2, width: f.width, height: f.height, transform: `rotate(${f.rotation}rad)`, transformOrigin: "50% 50%" }}
    >
      {shown > 0 && (
        <img
          src={storage.assetUrl(child.asset, copyFor(child, child.width * childScale * dpr))}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full"
          style={{ opacity: shown }}
        />
      )}
      {shown < 1 && (
        <>
          <span aria-hidden className="absolute inset-0" style={{ outline: `${2 / overlay.scale}px dashed #5b3fc4`, background: "rgb(107 79 216 / 0.12)", opacity: 1 - shown }} />
          <span
            aria-hidden
            className="absolute top-full left-1/2 whitespace-nowrap rounded bg-night/85 px-1.5 py-0.5 text-xs text-ink"
            style={{ transform: `translate(-50%, 4px) scale(${1 / overlay.scale})`, transformOrigin: "50% 0", opacity: 1 - shown }}
          >
            {name}
          </span>
        </>
      )}
      {detail > 0 && (
        <div className="absolute top-0 left-0" style={{ width: child.width, height: child.height, transform: `scale(${f.k})`, transformOrigin: "0 0", opacity: detail }}>
          <div className="pointer-events-auto">{items(group.shown, inner)}</div>
          <PlacedMaps {...props} parent={group.shown} overlay={inner} />
        </div>
      )}
    </div>
  );
}

/**
 * Placing a map on this one: drawn see-through over it, moved by dragging, sized from a corner and
 * turned by the round handle, until its streets line up with the map below. (The handles are for a
 * pointer; the placing panel has the same as sliders and buttons, for the keyboard.)
 */
export function PlacementEditor({
  parent,
  child,
  placement,
  opacity,
  overlay,
  onChange,
  labels,
}: {
  parent: StoredWorldMap;
  child: StoredWorldMap;
  placement: MapPlacement;
  opacity: number;
  overlay: Overlay;
  onChange: (p: MapPlacement) => void;
  labels: { move: string; size: string; turn: string };
}) {
  const picture = parent.data.picture!;
  const childPicture = child.data.picture!;
  const f = frameOf(placement, picture, childPicture);
  const drag = useRef<{ kind: "move" | "size" | "turn"; start: { x: number; y: number }; placement: MapPlacement } | null>(null);
  const toPicture = (e: PointerEvent) => {
    const m = overlay.toMap(e.clientX, e.clientY);
    return { x: m.x * picture.width, y: m.y * picture.height };
  };
  const down = (kind: "move" | "size" | "turn") => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind, start: toPicture(e), placement };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const now = toPicture(e);
    const centre = { x: d.placement.x * picture.width, y: d.placement.y * picture.height };
    if (d.kind === "move") {
      const clamp = (n: number) => Math.min(1, Math.max(0, n));
      onChange({ ...d.placement, x: clamp(d.placement.x + (now.x - d.start.x) / picture.width), y: clamp(d.placement.y + (now.y - d.start.y) / picture.height) });
    } else if (d.kind === "size") {
      const was = Math.hypot(d.start.x - centre.x, d.start.y - centre.y);
      const is = Math.hypot(now.x - centre.x, now.y - centre.y);
      if (was > 0) onChange({ ...d.placement, width: Math.min(4, Math.max(0.005, d.placement.width * (is / was))) });
    } else {
      // The handle sits above the frame: pointing straight up is no turn.
      const degrees = (Math.atan2(now.y - centre.y, now.x - centre.x) * 180) / Math.PI + 90;
      const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
      onChange({ ...d.placement, rotation: Math.round(wrapped * 10) / 10 });
    }
  };
  const up = () => {
    drag.current = null;
  };
  const handle = 14 / overlay.scale;
  const events = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  const corner = (style: Record<string, number | string>) => (
    <span
      aria-hidden
      title={labels.size}
      data-map-item
      onPointerDown={down("size")}
      {...events}
      className="absolute cursor-nwse-resize border-2 border-arcane-strong bg-white"
      style={{ width: handle, height: handle, margin: -handle / 2, borderWidth: 2 / overlay.scale, touchAction: "none", ...style }}
    />
  );
  return (
    <div
      data-placing={child.data.id}
      className="absolute"
      style={{ left: f.cx - f.width / 2, top: f.cy - f.height / 2, width: f.width, height: f.height, transform: `rotate(${f.rotation}rad)`, transformOrigin: "50% 50%" }}
    >
      <img src={storage.assetUrl(childPicture.asset, copyFor(childPicture, childPicture.width * overlay.scale * f.k))} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity }} />
      <span
        aria-hidden
        title={labels.move}
        data-map-item
        onPointerDown={down("move")}
        {...events}
        className="absolute inset-0 cursor-move"
        style={{ outline: `${2 / overlay.scale}px solid #a585ff`, touchAction: "none" }}
      />
      {corner({ left: 0, top: 0 })}
      {corner({ right: 0, top: 0 })}
      {corner({ left: 0, bottom: 0 })}
      {corner({ right: 0, bottom: 0 })}
      <span aria-hidden className="absolute left-1/2 bg-arcane-strong" style={{ width: 2 / overlay.scale, height: 26 / overlay.scale, top: -26 / overlay.scale }} />
      <span
        aria-hidden
        title={labels.turn}
        data-map-item
        onPointerDown={down("turn")}
        {...events}
        className="absolute left-1/2 cursor-grab rounded-full border-2 border-arcane-strong bg-white"
        style={{ width: handle, height: handle, marginLeft: -handle / 2, top: -26 / overlay.scale - handle, borderWidth: 2 / overlay.scale, touchAction: "none" }}
      />
    </div>
  );
}
