import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { ComingSoonPage } from "./pages/ComingSoon";
import { CampaignPage } from "./pages/campaigns/CampaignPage";
import { CampaignsPage } from "./pages/campaigns/CampaignsPage";
import { HomePage } from "./pages/Home";
import { SettingsPage } from "./pages/Settings";
import { TrashPage } from "./pages/TrashPage";
import { WorldPage } from "./pages/worlds/WorldPage";
import { WorldsPage } from "./pages/worlds/WorldsPage";
import { AppShell } from "./shell/AppShell";

const rootRoute = createRootRoute({ component: AppShell });
const getParentRoute = () => rootRoute;

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute, path: "/", component: HomePage }),
  createRoute({ getParentRoute, path: "/worlds", component: WorldsPage }),
  createRoute({ getParentRoute, path: "/worlds/$worldId", component: WorldPage }),
  createRoute({ getParentRoute, path: "/campaigns", component: CampaignsPage }),
  createRoute({ getParentRoute, path: "/campaigns/$campaignId", component: CampaignPage }),
  createRoute({
    getParentRoute,
    path: "/characters",
    component: () => <ComingSoonPage section="nav.characters" />,
  }),
  createRoute({
    getParentRoute,
    path: "/bestiary",
    component: () => <ComingSoonPage section="nav.bestiary" />,
  }),
  createRoute({
    getParentRoute,
    path: "/compendium",
    component: () => <ComingSoonPage section="nav.compendium" />,
  }),
  createRoute({ getParentRoute, path: "/trash", component: TrashPage }),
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
