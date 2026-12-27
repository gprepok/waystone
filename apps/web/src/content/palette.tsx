import { useNavigate } from "@tanstack/react-router";
import type { CommandItem } from "@waystone/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHomebrew } from "../data/homebrew";
import { type IndexEntry, entrySlug, homebrewIndex, loadIndex } from "./api";
import { categoryOf } from "./categories";
import { type SearchIndex, buildSearchIndex, search } from "./search";

const MAX_RESULTS = 8;
const MIN_QUERY = 2;

/**
 * Compendium matches for the command palette. The index is fetched the first time the palette
 * opens (24 KB), then searched as the user types.
 */
export function usePaletteContent(open: boolean, query: string): CommandItem[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [packIndex, setPackIndex] = useState<IndexEntry[] | null>(null);
  const homebrew = useHomebrew();

  useEffect(() => {
    if (!open || packIndex) return;
    let cancelled = false;
    loadIndex().then(
      (entries) => !cancelled && setPackIndex(entries),
      () => {}, // the compendium page reports load errors; the palette just shows no content
    );
    return () => {
      cancelled = true;
    };
  }, [open, packIndex]);
  const index = useMemo(() => {
    if (!packIndex) return null;
    const entries = [...packIndex, ...homebrewIndex(homebrew)];
    return { search: buildSearchIndex(entries) as SearchIndex, names: new Map(entries.map((e) => [e.key, e.name])) };
  }, [packIndex, homebrew]);

  return useMemo(() => {
    if (!index || query.trim().length < MIN_QUERY) return [];
    const group = t("palette.groups.compendium");
    return search(index.search, query, MAX_RESULTS).map((entry: IndexEntry) => {
      const category = categoryOf(entry.kind);
      const subtitle = category?.subtitle(entry, t, (k) => index.names.get(k));
      const kind = t(`compendium.kinds.${entry.kind}` as "compendium.kinds.spells");
      return {
        id: `content:${entry.key}`,
        label: entry.name,
        description: subtitle ? `${kind} · ${subtitle}` : kind,
        group,
        icon: category?.icon,
        preFiltered: true,
        onSelect: () => void navigate({ to: "/compendium/$kind/$slug", params: { kind: entry.kind, slug: entrySlug(entry.key) } }),
      };
    });
  }, [index, query, t, navigate]);
}
