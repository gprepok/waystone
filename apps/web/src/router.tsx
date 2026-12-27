import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { CampaignPage } from "./pages/campaigns/CampaignPage";
import { CampaignsPage } from "./pages/campaigns/CampaignsPage";
import { CharactersPage } from "./pages/characters/CharactersPage";
import { HomePage } from "./pages/Home";
import { SettingsPage } from "./pages/Settings";
import { FactionPage, LorePage } from "./pages/factions/pages";
import { LocationPage } from "./pages/locations/LocationPage";
import { NpcPage } from "./pages/npcs/NpcPage";
import { NpcsPage } from "./pages/npcs/NpcsPage";
import { QuestPage } from "./pages/quests/QuestPage";
import { TrashPage } from "./pages/TrashPage";
import { WorldPage } from "./pages/worlds/WorldPage";
import { WorldsPage } from "./pages/worlds/WorldsPage";
import { AppShell } from "./shell/AppShell";
import { LibraryGate } from "./pages/common";
import type { ComponentType } from "react";

/** Wraps a page that needs an open library. */
function gated(Page: ComponentType) {
  return () => (
    <LibraryGate>
      <Page />
    </LibraryGate>
  );
}

/** Search params as strings (the router parses "?level=3" as a number). */
function stringParams(search: Record<string, unknown>): Record<string, string | undefined> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(search)) {
    if (typeof value === "string" || typeof value === "number") out[key] = String(value);
  }
  return out;
}

const rootRoute = createRootRoute({ component: AppShell });
const getParentRoute = () => rootRoute;

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute, path: "/", component: HomePage }),
  createRoute({ getParentRoute, path: "/worlds", component: gated(WorldsPage) }),
  createRoute({ getParentRoute, path: "/worlds/$worldId", validateSearch: stringParams, component: gated(WorldPage) }),
  createRoute({ getParentRoute, path: "/campaigns", component: gated(CampaignsPage) }),
  createRoute({ getParentRoute, path: "/campaigns/$campaignId", validateSearch: stringParams, component: gated(CampaignPage) }),
  createRoute({ getParentRoute, path: "/locations/$locationId", component: gated(LocationPage) }),
  createRoute({ getParentRoute, path: "/quests/$questId", component: gated(QuestPage) }),
  createRoute({ getParentRoute, path: "/factions/$factionId", component: gated(FactionPage) }),
  createRoute({ getParentRoute, path: "/lore/$loreId", component: gated(LorePage) }),
  createRoute({ getParentRoute, path: "/characters", component: gated(CharactersPage) }),
  // Code-split: the sheet, the builder and the rules engine load with the first character.
  createRoute({
    getParentRoute,
    path: "/characters/$characterId",
    component: gated(lazyRouteComponent(() => import("./pages/characters/CharacterPage"), "CharacterPage")),
  }),
  createRoute({
    getParentRoute,
    path: "/characters/$characterId/build",
    validateSearch: stringParams,
    component: gated(lazyRouteComponent(() => import("./pages/characters/builder/BuilderPage"), "BuilderPage")),
  }),
  createRoute({ getParentRoute, path: "/bestiary", component: gated(NpcsPage) }),
  createRoute({ getParentRoute, path: "/bestiary/$npcId", component: gated(NpcPage) }),
  // Code-split: the compendium's views are only needed once it is opened.
  createRoute({
    getParentRoute,
    path: "/compendium",
    component: lazyRouteComponent(() => import("./pages/compendium/CompendiumPage"), "CompendiumPage"),
  }),
  createRoute({
    getParentRoute,
    path: "/compendium/$kind",
    // Filters live in the URL, so Back returns to the same filtered list.
    validateSearch: stringParams,
    component: lazyRouteComponent(() => import("./pages/compendium/CategoryPage"), "CategoryPage"),
  }),
  createRoute({
    getParentRoute,
    path: "/compendium/$kind/$slug",
    component: lazyRouteComponent(() => import("./pages/compendium/EntryPage"), "EntryPage"),
  }),
  createRoute({ getParentRoute, path: "/trash", component: gated(TrashPage) }),
  createRoute({ getParentRoute, path: "/settings", component: SettingsPage }),
  // Code-split: the gallery isn't needed for normal use.
  createRoute({
    getParentRoute,
    path: "/design",
    component: lazyRouteComponent(() => import("./pages/DesignGallery"), "DesignGallery"),
  }),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
