import { Link } from "@tanstack/react-router";
import { Badge, Banner } from "@waystone/ui";
import { CircleAlert } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type IndexEntry, entrySlug } from "../../content/api";
import { categoryOf } from "../../content/categories";

export function ContentError({ error }: { error: Error }) {
  const { t } = useTranslation();
  return <Banner tone="danger" icon={<CircleAlert />} title={t("compendium.loadFailed", { message: error.message })} />;
}

/** Rows of entries: name, a short subtitle and (in mixed results) the category. */
export function EntryList({
  entries,
  index,
  showKind = false,
}: {
  entries: IndexEntry[];
  index: IndexEntry[];
  showKind?: boolean;
}) {
  const { t } = useTranslation();
  const names = useMemo(() => new Map(index.map((e) => [e.key, e.name])), [index]);
  const nameOf = (key: string) => names.get(key);
  return (
    <ul className="grid divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface/70">
      {entries.map((entry) => {
        const category = categoryOf(entry.kind);
        const subtitle = category?.subtitle(entry, t, nameOf);
        return (
          <li key={entry.key}>
            <Link
              to="/compendium/$kind/$slug"
              params={{ kind: entry.kind, slug: entrySlug(entry.key) }}
              className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-(--dur-fast) hover:bg-raised/70 focus-visible:bg-raised/70 focus-visible:outline-none"
            >
              {showKind && category && (
                <span className="shrink-0 text-arcane [&_svg]:size-4.5" aria-hidden>
                  {category.icon}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink">{entry.name}</span>
                {subtitle && <span className="block truncate text-sm text-faint">{subtitle}</span>}
              </span>
              {showKind && (
                <Badge className="hidden sm:inline-flex">
                  {t(`compendium.kinds.${entry.kind}` as "compendium.kinds.spells")}
                </Badge>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
