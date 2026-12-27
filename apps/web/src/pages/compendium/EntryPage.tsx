import { Link, getRouteApi } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { BookOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@waystone/ui";
import { useIndex, useKind, usePacks } from "../../content/api";
import { HOMEBREW_PACK } from "../../data/homebrew";
import { categoryOf } from "../../content/categories";
import { EntryView } from "../../content/views/EntryView";
import { LinksProvider } from "../../content/views/parts";
import { CardGridSkeleton, EmptyState, PageHeader } from "../common";
import { AddToWorld, ContentError } from "./parts";

const route = getRouteApi("/compendium/$kind/$slug");

export function EntryPage() {
  const { t } = useTranslation();
  const { kind, slug } = route.useParams();
  const entries = useKind(kind);
  const index = useIndex();
  const packs = usePacks();
  const category = categoryOf(kind);
  const kindName = t(`compendium.kinds.${kind}` as "compendium.kinds.spells");

  const back = (
    <Link
      to="/compendium/$kind"
      params={{ kind }}
      className="inline-flex w-fit items-center gap-1 text-sm text-muted transition-colors hover:text-arcane-ink [&_svg]:size-4"
    >
      <ChevronLeft aria-hidden />
      {kindName}
    </Link>
  );

  if (entries.status === "loading" || index.status === "loading") return <CardGridSkeleton count={1} />;
  if (entries.status === "error") return <ContentError error={entries.error} />;
  if (index.status === "error") return <ContentError error={index.error} />;
  const entry = entries.value.get(slug);
  if (!entry || !category) {
    return (
      <section className="grid gap-6">
        {back}
        <EmptyState icon={<BookOpen />} title={t("compendium.title")} body={t("compendium.notFound")} />
      </section>
    );
  }
  const pack = packs.status === "ready" ? packs.value.find((p) => p.id === entry.source?.pack) : undefined;
  const names = new Map(index.value.map((e) => [e.key, e.name]));
  const indexEntry = index.value.find((e) => e.key === entry.key);

  return (
    <LinksProvider index={index.value}>
      <article className="grid gap-6">
        <PageHeader
          back={back}
          title={entry.name}
          subtitle={indexEntry && category.subtitle(indexEntry, t, (k) => names.get(k))}
        />
        {entry.source?.pack === HOMEBREW_PACK && (
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone="arcane">{t("homebrew.badge")}</Badge>
            <Link to="/homebrew/$kind/$slug" params={{ kind, slug }} className="text-sm text-arcane-ink underline-offset-4 hover:underline">
              {t("homebrew.editInHomebrew")}
            </Link>
          </p>
        )}
        {kind === "monsters" && <AddToWorld monster={entry} />}
        <EntryView kind={kind} entry={entry} />
        {entry.source?.page !== undefined && (
          <p className="border-t border-line pt-3 text-sm text-faint">
            {t("compendium.source", { pack: pack?.name ?? entry.source.pack, page: entry.source.page })}
            {pack?.license && ` · ${pack.license}`}
          </p>
        )}
      </article>
    </LinksProvider>
  );
}
