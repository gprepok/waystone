import type { MapDrawing, MapOpening, MapRoom, MapStamp } from "@waystone/schema";
import { cn } from "@waystone/ui";
import { Armchair, ChevronDown, ChevronLeft, ChevronRight, DoorOpen, Eraser, Hand, Landmark, Mountain, MousePointer2, Route, Search, Skull, Square, Type, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DUNGEON, FURNITURE, OpeningIcon, PATHS, STAMPS, STROKE_STYLES, StampIcon, type StrokeStyle, TERRAIN } from "./drawing";

/**
 * The drawing tools (#32): the everyday ones (select, move, eraser, text), then groups that fold
 * open and closed, a search, the tools used last; or, to give the drawing more room, a rail of
 * icons that opens one group at a time. What stays open is remembered on this device.
 */

export type Tool =
  | "select"
  | "move"
  | "erase"
  | "text"
  | StrokeStyle
  | "area"
  | "building"
  | `stamp:${MapStamp["stamp"]}`
  | `room:${MapRoom["form"]}`
  | "straight-wall"
  | "cave-wall"
  | `opening:${MapOpening["kind"]}`;

export type GroupId = "terrain" | "paths" | "places" | "rooms" | "openings" | "furniture" | "dungeon";
const GROUPS: GroupId[] = ["terrain", "paths", "places", "rooms", "openings", "furniture", "dungeon"];
export const ROOM_FORMS: MapRoom["form"][] = ["rect", "round", "octagon", "hexagon"];
export const OPENINGS: MapOpening["kind"][] = ["door", "double", "open", "locked", "portcullis", "secret", "window", "slit", "arch"];

/** The groups open at first, by what the map is of. */
const OPEN_FOR: Record<NonNullable<MapDrawing["kind"]>, GroupId[]> = {
  outdoor: ["terrain", "paths", "places"],
  interior: ["rooms", "openings", "furniture"],
  dungeon: ["rooms", "openings", "dungeon"],
};

const GROUP_ICONS: Record<GroupId, ReactNode> = {
  terrain: <Mountain />,
  paths: <Route />,
  places: <Landmark />,
  rooms: <Square />,
  openings: <DoorOpen />,
  furniture: <Armchair />,
  dungeon: <Skull />,
};

const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(`waystone.draw.${key}`);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(`waystone.draw.${key}`, JSON.stringify(value));
    } catch {
      // Nothing kept: fine.
    }
  },
};

interface ToolDef {
  id: Tool;
  label: string;
  icon: ReactNode;
}

const swatch = (color: string) => <span aria-hidden className="inline-block size-3.5 shrink-0 rounded-sm border border-white/30" style={{ background: color }} />;

function RoomIcon({ form }: { form: MapRoom["form"] | "wall" | "cave-wall" }) {
  const ink = { fill: "#c49a68", stroke: "#ebe8fb", strokeWidth: 2 };
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5 shrink-0">
      {form === "rect" && <rect x="3" y="5" width="18" height="14" {...ink} />}
      {form === "round" && <circle cx="12" cy="12" r="9" {...ink} />}
      {form === "octagon" && <path d="M 8 3 H 16 L 21 8 V 16 L 16 21 H 8 L 3 16 V 8 Z" {...ink} />}
      {form === "hexagon" && <path d="M 7 4 H 17 L 22 12 L 17 20 H 7 L 2 12 Z" {...ink} />}
      {form === "wall" && <path d="M 3 19 V 5 H 21" fill="none" stroke="#ebe8fb" strokeWidth={3} />}
      {form === "cave-wall" && <path d="M 3 18 C 6 8 10 14 13 7 C 15 3 19 6 21 4" fill="none" stroke="#ebe8fb" strokeWidth={3} strokeLinecap="round" />}
    </svg>
  );
}

