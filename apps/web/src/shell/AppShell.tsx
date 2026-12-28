import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import {
  Banner,
  Button,
  CommandPalette,
  type CommandItem,
  Kbd,
  Starfield,
  TooltipProvider,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  useCommandPaletteShortcut,
} from "@waystone/ui";
import { BookOpenText, CalendarDays, ChevronDown, DatabaseBackup, Dices, Eye, Flag, FolderClosed, FolderOpen, FolderPlus, Globe, Map as MapIcon, MapPin, Rows3, ScrollText, Search, Send, ShieldAlert, Skull, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type HealthResponse, fetchHealth } from "../api";
import { usePaletteContent } from "../content/palette";
import { EntitiesProvider, type EntityKind, entityLink, useEntities } from "../data/entities";
import { HomebrewProvider } from "../data/homebrew";
import { DiceProvider, useDice } from "../dice/DiceTray";
import { LibraryProvider, useLibrary } from "../library";
import { page } from "../pages/reload";
import { type RecentLibrary, storage } from "../storage";
import { LibraryDialog } from "./LibraryDialog";
import { updatePreferences, usePreferences } from "../preferences";
import { WaystoneGlyph } from "./Logo";
import { PublishDialog } from "./PublishDialog";
import { FOOTER_NAV, MAIN_NAV, type NavItem } from "./nav";

const ENTITY_ICONS: Record<EntityKind, ReactNode> = {
  world: <Globe />,
  campaign: <MapIcon />,
  location: <MapPin />,
  npc: <Skull />,
  faction: <Flag />,
  lore: <BookOpenText />,
  quest: <ScrollText />,
  session: <CalendarDays />,
  character: <UserRound />,
};

export function AppShell() {
  return (
    <LibraryProvider>
      <EntitiesProvider>
        <HomebrewProvider>
          <TooltipProvider>
            <DiceProvider>
              <Shell />
            </DiceProvider>
          </TooltipProvider>
        </HomebrewProvider>
      </EntitiesProvider>
    </LibraryProvider>
  );
}

function Shell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prefs = usePreferences();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [libraryDialog, setLibraryDialog] = useState<{ mode: "create" | "open"; path?: string } | null>(null);
  const [paletteSearch, setPaletteSearch] = useState("");
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);
  useCommandPaletteShortcut(togglePalette);
  const contentItems = usePaletteContent(paletteOpen, paletteSearch);
  const { state: library, setLibrary } = useLibrary();
  const libraryOpen = library.status === "open";
  const closeLibrary = useCallback(() => {
    void storage.closeLibrary().then(() => setLibrary(null), () => {});
  }, [setLibrary]);

  // Another library (or none) means the current page's documents are gone: start again from Home.
  const libraryId = libraryOpen ? library.library.id : library.status === "none" ? null : undefined;
  const lastLibraryId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (libraryId === undefined) return; // still loading, or offline
    const last = lastLibraryId.current;
    lastLibraryId.current = libraryId;
    if (last !== undefined && last !== libraryId) void navigate({ to: "/" });
  }, [libraryId, navigate]);
  // Only a DM library that can be edited publishes a player view.
  const canPublish = libraryOpen && library.library.readOnly === null;
  const entities = useEntities();
  const dice = useDice();
  const libraryItems = useMemo<CommandItem[]>(() => {
    const group = t("palette.groups.library");
    return entities.all.map((e) => ({
      id: `${e.kind}:${e.id}`,
      label: e.name,
      description: t(`mentions.kinds.${e.kind}`),
      group,
      icon: ENTITY_ICONS[e.kind],
      onSelect: () => void navigate(entityLink(e)),
    }));
  }, [entities, t, navigate]);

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
      { id: "action:dice", label: t("dice.open"), group: t("palette.groups.actions"), icon: <Dices />, onSelect: () => dice.setOpen(true) },
      { id: "action:open-library", label: t("palette.switchLibrary"), group: t("palette.groups.actions"), icon: <FolderOpen />, onSelect: () => setLibraryDialog({ mode: "open" }) },
      ...(libraryOpen
        ? [{ id: "action:close-library", label: t("palette.closeLibrary"), group: t("palette.groups.actions"), icon: <FolderClosed />, onSelect: closeLibrary }]
        : []),
      ...(canPublish
        ? [{ id: "action:publish", label: t("publish.title"), group: t("palette.groups.actions"), icon: <Send />, onSelect: () => setPublishing(true) }]
        : []),
      ...contentItems,
    ],
    [t, navigate, prefs.density, contentItems, canPublish, libraryOpen, closeLibrary, dice],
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
        <TopBar
          onPublish={canPublish ? () => setPublishing(true) : undefined}
          onLibraryDialog={(mode, path) => setLibraryDialog({ mode, ...(path ? { path } : {}) })}
          onCloseLibrary={closeLibrary}
        />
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
      {libraryDialog && <LibraryDialog mode={libraryDialog.mode} initialPath={libraryDialog.path} onClose={() => setLibraryDialog(null)} />}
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

