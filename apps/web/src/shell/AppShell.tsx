import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import {
  Banner,
  CommandPalette,
  type CommandItem,
  Kbd,
  Starfield,
  TooltipProvider,
  useCommandPaletteShortcut,
} from "@waystone/ui";
import { BookOpenText, Eye, Flag, FolderOpen, Globe, Map as MapIcon, MapPin, Rows3, ScrollText, Search, Send, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type HealthResponse, fetchHealth } from "../api";
import { usePaletteContent } from "../content/palette";
import { useFactions, useLore } from "../data/factions";
import { useLocations } from "../data/locations";
import { useQuests } from "../data/quests";
import { useCampaigns, useWorlds } from "../data/worlds";
import { LibraryProvider, useLibrary } from "../library";
import { updatePreferences, usePreferences } from "../preferences";
import { WaystoneGlyph } from "./Logo";
import { PublishDialog } from "./PublishDialog";
import { FOOTER_NAV, MAIN_NAV, type NavItem } from "./nav";

export function AppShell() {
  return (
    <LibraryProvider>
      <TooltipProvider>
        <Shell />
      </TooltipProvider>
    </LibraryProvider>
  );
}

function Shell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prefs = usePreferences();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [paletteSearch, setPaletteSearch] = useState("");
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);
  useCommandPaletteShortcut(togglePalette);
  const contentItems = usePaletteContent(paletteOpen, paletteSearch);
  const { state: library } = useLibrary();
  const libraryOpen = library.status === "open";
  // Only a DM library that can be edited publishes a player view.
  const canPublish = libraryOpen && library.library.readOnly === null;
  const worlds = useWorlds();
  const campaigns = useCampaigns();
  const locations = useLocations();
  const quests = useQuests();
  const factions = useFactions();
  const lore = useLore();
  const libraryItems = useMemo<CommandItem[]>(() => {
    const group = t("palette.groups.library");
    return [
      ...(worlds.status === "ready" ? worlds.docs : []).map((w) => ({
        id: `world:${w.data.id}`,
        label: w.data.name,
        description: t("palette.world"),
        group,
        icon: <Globe />,
        onSelect: () => void navigate({ to: "/worlds/$worldId", params: { worldId: w.data.id } }),
      })),
      ...(campaigns.status === "ready" ? campaigns.docs : []).map((c) => ({
        id: `campaign:${c.data.id}`,
        label: c.data.name,
        description: t("palette.campaign"),
        group,
        icon: <MapIcon />,
        onSelect: () => void navigate({ to: "/campaigns/$campaignId", params: { campaignId: c.data.id } }),
      })),
      ...(locations.status === "ready" ? locations.docs : []).map((l) => ({
        id: `location:${l.data.id}`,
        label: l.data.name,
        description: t(`locations.types.${l.data.type}`),
        group,
        icon: <MapPin />,
        onSelect: () => void navigate({ to: "/locations/$locationId", params: { locationId: l.data.id } }),
      })),
      ...(quests.status === "ready" ? quests.docs : []).map((q) => ({
        id: `quest:${q.data.id}`,
        label: q.data.name,
        description: t("palette.quest", { status: t(`quests.statuses.${q.data.status}`) }),
        group,
        icon: <ScrollText />,
        onSelect: () => void navigate({ to: "/quests/$questId", params: { questId: q.data.id } }),
      })),
      ...(factions.status === "ready" ? factions.docs : []).map((f) => ({
        id: `faction:${f.data.id}`,
        label: f.data.name,
        description: t("palette.faction"),
        group,
        icon: <Flag />,
        onSelect: () => void navigate({ to: "/factions/$factionId", params: { factionId: f.data.id } }),
      })),
      ...(lore.status === "ready" ? lore.docs : []).map((l) => ({
        id: `lore:${l.data.id}`,
        label: l.data.name,
        description: t("palette.lore", { category: t(`lore.categories.${l.data.category}`) }),
        group,
        icon: <BookOpenText />,
        onSelect: () => void navigate({ to: "/lore/$loreId", params: { loreId: l.data.id } }),
      })),
    ];
  }, [worlds, campaigns, locations, quests, factions, lore, t, navigate]);

  const commands = useMemo<CommandItem[]>(
    () => [
      ...[...MAIN_NAV, ...FOOTER_NAV].map((item) => ({
        id: `go:${item.to}`,
        label: t(item.labelKey),
        group: t("palette.groups.navigate"),
        icon: item.icon,
        onSelect: () => void navigate({ to: item.to }),
      })),
      {
        id: "action:density",
        label: t("palette.toggleDensity"),
        group: t("palette.groups.actions"),
        icon: <Rows3 />,
        onSelect: () =>
          updatePreferences({ density: prefs.density === "compact" ? "comfortable" : "compact" }),
      },
      ...(canPublish
        ? [{ id: "action:publish", label: t("publish.title"), group: t("palette.groups.actions"), icon: <Send />, onSelect: () => setPublishing(true) }]
        : []),
      ...contentItems,
    ],
    [t, navigate, prefs.density, contentItems, canPublish],
  );

  return (
    <div className="relative flex h-full overflow-hidden bg-abyss">
      {/* The night sky sits behind the whole app; panels on top are opaque. */}
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <Starfield />
        <div className="absolute inset-x-0 -top-1/3 h-2/3 bg-[radial-gradient(closest-side,rgb(132_96_255/0.22),transparent)]" />
      </div>

      <Sidebar onSearch={() => setPaletteOpen(true)} />

      <div className="relative flex min-w-0 flex-1 flex-col">
        <TopBar onPublish={canPublish ? () => setPublishing(true) : undefined} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:px-8 md:py-8">
            <ReadOnlyBanner />
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={libraryOpen ? [...commands, ...libraryItems] : commands}
        onSearchChange={setPaletteSearch}
        title={t("palette.title")}
        placeholder={t("palette.placeholder")}
        emptyText={t("palette.empty")}
      />
      {publishing && <PublishDialog onClose={() => setPublishing(false)} />}
    </div>
  );
}