/** Every tool in its group, with its name and icon. */
function useTools(): Record<GroupId, ToolDef[]> {
  const { t } = useTranslation();
  return useMemo(() => {
    const stamp = (s: MapStamp["stamp"]): ToolDef => ({ id: `stamp:${s}`, label: t(`maps.draw.stamps.${s}`), icon: <StampIcon stamp={s} /> });
    return {
      terrain: TERRAIN.map((s) => ({ id: s, label: t(`maps.draw.styles.${s}`), icon: swatch(STROKE_STYLES[s].color) })),
      paths: PATHS.map((s) => ({ id: s, label: t(`maps.draw.styles.${s}`), icon: swatch(STROKE_STYLES[s].color) })),
      places: [
        { id: "building", label: t("maps.draw.building"), icon: swatch("#c9a97c") },
        { id: "area", label: t("maps.draw.area"), icon: swatch("rgb(141 107 255 / 0.4)") },
        ...STAMPS.map(stamp),
      ],
      rooms: [
        ...ROOM_FORMS.map((f): ToolDef => ({ id: `room:${f}`, label: t(`maps.draw.rooms.${f}`), icon: <RoomIcon form={f} /> })),
        { id: "straight-wall", label: t("maps.draw.wall"), icon: <RoomIcon form="wall" /> },
        { id: "cave-wall", label: t("maps.draw.caveWall"), icon: <RoomIcon form="cave-wall" /> },
      ],
      openings: OPENINGS.map((k): ToolDef => ({ id: `opening:${k}`, label: t(`maps.draw.openings.${k}`), icon: <OpeningIcon kind={k} /> })),
      furniture: FURNITURE.map(stamp),
      dungeon: DUNGEON.map(stamp),
    };
  }, [t]);
}

function ToolButton({ def, active, onPick, compact = false }: { def: ToolDef; active: boolean; onPick: (id: Tool) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onPick(def.id)}
      title={def.label}
      className={cn(
        "flex cursor-pointer items-center gap-1.5 rounded-md border text-sm [&_svg]:size-4",
        compact ? "min-h-8 px-2" : "min-h-9 px-2.5",
        active ? "border-arcane bg-arcane/20 text-ink" : "border-line text-muted hover:text-ink",
      )}
    >
      {def.icon}
      <span className="truncate">{def.label}</span>
    </button>
  );
}

