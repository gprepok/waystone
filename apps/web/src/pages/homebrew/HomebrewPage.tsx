import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Dialog, TextField } from "@waystone/ui";
import { BookOpen, FlaskConical, Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ContentEntry, type IndexEntry, entrySlug, homebrewIndex, useKind } from "../../content/api";
import { categoryOf } from "../../content/categories";
import { EntryView } from "../../content/views/EntryView";
import { deleteErrorText } from "../../data/deleteErrors";
import {
  HOMEBREW_KINDS,
  type HomebrewKind,
  type StoredEntry,
  blankEntry,
  createEntry,
  trashEntry,
  uniqueSlug,
  useHomebrew,
} from "../../data/homebrew";
import { useCanEdit } from "../../library";
import { StorageError } from "../../storage";
import { CardGrid, CardGridSkeleton, ConfirmDialog, EmptyState, PageHeader, Section, VisibilityBadge } from "../common";
import { BackgroundForm } from "./BackgroundForm";
import { ClassForm } from "./ClassForm";
import { SubclassForm } from "./SubclassForm";
import { blankClass } from "./classParts";
import { FeatForm, FeatSummary } from "./FeatForm";
import { ItemForm } from "./ItemForm";
import { MagicItemForm, MagicItemSummary } from "./MagicItemForm";
import { MonsterForm } from "./MonsterForm";
import { SpeciesForm, SpeciesSummary } from "./SpeciesForm";
import { SpellForm } from "./SpellForm";

const entryRoute = getRouteApi("/homebrew/$kind/$slug");

const isHomebrewKind = (kind: string): kind is HomebrewKind => (HOMEBREW_KINDS as string[]).includes(kind);

/** The library's homebrew (ADR 0008): its own classes, subclasses, species, backgrounds, feats, spells, equipment, magic items and creatures. */
export function HomebrewPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const homebrew = useHomebrew();
  const [creating, setCreating] = useState<HomebrewKind | null>(null);
  const index = homebrewIndex(homebrew);
  return (
    <section className="grid gap-8">
      <PageHeader title={t("homebrew.title")} subtitle={t("homebrew.intro")} />
      {HOMEBREW_KINDS.map((kind) => (
        <Section
          key={kind}
          title={t(`homebrew.${kind}.title`)}
          actions={
            canEdit && (
              <Button size="sm" onClick={() => setCreating(kind)}>
                <Plus />
                {t(`homebrew.${kind}.new`)}
              </Button>
            )
          }
        >
          {!homebrew.ready ? (
            <CardGridSkeleton count={2} />
          ) : homebrew[kind].length === 0 ? (
            <p className="text-faint">{t(`homebrew.${kind}.none`)}</p>
          ) : (
            <CardGrid>
              {(homebrew[kind] as StoredEntry[]).map((s) => (
                <EntryCard key={s.path} kind={kind} entry={s} indexEntry={index.find((i) => i.key === s.data.key)} />
              ))}
            </CardGrid>
          )}
        </Section>
      ))}
      {creating && <CreateEntryDialog kind={creating} onClose={() => setCreating(null)} />}
    </section>
  );
}

function EntryCard({ kind, entry, indexEntry }: { kind: HomebrewKind; entry: StoredEntry; indexEntry?: IndexEntry }) {
  const { t } = useTranslation();
  const s = entry.data;
  const subtitle = indexEntry && categoryOf(kind)?.subtitle(indexEntry, t, () => undefined);
  return (
    <Link to="/homebrew/$kind/$slug" params={{ kind, slug: entrySlug(s.key) }} className="block">
      <Card interactive className="grid gap-2">
        <span className="font-display text-xl text-ink">{s.name}</span>
        {subtitle && <span className="text-sm text-muted">{subtitle}</span>}
        <span className="flex flex-wrap gap-2">
          <VisibilityBadge visibility={s.visibility ?? "dm"} />
        </span>
      </Card>
    </Link>
  );
}

