import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { HomePage } from "./pages/Home";
import { AppShell } from "./shell/AppShell";
import { LibraryGate } from "./pages/common";
import type { ComponentType } from "react";

// Pages load the first time they are opened, so the app starts with only what Home needs.
const lazy = lazyRouteComponent;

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
  createRoute({ getParentRoute, path: "/worlds", component: gated(lazy(() => import("./pages/worlds/WorldsPage"), "WorldsPage")) }),
  createRoute({ getParentRoute, path: "/worlds/$worldId", validateSearch: stringParams, component: gated(lazy(() => import("./pages/worlds/WorldPage"), "WorldPage")) }),
  createRoute({ getParentRoute, path: "/campaigns", component: gated(lazy(() => import("./pages/campaigns/CampaignsPage"), "CampaignsPage")) }),
  createRoute({ getParentRoute, path: "/campaigns/$campaignId", validateSearch: stringParams, component: gated(lazy(() => import("./pages/campaigns/CampaignPage"), "CampaignPage")) }),
  createRoute({ getParentRoute, path: "/locations/$locationId", component: gated(lazy(() => import("./pages/locations/LocationPage"), "LocationPage")) }),
  createRoute({
    getParentRoute,
    path: "/sessions/$sessionId",
    validateSearch: stringParams,
    component: gated(lazy(() => import("./pages/sessions/SessionPage"), "SessionPage")),
  }),
  createRoute({ getParentRoute, path: "/quests/$questId", component: gated(lazy(() => import("./pages/quests/QuestPage"), "QuestPage")) }),
  createRoute({ getParentRoute, path: "/maps/$mapId", validateSearch: stringParams, component: gated(lazy(() => import("./pages/maps/MapPage"), "MapPage")) }),
  createRoute({ getParentRoute, path: "/maps/$mapId/print", validateSearch: stringParams, component: gated(lazy(() => import("./pages/maps/PrintMap"), "PrintMap")) }),
  createRoute({ getParentRoute, path: "/maps/$mapId/draw", validateSearch: stringParams, component: gated(lazy(() => import("./pages/maps/DrawPage"), "DrawPage")) }),
  createRoute({
    getParentRoute,
    path: "/encounters/$encounterId",
    validateSearch: stringParams,
    component: gated(lazy(() => import("./pages/encounters/EncounterPage"), "EncounterPage")),
  }),
  createRoute({ getParentRoute, path: "/factions/$factionId", component: gated(lazy(() => import("./pages/factions/pages"), "FactionPage")) }),
  createRoute({ getParentRoute, path: "/lore/$loreId", component: gated(lazy(() => import("./pages/factions/pages"), "LorePage")) }),
  createRoute({ getParentRoute, path: "/characters", component: gated(lazy(() => import("./pages/characters/CharactersPage"), "CharactersPage")) }),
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
  createRoute({
    getParentRoute,
    path: "/characters/$characterId/level-up",
    component: gated(lazyRouteComponent(() => import("./pages/characters/levelup/LevelUpPage"), "LevelUpPage")),
  }),
  createRoute({ getParentRoute, path: "/homebrew", component: gated(lazy(() => import("./pages/homebrew/HomebrewPage"), "HomebrewPage")) }),
  createRoute({
    getParentRoute,
    path: "/homebrew/$kind/$slug",
    validateSearch: stringParams,
    component: gated(lazy(() => import("./pages/homebrew/HomebrewPage"), "HomebrewEntryPage")),
  }),
  createRoute({ getParentRoute, path: "/bestiary", component: gated(lazy(() => import("./pages/npcs/NpcsPage"), "NpcsPage")) }),
  createRoute({ getParentRoute, path: "/bestiary/$npcId", component: gated(lazy(() => import("./pages/npcs/NpcPage"), "NpcPage")) }),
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
  createRoute({ getParentRoute, path: "/trash", component: gated(lazy(() => import("./pages/TrashPage"), "TrashPage")) }),
  createRoute({ getParentRoute, path: "/settings", component: lazy(() => import("./pages/Settings"), "SettingsPage") }),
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