export function ToolPanel({ tool, onTool, kind }: { tool: Tool; onTool: (t: Tool) => void; kind: MapDrawing["kind"] }) {
  const { t } = useTranslation();
  const tools = useTools();
  const basics: ToolDef[] = [
    { id: "select", label: t("maps.draw.select"), icon: <MousePointer2 /> },
    { id: "move", label: t("maps.draw.move"), icon: <Hand /> },
    { id: "erase", label: t("maps.draw.erase"), icon: <Eraser /> },
    { id: "text", label: t("maps.draw.text"), icon: <Type /> },
  ];
  const all = [...basics, ...GROUPS.flatMap((g) => tools[g])];
  const [open, setOpen] = useState<GroupId[]>(() => store.get(`open.${kind ?? "outdoor"}`, OPEN_FOR[kind ?? "outdoor"]));
  const [compact, setCompact] = useState<boolean>(() => store.get("compact", false));
  const [flyout, setFlyout] = useState<GroupId | null>(null);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<Tool[]>(() => store.get("recent", []));
  useEffect(() => store.set(`open.${kind ?? "outdoor"}`, open), [open, kind]);
  useEffect(() => store.set("compact", compact), [compact]);

  const pick = (id: Tool) => {
    onTool(id);
    setFlyout(null);
    if (basics.some((b) => b.id === id)) return;
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 5);
    setRecent(next);
    store.set("recent", next);
  };
  const toggle = (g: GroupId) => setOpen((o) => (o.includes(g) ? o.filter((x) => x !== g) : [...o, g]));
  const found = query.trim() ? all.filter((d) => d.label.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const recentDefs = recent.flatMap((r) => all.filter((d) => d.id === r));

  if (compact) {
    return (
      <aside aria-label={t("maps.draw.tools")} className="relative flex flex-[0_0_3.5rem] flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-1.5">
        <button type="button" onClick={() => setCompact(false)} aria-label={t("maps.draw.expand")} title={t("maps.draw.expand")} className="flex size-9 cursor-pointer items-center justify-center rounded-md border border-line text-muted hover:text-ink [&_svg]:size-4">
          <ChevronRight />
        </button>
        {basics.map((b) => (
          <button key={b.id} type="button" aria-pressed={tool === b.id} aria-label={b.label} title={b.label} onClick={() => pick(b.id)} className={cn("flex size-10 cursor-pointer items-center justify-center rounded-md border [&_svg]:size-4.5", tool === b.id ? "border-arcane bg-arcane/20 text-ink" : "border-line text-arcane-ink hover:bg-raised")}>
            {b.icon}
          </button>
        ))}
        <span className="my-1 h-px w-8 bg-line" />
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-expanded={flyout === g}
            aria-label={t(`maps.draw.groups.${g}`)}
            title={t(`maps.draw.groups.${g}`)}
            onClick={() => setFlyout((f) => (f === g ? null : g))}
            className={cn("flex size-10 cursor-pointer items-center justify-center rounded-md border [&_svg]:size-4.5", flyout === g || tools[g].some((d) => d.id === tool) ? "border-arcane bg-arcane/15 text-ink" : "border-line text-arcane-ink hover:bg-raised")}
          >
            {GROUP_ICONS[g]}
          </button>
        ))}
        {flyout && (
          <section aria-label={t(`maps.draw.groups.${flyout}`)} className="absolute top-0 left-full z-20 ml-2 grid w-64 gap-2 rounded-xl border border-line-strong bg-raised p-3 shadow-panel">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t(`maps.draw.groups.${flyout}`)}</h3>
              <button type="button" aria-label={t("common.close")} onClick={() => setFlyout(null)} className="cursor-pointer text-muted hover:text-ink [&_svg]:size-4">
                <X />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tools[flyout].map((d) => (
                <ToolButton key={d.id} def={d} active={tool === d.id} onPick={pick} compact />
              ))}
            </div>
          </section>
        )}
      </aside>
    );
  }

  return (
    <aside aria-label={t("maps.draw.tools")} className="grid min-w-0 flex-[0_1_16rem] content-start gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-[0.08em] text-faint uppercase">{t("maps.draw.tools")}</h2>
        <button type="button" onClick={() => setCompact(true)} aria-label={t("maps.draw.shrink")} title={t("maps.draw.shrink")} className="flex size-7 cursor-pointer items-center justify-center rounded-md border border-line text-muted hover:text-ink [&_svg]:size-4">
          <ChevronLeft />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {basics.map((b) => (
          <ToolButton key={b.id} def={b} active={tool === b.id} onPick={pick} />
        ))}
      </div>
      <label className="flex items-center gap-2 rounded-md border border-line-strong bg-night px-2.5 [&_svg]:size-4 [&_svg]:text-faint">
        <Search />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("maps.draw.findPlaceholder")} aria-label={t("maps.draw.find")} className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint" />
      </label>
      {query.trim() ? (
        <section aria-label={t("maps.draw.found")} className="grid gap-1.5">
          {found.length ? (
            <div className="flex flex-wrap gap-1.5">
              {found.map((d) => (
                <ToolButton key={d.id} def={d} active={tool === d.id} onPick={pick} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-faint">{t("maps.draw.noneFound")}</p>
          )}
        </section>
      ) : (
        <>
          {recentDefs.length > 0 && (
            <section aria-label={t("maps.draw.recent")} className="grid gap-1.5">
              <h3 className="text-xs text-faint">{t("maps.draw.recent")}</h3>
              <div className="flex flex-wrap gap-1.5">
                {recentDefs.map((d) => (
                  <ToolButton key={d.id} def={d} active={tool === d.id} onPick={pick} compact />
                ))}
              </div>
            </section>
          )}
          <div className="grid border-t border-line">
            {GROUPS.map((g) => {
              const isOpen = open.includes(g);
              return (
                <section key={g} className="grid gap-2 border-b border-line py-2">
                  <button type="button" aria-expanded={isOpen} onClick={() => toggle(g)} className="flex cursor-pointer items-center justify-between gap-2 text-left text-sm text-ink [&_svg]:size-4">
                    <span className="flex items-center gap-1.5">
                      <ChevronDown className={cn("transition-transform", !isOpen && "-rotate-90")} />
                      {t(`maps.draw.groups.${g}`)}
                    </span>
                    <span aria-hidden className="text-xs text-faint">{tools[g].length}</span>
                  </button>
                  {isOpen && (
                    <div className="flex flex-wrap gap-1.5">
                      {tools[g].map((d) => (
                        <ToolButton key={d.id} def={d} active={tool === d.id} onPick={pick} />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
}