function TopBar({
  onPublish,
  onLibraryDialog,
  onCloseLibrary,
}: {
  onPublish?: () => void;
  onLibraryDialog: (mode: "create" | "open", path?: string) => void;
  onCloseLibrary: () => void;
}) {
  const { t } = useTranslation();
  const { state } = useLibrary();
  const name = state.status === "open" ? state.library.name : t("shell.noLibrary");
  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-night/70 px-4 backdrop-blur md:px-8">
      {state.status === "open" ? (
        <LibrarySwitcher current={state.library.path} name={name} onLibraryDialog={onLibraryDialog} onClose={onCloseLibrary} />
      ) : (
        <>
          <FolderOpen className="size-4.5 text-faint" aria-hidden />
          <span className="sr-only">{t("shell.libraryLabel")}</span>
          <span className="truncate text-sm text-muted">{name}</span>
        </>
      )}
      <DiceButton />
      {onPublish && (
        <button
          type="button"
          onClick={onPublish}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-raised px-3 text-sm text-ink transition-colors hover:border-arcane/60 [&_svg]:size-4"
        >
          <Send aria-hidden />
          {t("publish.button")}
        </button>
      )}
    </header>
  );
}

/** Opens and closes the dice tray. */
function DiceButton() {
  const { t } = useTranslation();
  const dice = useDice();
  return (
    <button
      type="button"
      onClick={() => dice.setOpen(!dice.open)}
      aria-pressed={dice.open}
      className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-raised px-3 text-sm text-ink transition-colors hover:border-arcane/60 aria-pressed:border-arcane/60 [&_svg]:size-4"
    >
      <Dices aria-hidden />
      {t("dice.button")}
    </button>
  );
}

/** The open library's name; its menu switches to a recent library, opens or creates one, or closes it. */
function LibrarySwitcher({
  current,
  name,
  onLibraryDialog,
  onClose,
}: {
  current: string;
  name: string;
  onLibraryDialog: (mode: "create" | "open", path?: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { setLibrary } = useLibrary();
  const [recent, setRecent] = useState<RecentLibrary[]>([]);
  const others = recent.filter((r) => r.path !== current);
  const load = () => storage.recentLibraries().then(setRecent, () => setRecent([]));
  // A library that was moved or deleted opens the dialog with its path, to correct it.
  const open = (path: string) => storage.openLibrary(path).then(setLibrary, () => onLibraryDialog("open", path));

  return (
    <Menu
      onOpenChange={(isOpen) => isOpen && void load()}
      trigger={
        <button
          type="button"
          aria-label={t("shell.switcher.button", { name })}
          title={current}
          className="-ml-2 inline-flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted transition-colors hover:bg-raised hover:text-ink data-[state=open]:bg-raised data-[state=open]:text-ink [&_svg]:size-4.5 [&_svg]:shrink-0"
        >
          <FolderOpen className="text-faint" aria-hidden />
          <span className="truncate">{name}</span>
          <ChevronDown className="text-faint" aria-hidden />
        </button>
      }
    >
      {others.length > 0 && (
        <>
          <MenuLabel>{t("shell.switcher.recent")}</MenuLabel>
          {others.map((r) => (
            <MenuItem key={r.path} icon={<FolderOpen />} description={r.path} onSelect={() => void open(r.path)}>
              {r.name}
            </MenuItem>
          ))}
          <MenuSeparator />
        </>
      )}
      <MenuItem icon={<FolderOpen />} onSelect={() => onLibraryDialog("open")}>
        {t("shell.switcher.open")}
      </MenuItem>
      <MenuItem icon={<FolderPlus />} onSelect={() => onLibraryDialog("create")}>
        {t("shell.switcher.create")}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<FolderClosed />} onSelect={onClose}>
        {t("shell.switcher.close")}
      </MenuItem>
    </Menu>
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
    <Banner
      tone="warning"
      icon={<ShieldAlert />}
      title={t(`shell.readOnly.${reason}.title`)}
      action={reason === "upgrade_required" ? <UpgradeButton /> : undefined}
    >
      {t(`shell.readOnly.${reason}.body`)}
    </Banner>
  );
}

/** Back up an older-format library, then upgrade it (PLANNING.md §6.5 rule 3). */
function UpgradeButton() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid justify-items-end gap-1">
      <Button
        variant="primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          storage.upgradeLibrary().then(
            // Documents read in the old format are read again in the new one.
            () => page.reload(),
            (err: unknown) => {
              setError((err as Error).message);
              setBusy(false);
            },
          );
        }}
      >
        <DatabaseBackup />
        {busy ? t("shell.readOnly.upgrade_required.busy") : t("shell.readOnly.upgrade_required.action")}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t("shell.readOnly.upgrade_required.failed", { message: error })}
        </p>
      )}
    </div>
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
