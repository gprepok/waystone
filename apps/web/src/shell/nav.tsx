import { BookOpen, FlaskConical, Globe, Home, Map as MapIcon, Palette, Settings, Skull, Trash2, Users } from "lucide-react";
import type { ReactNode } from "react";

export interface NavItem {
  to: "/" | "/worlds" | "/campaigns" | "/characters" | "/bestiary" | "/compendium" | "/homebrew" | "/trash" | "/settings" | "/design";
  labelKey:
    | "nav.home"
    | "nav.worlds"
    | "nav.campaigns"
    | "nav.characters"
    | "nav.bestiary"
    | "nav.compendium"
    | "nav.homebrew"
    | "nav.trash"
    | "nav.settings"
    | "nav.design";
  icon: ReactNode;
}

export const MAIN_NAV: NavItem[] = [
  { to: "/", labelKey: "nav.home", icon: <Home /> },
  { to: "/worlds", labelKey: "nav.worlds", icon: <Globe /> },
  { to: "/campaigns", labelKey: "nav.campaigns", icon: <MapIcon /> },
  { to: "/characters", labelKey: "nav.characters", icon: <Users /> },
  { to: "/bestiary", labelKey: "nav.bestiary", icon: <Skull /> },
  { to: "/compendium", labelKey: "nav.compendium", icon: <BookOpen /> },
  { to: "/homebrew", labelKey: "nav.homebrew", icon: <FlaskConical /> },
];

export const FOOTER_NAV: NavItem[] = [
  { to: "/trash", labelKey: "nav.trash", icon: <Trash2 /> },
  { to: "/design", labelKey: "nav.design", icon: <Palette /> },
  { to: "/settings", labelKey: "nav.settings", icon: <Settings /> },
];
