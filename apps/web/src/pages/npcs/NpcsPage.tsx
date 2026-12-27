import { Link } from "@tanstack/react-router";
import { Button, TextField, cn } from "@waystone/ui";
import { Plus, Skull } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalise } from "../../content/search";
import { type NpcCategory, useNpcs } from "../../data/npcs";
import { useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { CardGrid, CardGridSkeleton, EmptyState, LoadError, PageHeader, Section } from "../common";
import { CreateNpcDialog, NpcCard } from "./components";

export function NpcsPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const npcs = useNpcs();
  const worlds = useWorlds();
  const [creating, setCreating] = useState(false);
  const [category, setCategory] = useState<NpcCategory | "all">("all");
  const [query, setQuery] = useState("");
  const hasWorlds = worlds.status === "ready" && worlds.docs.length > 0;

  const shown = useMemo(() => {
    if (npcs.status !== "ready") return [];
    const q = normalise(query);
    return npcs.docs.filter(
      (n) =>
        (category === "all" || n.data.category === category) &&
        (!q || normalise([n.data.name, n.data.summary, n.data.location, n.data.faction, ...(n.data.tags ?? [])].join(" ")).includes(q)),
    );
  }, [npcs, category, query]);

  return (
    <section className="grid gap-6">
      <PageHeader
        title={t("npcs.title")}
        subtitle={t("npcs.intro")}
        actions={
          canEdit &&
          hasWorlds && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus />
              {t("npcs.new")}
            </Button>
          )
        }
      />
      {npcs.status === "ready" && npcs.docs.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-md border border-line bg-night p-1" role="group" aria-label={t("npcs.category")}>
            {(["all", "npc", "creature"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={cn("cursor-pointer rounded-sm px-3 py-1.5 text-sm transition-colors", category === c ? "bg-raised text-ink shadow-glow-sm" : "text-muted hover:text-ink")}
              >
                {c === "all" ? t("npcs.all") : t(`npcs.categoriesPlural.${c}`)}
              </button>
            ))}
          </div>
          <TextField type="search" className="min-w-56 flex-1" label={t("npcs.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      {(npcs.status === "loading" || worlds.status === "loading") && <CardGridSkeleton />}
      {npcs.status === "error" && <LoadError error={npcs.error} />}
      {npcs.status === "ready" && worlds.status === "ready" && npcs.docs.length === 0 && (
        <EmptyState
          icon={<Skull />}
          title={t("npcs.empty.title")}
          body={hasWorlds ? t("npcs.empty.body") : t("npcs.needWorld")}
          action={
            <Link to={hasWorlds ? "/compendium/$kind" : "/worlds"} params={{ kind: "monsters" }} className="text-arcane-ink underline-offset-4 hover:underline">
              {hasWorlds ? t("npcs.browseMonsters") : t("worlds.title")}
            </Link>
          }
        />
      )}
      {npcs.status === "ready" &&
        worlds.status === "ready" &&
        worlds.docs.map((w) => {
          const inWorld = shown.filter((n) => n.data.worldId === w.data.id);
          if (inWorld.length === 0) return null;
          return (
            <Section key={w.path} title={w.data.name}>
              <CardGrid>
                {inWorld.map((n) => (
                  <NpcCard key={n.path} npc={n} />
                ))}
              </CardGrid>
            </Section>
          );
        })}
      {creating && worlds.status === "ready" && <CreateNpcDialog worlds={worlds.docs} onClose={() => setCreating(false)} />}
    </section>
  );
}
