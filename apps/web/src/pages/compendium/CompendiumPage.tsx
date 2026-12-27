import { Link } from "@tanstack/react-router";
import { Card, TextField } from "@waystone/ui";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type IndexEntry, type PackInfo, useIndex, usePacks } from "../../content/api";
import { CATEGORIES, CATEGORY_GROUPS } from "../../content/categories";
import { buildSearchIndex, search } from "../../content/search";
import { CardGridSkeleton, PageHeader, Section } from "../common";
import { ContentError, EntryList } from "./parts";

const SEARCH_LIMIT = 50;

export function CompendiumPage() {
  const { t } = useTranslation();
  const packs = usePacks();
  const index = useIndex();
  const [query, setQuery] = useState("");

  const searchIndex = useMemo(() => (index.status === "ready" ? buildSearchIndex(index.value) : null), [index]);
  const results: IndexEntry[] = useMemo(
    () => (searchIndex && query.trim() ? search(searchIndex, query, SEARCH_LIMIT) : []),
    [searchIndex, query],
  );
  const counts = useMemo(() => {
    const total = new Map<string, number>();
    if (packs.status === "ready")
      for (const p of packs.value) for (const [kind, n] of Object.entries(p.kinds)) total.set(kind, (total.get(kind) ?? 0) + n);
    return total;
  }, [packs]);

  return (
    <section className="grid gap-8">
      <PageHeader title={t("compendium.title")} subtitle={t("compendium.intro")} />
      <TextField
        type="search"
        label={t("compendium.search")}
        placeholder={t("compendium.searchPlaceholder")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />

      {(packs.status === "error" || index.status === "error") && (
        <ContentError error={packs.status === "error" ? packs.error : (index as { error: Error }).error} />
      )}

      {query.trim() ? (
        index.status === "ready" &&
        (results.length ? (
          <Section title={t("compendium.resultCount", { count: results.length })}>
            <EntryList entries={results} index={index.value} showKind />
          </Section>
        ) : (
          <p className="text-muted">{t("compendium.noResults", { query: query.trim() })}</p>
        ))
      ) : packs.status === "loading" ? (
        <CardGridSkeleton count={6} />
      ) : (
        CATEGORY_GROUPS.map((group) => {
          const categories = CATEGORIES.filter((c) => c.group === group && counts.has(c.kind));
          if (categories.length === 0) return null;
          return (
            <Section key={group} title={t(`compendium.groups.${group}`)}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map((c) => (
                  <Link key={c.kind} to="/compendium/$kind" params={{ kind: c.kind }} className="group block rounded-lg">
                    <Card interactive className="flex h-full items-center gap-4 py-4">
                      <span className="text-arcane [&_svg]:size-6" aria-hidden>
                        {c.icon}
                      </span>
                      <span className="grid gap-0.5">
                        <span className="font-display text-xl text-ink group-hover:text-arcane-ink">
                          {t(`compendium.kinds.${c.kind}` as "compendium.kinds.spells")}
                        </span>
                        <span className="text-sm text-faint">
                          {t("compendium.entryCount", { count: counts.get(c.kind) ?? 0 })}
                        </span>
                      </span>
                    </Card>
                  </Link>
                ))}
              </div>
            </Section>
          );
        })
      )}

      {packs.status === "ready" && packs.value.map((p) => <Attribution key={p.id} pack={p} />)}
    </section>
  );
}

/** The pack's licence notice (CC-BY-4.0 requires attribution wherever its content is shown). */
export function Attribution({ pack }: { pack: PackInfo }) {
  if (!pack.attribution) return null;
  return (
    <footer className="grid max-w-[80ch] gap-1 border-t border-line pt-4 text-sm text-faint">
      <p className="font-bold text-muted">{pack.name}</p>
      <p>{pack.attribution}</p>
    </footer>
  );
}
