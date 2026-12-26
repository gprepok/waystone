import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { ComingSoonPage } from "./pages/ComingSoon";
import { HomePage } from "./pages/Home";
import { SettingsPage } from "./pages/Settings";
import { AppShell } from "./shell/AppShell";

const rootRoute = createRootRoute({ component: AppShell });
const getParentRoute = () => rootRoute;

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute, path: "/", component: HomePage }),
  createRoute({
    getParentRoute,
    path: "/campaigns",
    component: () => <ComingSoonPage section="nav.campaigns" />,
  }),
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
