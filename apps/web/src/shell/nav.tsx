import { BookOpen, Home, Map as MapIcon, Palette, Settings, Skull, Users } from "lucide-react";
import type { ReactNode } from "react";

export interface NavItem {
  to: "/" | "/campaigns" | "/characters" | "/bestiary" | "/compendium" | "/settings" | "/design";
  labelKey:
    | "nav.home"
    | "nav.campaigns"
    | "nav.characters"
    | "nav.bestiary"
    | "nav.compendium"
    | "nav.settings"
    | "nav.design";
  icon: ReactNode;
}

export const MAIN_NAV: NavItem[] = [
  { to: "/", labelKey: "nav.home", icon: <Home /> },
  { to: "/campaigns", labelKey: "nav.campaigns", icon: <MapIcon /> },
  { to: "/characters", labelKey: "nav.characters", icon: <Users /> },
  { to: "/bestiary", labelKey: "nav.bestiary", icon: <Skull /> },
  { to: "/compendium", labelKey: "nav.compendium", icon: <BookOpen /> },
];

export const FOOTER_NAV: NavItem[] = [
  { to: "/design", labelKey: "nav.design", icon: <Palette /> },
  { to: "/settings", labelKey: "nav.settings", icon: <Settings /> },
];