function CreateEntryDialog({ kind, onClose }: { kind: HomebrewKind; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const existing = useKind(kind); // the SRD's and the library's, to keep slugs unique
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (existing.status !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const slug = uniqueSlug(name.trim(), new Set(existing.value.keys()));
      // A class is made by its editor's helpers (they need the rules engine); the rest are plain defaults.
      await createEntry(kind, kind === "classes" ? blankClass(name.trim(), slug) : blankEntry(kind, name.trim(), slug));
      onClose();
      void navigate({ to: "/homebrew/$kind/$slug", params: { kind, slug }, search: { edit: "1" } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t(`homebrew.${kind}.new`)} description={t("homebrew.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t(`homebrew.${kind}.namePlaceholder`)}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          required
          maxLength={200}
          autoFocus
        />
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || existing.status !== "ready"}>
            {t("homebrew.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The editor of one kind of entry. */
function EntryForm({ kind, entry, onClose }: { kind: HomebrewKind; entry: StoredEntry; onClose: () => void }) {
  switch (kind) {
    case "species":
      return <SpeciesForm entry={entry as StoredEntry<"species">} onClose={onClose} />;
    case "classes":
      return <ClassForm entry={entry as StoredEntry<"classes">} onClose={onClose} />;
    case "subclasses":
      return <SubclassForm entry={entry as StoredEntry<"subclasses">} onClose={onClose} />;
    case "backgrounds":
      return <BackgroundForm entry={entry as StoredEntry<"backgrounds">} onClose={onClose} />;
    case "feats":
      return <FeatForm entry={entry as StoredEntry<"feats">} onClose={onClose} />;
    case "spells":
      return <SpellForm entry={entry as StoredEntry<"spells">} onClose={onClose} />;
    case "equipment":
      return <ItemForm entry={entry as StoredEntry<"equipment">} onClose={onClose} />;
    case "magic-items":
      return <MagicItemForm entry={entry as StoredEntry<"magic-items">} onClose={onClose} />;
    case "monsters":
      return <MonsterForm entry={entry as StoredEntry<"monsters">} onClose={onClose} />;
  }
}

export function HomebrewEntryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { kind, slug } = entryRoute.useParams();
  const search = entryRoute.useSearch() as { edit?: string };
  const homebrew = useHomebrew();
  const canEdit = useCanEdit();
  const [editing, setEditing] = useState(search.edit === "1");
  const [deleting, setDeleting] = useState(false);

  if (!isHomebrewKind(kind)) return <EmptyState icon={<FlaskConical />} title={t("homebrew.title")} body={t("homebrew.notFound")} />;
  if (!homebrew.ready) return <CardGridSkeleton count={1} />;
  const entry = (homebrew[kind] as StoredEntry[]).find((s) => entrySlug(s.data.key) === slug);
  if (!entry) return <EmptyState icon={<FlaskConical />} title={t("homebrew.title")} body={t("homebrew.notFound")} />;
  const s = entry.data;
  const editable = canEdit && !entry.readOnly;
  const back = (
    <Link to="/homebrew" className="w-fit text-sm text-muted hover:text-arcane-ink">
      {t("homebrew.title")}
    </Link>
  );
  const close = () => {
    setEditing(false);
    if (search.edit) void navigate({ to: "/homebrew/$kind/$slug", params: { kind, slug }, search: {}, replace: true });
  };

  if (editing && editable) {
    return (
      <section className="grid gap-6">
        <PageHeader title={s.name} back={back} />
        <Card>
          <EntryForm kind={kind} entry={entry} onClose={close} />
        </Card>
      </section>
    );
  }
  const indexEntry = homebrewIndex(homebrew).find((i) => i.key === s.key);
  const subtitle = indexEntry && categoryOf(kind)?.subtitle(indexEntry, t, () => undefined);
  let extra: ReactNode = null;
  if (kind === "species") extra = <SpeciesSummary entry={s as StoredEntry<"species">["data"]} />;
  if (kind === "feats") extra = <FeatSummary entry={s as StoredEntry<"feats">["data"]} />;
  if (kind === "magic-items") extra = <MagicItemSummary entry={s as StoredEntry<"magic-items">["data"]} />;
  return (
    <article className="grid gap-6">
      <PageHeader
        back={back}
        title={s.name}
        subtitle={subtitle || undefined}
        actions={
          editable && (
            <>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                <Trash2 />
                {t("common.delete")}
              </Button>
              <Button onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="arcane">{t("homebrew.badge")}</Badge>
        <VisibilityBadge visibility={s.visibility ?? "dm"} />
        <Link to="/compendium/$kind/$slug" params={{ kind, slug }} className="inline-flex items-center gap-1 text-sm text-arcane-ink underline-offset-4 hover:underline [&_svg]:size-4">
          <BookOpen aria-hidden />
          {t("homebrew.inCompendium")}
        </Link>
      </div>
      <EntryView kind={kind} entry={s as ContentEntry} />
      {extra}
      {deleting && (
        <ConfirmDialog
          title={t("homebrew.deleteTitle", { name: s.name })}
          body={t(`homebrew.${kind}.deleteBody`)}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashEntry(entry);
            void navigate({ to: "/homebrew" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}
