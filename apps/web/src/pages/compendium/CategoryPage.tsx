import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Button, Select, TextField } from "@waystone/ui";
import { BookOpen, X } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useIndex } from "../../content/api";
import { categoryOf } from "../../content/categories";
import { buildSearchIndex, search } from "../../content/search";
import { BackLink, CardGridSkeleton, EmptyState, PageHeader } from "../common";
import { ContentError, EntryList } from "./parts";

const route = getRouteApi("/compendium/$kind");

export function CategoryPage() {
  const { t } = useTranslation();
  const { kind } = route.useParams();
  const params = route.useSearch();
  const navigate = useNavigate();
  const index = useIndex();
  const category = categoryOf(kind);
  const query = params.q ?? "";

  const all = useMemo(() => (index.status === "ready" ? index.value.filter((e) => e.kind === kind) : []), [index, kind]);
  const shown = useMemo(() => {
    let entries = all;
    for (const f of category?.filters ?? []) {
      const value = params[f.param];
      if (value) entries = entries.filter((e) => f.matches(e, value));
    }
    if (query.trim()) return search(buildSearchIndex(entries), query);
    return [...entries].sort(category?.compare ?? ((a, b) => a.name.localeCompare(b.name)));
  }, [all, category, params, query]);

  const back = <BackLink to="/compendium">{t("compendium.title")}</BackLink>;
  if (!category) {
    return (
      <section className="grid gap-6">
        {back}
        <EmptyState icon={<BookOpen />} title={t("compendium.title")} body={t("compendium.unknownCategory")} />
      </section>
    );
  }

  type Search = Record<string, string | undefined>;
  const setSearch = (search: Search | ((prev: Search) => Search)) =>
    void navigate({ to: "/compendium/$kind", params: { kind }, search, replace: true });
  // Build on the current URL, not this render's params: quick changes must not undo each other.
  const setParam = (param: string, value: string) =>
    setSearch((prev) => ({ ...prev, [param]: value || undefined }));
  const filtered = Boolean(query || category.filters.some((f) => params[f.param]));

  return (
    <section className="grid gap-6">
      <PageHeader
        back={back}
        title={t(`compendium.kinds.${kind}` as "compendium.kinds.spells")}
        subtitle={
          index.status === "ready" &&
          (filtered
            ? t("compendium.showing", { shown: shown.length, total: all.length })
            : t("compendium.entryCount", { count: all.length }))
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          type="search"
          className="min-w-56 flex-1"
          label={t("compendium.filterPlaceholder")}
          value={query}
          onChange={(e) => setParam("q", e.target.value)}
        />
        {index.status === "ready" &&
          category.filters.map((f) => (
            <Select
              key={f.param}
              className="min-w-40"
              label={f.label(t)}
              value={params[f.param] ?? ""}
              onChange={(e) => setParam(f.param, e.target.value)}
              options={[{ value: "", label: t("compendium.any") }, ...f.options(all, t)]}
            />
          ))}
        {filtered && (
          <Button variant="ghost" onClick={() => setSearch({})}>
            <X />
            {t("compendium.clearFilters")}
          </Button>
        )}
      </div>
      {index.status === "loading" && <CardGridSkeleton count={3} />}
      {index.status === "error" && <ContentError error={index.error} />}
      {index.status === "ready" && <EntryList entries={shown} index={index.value} />}
    </section>
  );
}
