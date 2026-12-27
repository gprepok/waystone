import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import type { SkillId, SpeciesRules } from "@waystone/schema";
import { Badge, Button, Card, Checkbox, Dialog, TextArea, TextField } from "@waystone/ui";
import { SKILLS } from "@waystone/system-dnd5e-2024";
import { BookOpen, FlaskConical, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ContentEntry, entrySlug, useKind } from "../../content/api";
import { EntryView } from "../../content/views/EntryView";
import { deleteErrorText } from "../../data/deleteErrors";
import { type Species, type StoredSpecies, blankSpecies, createSpecies, slugify, trashSpecies, uniqueSlug, useHomebrew } from "../../data/homebrew";
import { diff } from "../../data/merge";
import { useCanEdit } from "../../library";
import { StorageError } from "../../storage";
import { DocumentEditor } from "../editing/DocumentEditor";
import { CardGrid, CardGridSkeleton, ConfirmDialog, EmptyState, PageHeader, Section, VisibilityBadge } from "../common";

const speciesRoute = getRouteApi("/homebrew/species/$slug");

const SIZES = ["Tiny", "Small", "Medium", "Large"] as const;
type Size = (typeof SIZES)[number];

/** The library's homebrew (ADR 0008): its own species, shared by every world in the library. */
export function HomebrewPage() {
  const { t } = useTranslation();
  const canEdit = useCanEdit();
  const homebrew = useHomebrew();
  const [creating, setCreating] = useState(false);
  return (
    <section className="grid gap-8">
      <PageHeader title={t("homebrew.title")} subtitle={t("homebrew.intro")} />
      <Section
        title={t("homebrew.species.title")}
        actions={
          canEdit && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus />
              {t("homebrew.species.new")}
            </Button>
          )
        }
      >
        {!homebrew.ready ? (
          <CardGridSkeleton count={2} />
        ) : homebrew.species.length === 0 ? (
          <p className="text-faint">{t("homebrew.species.none")}</p>
        ) : (
          <CardGrid>
            {homebrew.species.map((s) => (
              <SpeciesCard key={s.path} species={s} />
            ))}
          </CardGrid>
        )}
      </Section>
      {creating && <CreateSpeciesDialog onClose={() => setCreating(false)} />}
    </section>
  );
}

function SpeciesCard({ species }: { species: StoredSpecies }) {
  const { t } = useTranslation();
  const s = species.data;
  return (
    <Link to="/homebrew/species/$slug" params={{ slug: entrySlug(s.key) }} className="block">
      <Card interactive className="grid gap-2">
        <span className="font-display text-xl text-ink">{s.name}</span>
        <span className="text-sm text-muted">{t("homebrew.species.card", { type: s.creatureType, size: s.size.text, speed: s.speed.text })}</span>
        <span className="flex flex-wrap gap-2">
          <VisibilityBadge visibility={s.visibility ?? "dm"} />
        </span>
      </Card>
    </Link>
  );
}

function CreateSpeciesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const species = useKind("species"); // the SRD's and the library's, to keep slugs unique
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (species.status !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const slug = uniqueSlug(name.trim(), new Set(species.value.keys()));
      await createSpecies(blankSpecies(name.trim(), slug));
      onClose();
      void navigate({ to: "/homebrew/species/$slug", params: { slug }, search: { edit: "1" } });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("homebrew.species.createTitle")} description={t("homebrew.species.createDescription")}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label={t("fields.name")}
          placeholder={t("homebrew.species.namePlaceholder")}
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
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || species.status !== "ready"}>
            {t("homebrew.species.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function SpeciesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { slug } = speciesRoute.useParams();
  const search = speciesRoute.useSearch() as { edit?: string };
  const homebrew = useHomebrew();
  const canEdit = useCanEdit();
  const [editing, setEditing] = useState(search.edit === "1");
  const [deleting, setDeleting] = useState(false);

  if (!homebrew.ready) return <CardGridSkeleton count={1} />;
  const species = homebrew.species.find((s) => entrySlug(s.data.key) === slug);
  if (!species) return <EmptyState icon={<FlaskConical />} title={t("homebrew.title")} body={t("homebrew.species.notFound")} />;
  const s = species.data;
  const editable = canEdit && !species.readOnly;
  const back = (
    <Link to="/homebrew" className="w-fit text-sm text-muted hover:text-arcane-ink">
      {t("homebrew.title")}
    </Link>
  );
  const close = () => {
    setEditing(false);
    if (search.edit) void navigate({ to: "/homebrew/species/$slug", params: { slug }, search: {}, replace: true });
  };

  if (editing && editable) {
    return (
      <section className="grid gap-6">
        <PageHeader title={s.name} back={back} />
        <Card>
          <SpeciesForm species={species} onClose={close} />
        </Card>
      </section>
    );
  }
  return (
    <article className="grid gap-6">
      <PageHeader
        back={back}
        title={s.name}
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
        <Link to="/compendium/$kind/$slug" params={{ kind: "species", slug }} className="inline-flex items-center gap-1 text-sm text-arcane-ink underline-offset-4 hover:underline [&_svg]:size-4">
          <BookOpen aria-hidden />
          {t("homebrew.inCompendium")}
        </Link>
      </div>
      <EntryView kind="species" entry={s as ContentEntry} />
      <RulesSummary rules={s.rules} />
      {deleting && (
        <ConfirmDialog
          title={t("homebrew.species.deleteTitle", { name: s.name })}
          body={t("homebrew.species.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashSpecies(species);
            void navigate({ to: "/homebrew" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}

/** What the species does in the rules engine, in words. */
function RulesSummary({ rules }: { rules?: SpeciesRules }) {
  const { t } = useTranslation();
  const lines = [
    rules?.skills &&
      t("homebrew.species.summary.skills", {
        feature: rules.skills.feature,
        count: rules.skills.count,
        options: rules.skills.options.length === SKILLS.length ? t("homebrew.species.anySkill") : rules.skills.options.map((o) => t(`dnd5e.skills.${o}`)).join(", "),
      }),
    rules?.originFeat && t("homebrew.species.summary.originFeat", { feature: rules.originFeat.feature }),
    ...(rules?.choices ?? []).map((c) => t("homebrew.species.summary.choice", { feature: c.feature, options: c.options.join(", ") })),
    rules?.hitPointsPerLevel ? t("homebrew.species.summary.hitPoints", { count: rules.hitPointsPerLevel }) : undefined,
  ].filter(Boolean);
  return (
    <Section title={t("homebrew.species.rules")}>
      {lines.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-muted">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p className="text-faint">{t("homebrew.species.noRules")}</p>
      )}
    </Section>
  );
}

interface Draft {
  name: string;
  creatureType: string;
  sizes: Size[];
  speed: string;
  description: string;
  traits: { name: string; description: string }[];
  skills: { on: boolean; feature: string; count: string; options: SkillId[] };
  originFeat: { on: boolean; feature: string };
  choices: { feature: string; options: string }[];
  hitPointsPerLevel: string;
  players: boolean;
}

const toDraft = (s: Species): Draft => ({
  name: s.name,
  creatureType: s.creatureType,
  sizes: s.size.options,
  speed: String(s.speed.feet ?? 30),
  description: s.description ?? "",
  traits: s.traits ?? [],
  skills: s.rules?.skills
    ? { on: true, feature: s.rules.skills.feature, count: String(s.rules.skills.count), options: s.rules.skills.options }
    : { on: false, feature: "", count: "1", options: [] },
  originFeat: s.rules?.originFeat ? { on: true, feature: s.rules.originFeat.feature } : { on: false, feature: "" },
  choices: (s.rules?.choices ?? []).map((c) => ({ feature: c.feature, options: c.options.join(", ") })),
  hitPointsPerLevel: String(s.rules?.hitPointsPerLevel ?? 0),
  players: s.visibility === "players",
});

const list = (text: string) => [...new Set(text.split(",").map((x) => x.trim()).filter(Boolean))];
const int = (text: string) => Number.parseInt(text, 10);

/** "Small or Medium", "Medium". */
const sizeText = (sizes: Size[]) => SIZES.filter((s) => sizes.includes(s)).join(" or ");

function rulesOf(d: Draft): SpeciesRules | undefined {
  const skillCount = int(d.skills.count);
  const choices = d.choices
    .map((c) => ({ id: slugify(c.feature), feature: c.feature.trim(), options: list(c.options) as [string, ...string[]] }))
    .filter((c) => c.feature && c.options.length);
  const rules: SpeciesRules = {
    ...(d.skills.on && d.skills.options.length && skillCount >= 1
      ? { skills: { feature: d.skills.feature.trim() || "Skills", count: Math.min(skillCount, d.skills.options.length), options: d.skills.options as [SkillId, ...SkillId[]] } }
      : {}),
    ...(d.originFeat.on ? { originFeat: { feature: d.originFeat.feature.trim() || "Origin Feat" } } : {}),
    ...(choices.length ? { choices } : {}),
    ...(int(d.hitPointsPerLevel) > 0 ? { hitPointsPerLevel: Math.min(int(d.hitPointsPerLevel), 10) } : {}),
  };
  return Object.keys(rules).length ? rules : undefined;
}

/** Problems that block saving, as locale keys. */
function problems(d: Draft): string[] {
  const out: string[] = [];
  if (!d.name.trim()) out.push("name");
  if (!d.creatureType.trim()) out.push("creatureType");
  if (!d.sizes.length) out.push("sizes");
  if (!(int(d.speed) >= 0)) out.push("speed");
  if (d.traits.some((tr) => !tr.name.trim())) out.push("traitName");
  if (d.skills.on && !d.skills.options.length) out.push("skillOptions");
  if (new Set(d.choices.map((c) => slugify(c.feature))).size < d.choices.length) out.push("choiceNames");
  return out;
}

export function SpeciesForm({ species, onClose }: { species: StoredSpecies; onClose: () => void }) {
  const { t } = useTranslation();
  const [d, setDraft] = useState(() => toDraft(species.data));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((x) => ({ ...x, [key]: value }));
  const feet = int(d.speed);
  const changes = diff<Species>(species.data, {
    name: d.name.trim(),
    creatureType: d.creatureType.trim(),
    size: { text: sizeText(d.sizes), options: SIZES.filter((s) => d.sizes.includes(s)) as Species["size"]["options"] },
    speed: { text: `${feet} feet`, feet },
    description: d.description,
    traits: d.traits.map((tr) => ({ name: tr.name.trim(), description: tr.description })),
    rules: rulesOf(d),
    visibility: d.players ? "players" : "dm",
  });
  const blocking = problems(d);
  const allSkills = d.skills.options.length === SKILLS.length;

  return (
    <DocumentEditor stored={species} changes={changes} onClose={onClose} fieldLabel={(k) => t(`homebrew.species.fields.${k}` as "homebrew.species.fields.name")} invalid={blocking.length > 0}>
      <TextField label={t("fields.name")} value={d.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("compendium.species.creatureType")} value={d.creatureType} onChange={(e) => set("creatureType", e.target.value)} required />
        <TextField
          label={t("homebrew.species.speed")}
          type="number"
          min={0}
          step={5}
          value={d.speed}
          onChange={(e) => set("speed", e.target.value)}
          error={blocking.includes("speed") ? t("homebrew.species.problems.speed") : undefined}
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium text-ink">{t("homebrew.species.sizes")}</legend>
        <div className="flex flex-wrap gap-4">
          {SIZES.map((size) => (
            <Checkbox
              key={size}
              label={t(`homebrew.species.sizeNames.${size}`)}
              checked={d.sizes.includes(size)}
              onChange={(e) => set("sizes", e.target.checked ? [...d.sizes, size] : d.sizes.filter((x) => x !== size))}
            />
          ))}
        </div>
        {blocking.includes("sizes") && <p className="text-sm text-danger">{t("homebrew.species.problems.sizes")}</p>}
      </fieldset>
      <TextArea label={t("fields.description")} hint={t("fields.descriptionHint")} value={d.description} onChange={(e) => set("description", e.target.value)} rows={5} />

      <fieldset className="grid gap-3">
        <legend className="mb-1 font-display text-lg text-ink">{t("homebrew.species.traits")}</legend>
        <p className="text-sm text-muted">{t("homebrew.species.traitsHint")}</p>
        {d.traits.map((tr, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: traits have no id; their order is their identity
          <Card key={i} className="grid gap-3">
            <div className="flex items-end gap-2">
              <TextField
                className="flex-1"
                label={t("homebrew.species.traitName", { n: i + 1 })}
                value={tr.name}
                onChange={(e) => set("traits", d.traits.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                required
              />
              <Button variant="ghost" aria-label={t("homebrew.species.removeTrait", { n: i + 1 })} onClick={() => set("traits", d.traits.filter((_, j) => j !== i))}>
                <X />
              </Button>
            </div>
            <TextArea
              label={t("homebrew.species.traitText", { n: i + 1 })}
              value={tr.description}
              onChange={(e) => set("traits", d.traits.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
              rows={3}
            />
          </Card>
        ))}
        <Button size="sm" className="w-fit" onClick={() => set("traits", [...d.traits, { name: "", description: "" }])}>
          <Plus />
          {t("homebrew.species.addTrait")}
        </Button>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 font-display text-lg text-ink">{t("homebrew.species.rules")}</legend>
        <p className="text-sm text-muted">{t("homebrew.species.rulesHint")}</p>

        <Checkbox label={t("homebrew.species.grantsSkills")} checked={d.skills.on} onChange={(e) => set("skills", { ...d.skills, on: e.target.checked })} />
        {d.skills.on && (
          <Card className="grid gap-3">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label={t("homebrew.species.fromTrait")} placeholder="Keen Senses" value={d.skills.feature} onChange={(e) => set("skills", { ...d.skills, feature: e.target.value })} />
              <TextField label={t("homebrew.species.howMany")} type="number" min={1} max={18} value={d.skills.count} onChange={(e) => set("skills", { ...d.skills, count: e.target.value })} />
            </div>
            <Checkbox
              label={t("homebrew.species.anySkill")}
              checked={allSkills}
              onChange={(e) => set("skills", { ...d.skills, options: e.target.checked ? SKILLS.map((s) => s.id) : [] })}
            />
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <legend className="sr-only">{t("homebrew.species.skillOptions")}</legend>
              {SKILLS.map((s) => (
                <Checkbox
                  key={s.id}
                  label={t(`dnd5e.skills.${s.id}`)}
                  checked={d.skills.options.includes(s.id)}
                  onChange={(e) => set("skills", { ...d.skills, options: e.target.checked ? [...d.skills.options, s.id] : d.skills.options.filter((x) => x !== s.id) })}
                />
              ))}
            </fieldset>
            {blocking.includes("skillOptions") && <p className="text-sm text-danger">{t("homebrew.species.problems.skillOptions")}</p>}
          </Card>
        )}

        <Checkbox label={t("homebrew.species.grantsOriginFeat")} checked={d.originFeat.on} onChange={(e) => set("originFeat", { ...d.originFeat, on: e.target.checked })} />
        {d.originFeat.on && (
          <TextField label={t("homebrew.species.fromTrait")} placeholder="Versatile" value={d.originFeat.feature} onChange={(e) => set("originFeat", { ...d.originFeat, feature: e.target.value })} />
        )}

        <div className="grid gap-3">
          <p className="font-medium text-ink">{t("homebrew.species.choices")}</p>
          <p className="text-sm text-muted">{t("homebrew.species.choicesHint")}</p>
          {d.choices.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: choices are edited in place by position
            <Card key={i} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
              <TextField label={t("homebrew.species.choiceName", { n: i + 1 })} placeholder="Lineage" value={c.feature} onChange={(e) => set("choices", d.choices.map((x, j) => (j === i ? { ...x, feature: e.target.value } : x)))} />
              <TextField
                label={t("homebrew.species.choiceOptions", { n: i + 1 })}
                hint={t("fields.tagsHint")}
                value={c.options}
                onChange={(e) => set("choices", d.choices.map((x, j) => (j === i ? { ...x, options: e.target.value } : x)))}
              />
              <Button variant="ghost" aria-label={t("homebrew.species.removeChoice", { n: i + 1 })} onClick={() => set("choices", d.choices.filter((_, j) => j !== i))}>
                <X />
              </Button>
            </Card>
          ))}
          {blocking.includes("choiceNames") && <p className="text-sm text-danger">{t("homebrew.species.problems.choiceNames")}</p>}
          <Button size="sm" className="w-fit" onClick={() => set("choices", [...d.choices, { feature: "", options: "" }])}>
            <Plus />
            {t("homebrew.species.addChoice")}
          </Button>
        </div>

        <TextField
          className="w-60"
          label={t("homebrew.species.hitPointsPerLevel")}
          hint={t("homebrew.species.hitPointsPerLevelHint")}
          type="number"
          min={0}
          max={10}
          value={d.hitPointsPerLevel}
          onChange={(e) => set("hitPointsPerLevel", e.target.value)}
        />
      </fieldset>

      <Checkbox label={t("fields.visibility")} hint={t("homebrew.visibilityHint")} checked={d.players} onChange={(e) => set("players", e.target.checked)} />
    </DocumentEditor>
  );
}