function Sidebar({ onSearch }: { onSearch: () => void }) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t("nav.label")}
      className="relative z-10 flex w-16 shrink-0 flex-col gap-2 border-r border-line bg-night/85 p-2 backdrop-blur md:w-60 md:p-3"
    >
      <Link to="/" className="mb-3 flex items-center gap-2.5 rounded-md px-1.5 py-2">
        <WaystoneGlyph className="size-8 shrink-0 drop-shadow-[0_0_10px_rgb(165_133_255/0.6)]" />
        <span className="hidden font-display text-2xl tracking-wide text-ink [text-shadow:0_0_22px_rgb(165_133_255/0.55)] md:inline">
          {t("app.name")}
        </span>
      </Link>

      <button
        type="button"
        onClick={onSearch}
        className="mb-2 flex h-9 cursor-pointer items-center gap-2 rounded-md border border-line bg-surface/70 px-2.5 text-sm text-faint transition-colors duration-(--dur-fast) hover:border-arcane/50 hover:text-muted"
      >
        <Search className="size-4 shrink-0" />
        <span className="hidden flex-1 text-left md:inline">{t("shell.search")}</span>
        <span className="hidden gap-0.5 md:flex">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <ul className="grid gap-0.5">
        {MAIN_NAV.map((item) => (
          <NavLink key={item.to} item={item} />
        ))}
      </ul>
      <ul className="mt-auto grid gap-0.5">
        {FOOTER_NAV.map((item) => (
          <NavLink key={item.to} item={item} />
        ))}
      </ul>
      <ServerStatus />
    </nav>
  );
}

function NavLink({ item }: { item: NavItem }) {
  const { t } = useTranslation();
  return (
    <li>
      <Link
        to={item.to}
        activeOptions={{ exact: item.to === "/" }}
        className="group relative flex h-10 items-center gap-3 rounded-md px-2.5 text-muted transition-colors duration-(--dur-fast) hover:bg-raised/70 hover:text-ink data-[status=active]:bg-raised data-[status=active]:text-ink [&_svg]:size-5 [&_svg]:shrink-0"
      >
        <span
          aria-hidden
          className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-arcane opacity-0 shadow-glow-sm transition-opacity group-data-[status=active]:opacity-100"
        />
        <span className="group-data-[status=active]:text-arcane">{item.icon}</span>
        <span className="hidden truncate md:inline">{t(item.labelKey)}</span>
      </Link>
    </li>
  );
}

function TopBar({ onPublish }: { onPublish?: () => void }) {
  const { t } = useTranslation();
  const { state } = useLibrary();
  const name = state.status === "open" ? state.library.name : t("shell.noLibrary");
  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-night/70 px-4 backdrop-blur md:px-8">
      <FolderOpen className="size-4.5 text-faint" aria-hidden />
      <span className="sr-only">{t("shell.libraryLabel")}</span>
      <span
        className="truncate text-sm text-muted"
        title={state.status === "open" ? state.library.path : undefined}
      >
        {name}
      </span>
      {onPublish && (
        <button
          type="button"
          onClick={onPublish}
          className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-raised px-3 text-sm text-ink transition-colors hover:border-arcane/60 [&_svg]:size-4"
        >
          <Send aria-hidden />
          {t("publish.button")}
        </button>
      )}
    </header>
  );
}

function ReadOnlyBanner() {
  const { t, i18n } = useTranslation();
  const { state } = useLibrary();
  if (state.status !== "open" || !state.library.readOnly) return null;
  const reason = state.library.readOnly;
  if (reason === "player_view") {
    const at = state.library.playerView?.publishedAt;
    return (
      <Banner tone="info" icon={<Eye />} title={t("shell.readOnly.player_view.title")}>
        {t("shell.readOnly.player_view.body", {
          when: at ? new Date(at).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) : "—",
        })}
      </Banner>
    );
  }
  return (
    <Banner tone="warning" icon={<ShieldAlert />} title={t(`shell.readOnly.${reason}.title`)}>
      {t(`shell.readOnly.${reason}.body`)}
    </Banner>
  );
}

type ServerState =
  | { kind: "checking" }
  | { kind: "online"; health: HealthResponse }
  | { kind: "offline" };

function ServerStatus() {
  const { t } = useTranslation();
  const [state, setState] = useState<ServerState>({ kind: "checking" });
  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal)
      .then((health) => setState({ kind: "online", health }))
      .catch(() => !ctrl.signal.aborted && setState({ kind: "offline" }));
    return () => ctrl.abort();
  }, []);
  const [dot, label] =
    state.kind === "online"
      ? ["bg-success shadow-[0_0_8px] shadow-success", t("server.online", { version: state.health.version })]
      : state.kind === "offline"
        ? ["bg-danger", t("server.offline")]
        : ["bg-warning animate-pulse", t("server.checking")];
  return (
    <p role="status" className="flex items-center gap-2 px-2.5 pt-2 text-xs text-faint" title={label}>
      <span className={`size-2 shrink-0 rounded-full ${dot}`} />
      <span className="hidden truncate md:inline">{label}</span>
    </p>
  );
}
