import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card } from "@waystone/ui";
import { BookOpenText, Flag, Pencil, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { trashEntity, useFactions, useLore } from "../../data/factions";
import { useLocations } from "../../data/locations";
import { useNpcs } from "../../data/npcs";
import { type StoredWorld, useCampaigns, useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import type { StoredDocument } from "../../storage";
import { CardGrid, CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { PinnedOn } from "../maps/pins";
import { MentionedIn } from "../mentions";
import { AttitudeBadge, NpcCard } from "../npcs/components";
import { CreateEntityDialog, FactionCard, FactionForm, LoreForm, LoreRow } from "./components";

const factionRoute = getRouteApi("/factions/$factionId");
const loreRoute = getRouteApi("/lore/$loreId");

/** Header, edit/delete, DM notes and "in campaigns" around a faction's or lore entry's own content. */
function EntityPage({
  doc,
  kind,
  tab,
  badges,
  form,
  children,
}: {
  doc: StoredDocument<{ kind: string; schemaVersion: number; id: string; worldId: string; name: string; summary?: string; description?: string; dmNotes?: string; tags?: string[]; visibility: "dm" | "players" }>;
  kind: "factions" | "lore";
  tab: "factions" | "lore";
  badges: ReactNode;
  form: (onClose: () => void) => ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canEdit = useCanEdit() && !doc.readOnly;
  const worlds = useWorlds();
  const campaigns = useCampaigns();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const d = doc.data;
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === d.worldId) : undefined;
  const involvedIn = campaigns.status === "ready" ? campaigns.docs.filter((c) => c.data.involves?.[kind]?.includes(d.id)) : [];
  const back = world && (
    <Link to="/worlds/$worldId" params={{ worldId: world.data.id }} search={{ tab }} className="w-fit text-sm text-muted hover:text-arcane-ink">
      {world.data.name}
    </Link>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={d.name} back={back} />
        <Card>{form(() => setEditing(false))}</Card>
      </section>
    );
  }
  return (
    <article className="grid gap-8">
      <PageHeader
        back={back}
        title={d.name}
        subtitle={d.summary}
        actions={
          canEdit && (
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
        {badges}
        <VisibilityBadge visibility={d.visibility} />
        <Tags tags={d.tags} />
      </div>
      {children}
      {d.description && <Prose text={d.description} />}
      <MentionedIn id={d.id} />
      {involvedIn.length > 0 && (
        <Section title={t("locations.inCampaigns")}>
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            {involvedIn.map((c) => (
              <Link key={c.path} to="/campaigns/$campaignId" params={{ campaignId: c.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {c.data.name}
              </Link>
            ))}
          </p>
        </Section>
      )}
      {d.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={d.dmNotes} />
          </Card>
        </Section>
      )}
      {deleting && (
        <ConfirmDialog
          title={t("factions.deleteTitle", { name: d.name })}
          body={t("factions.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashEntity(doc);
            void navigate(world ? { to: "/worlds/$worldId", params: { worldId: world.data.id }, search: { tab } } : { to: "/worlds" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}

export function FactionPage() {
  const { t } = useTranslation();
  const { factionId } = factionRoute.useParams();
  const factions = useFactions();
  const npcs = useNpcs();
  const locations = useLocations();
  if (factions.status === "loading") return <CardGridSkeleton count={1} />;
  if (factions.status === "error") return <LoadError error={factions.error} />;
  const faction = factions.docs.find((f) => f.data.id === factionId);
  if (!faction) return <EmptyState icon={<Flag />} title={t("factions.title")} body={t("factions.notFound")} />;
  const f = faction.data;
  const members = npcs.status === "ready" ? npcs.docs.filter((n) => n.data.factionId === f.id) : [];
  const leader = npcs.status === "ready" ? npcs.docs.find((n) => n.data.id === f.leaderId) : undefined;
  const hq = locations.status === "ready" ? locations.docs.find((l) => l.data.id === f.headquartersId) : undefined;
  return (
    <EntityPage doc={faction} kind="factions" tab="factions" badges={<AttitudeBadge attitude={f.attitude} />} form={(close) => <FactionForm faction={faction} onClose={close} />}>
      {(leader || hq) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
          {leader && (
            <span>
              {t("factions.leader")}:{" "}
              <Link to="/bestiary/$npcId" params={{ npcId: leader.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {leader.data.name}
              </Link>
            </span>
          )}
          {hq && (
            <span>
              {t("factions.headquarters")}:{" "}
              <Link to="/locations/$locationId" params={{ locationId: hq.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {hq.data.name}
              </Link>
            </span>
          )}
        </p>
      )}
      <PinnedOn id={f.id} />
      {f.goals && (
        <Section title={t("factions.goals")}>
          <Prose text={f.goals} />
        </Section>
      )}
      <Section title={t("factions.members")}>
        {members.length ? (
          <CardGrid>
            {members.map((n) => (
              <NpcCard key={n.path} npc={n} />
            ))}
          </CardGrid>
        ) : (
          <p className="text-faint">{t("factions.noMembers")}</p>
        )}
      </Section>
    </EntityPage>
  );
}

export function LorePage() {
  const { t } = useTranslation();
  const { loreId } = loreRoute.useParams();
  const lore = useLore();
  if (lore.status === "loading") return <CardGridSkeleton count={1} />;
  if (lore.status === "error") return <LoadError error={lore.error} />;
  const entry = lore.docs.find((l) => l.data.id === loreId);
  if (!entry) return <EmptyState icon={<BookOpenText />} title={t("lore.title")} body={t("lore.notFound")} />;
  return <EntityPage doc={entry} kind="lore" tab="lore" badges={<Badge>{t(`lore.categories.${entry.data.category}`)}</Badge>} form={(close) => <LoreForm lore={entry} onClose={close} />} />;
}

/** The world's factions (cards) on its Factions tab. */
export function FactionsSection({ world, editable }: { world: StoredWorld; editable: boolean }) {
  const { t } = useTranslation();
  const factions = useFactions(world.data.id);
  const npcs = useNpcs(world.data.id);
  const [creating, setCreating] = useState(false);
  return (
    <Section title={t("factions.title")} actions={editable && <Button size="sm" onClick={() => setCreating(true)}><Plus />{t("factions.new")}</Button>}>
      {factions.status === "loading" && <CardGridSkeleton count={2} />}
      {factions.status === "error" && <LoadError error={factions.error} />}
      {factions.status === "ready" &&
        (factions.docs.length === 0 ? (
          <EmptyState icon={<Flag />} title={t("factions.empty.title")} body={t("factions.empty.body")} />
        ) : (
          <CardGrid>
            {factions.docs.map((f) => (
              <FactionCard key={f.path} faction={f} memberCount={npcs.status === "ready" ? npcs.docs.filter((n) => n.data.factionId === f.data.id).length : undefined} />
            ))}
          </CardGrid>
        ))}
      {creating && <CreateEntityDialog world={world} kind="faction" onClose={() => setCreating(false)} />}
    </Section>
  );
}

/** The world's lore, grouped by category, on its Lore tab. */
export function LoreSection({ world, editable }: { world: StoredWorld; editable: boolean }) {
  const { t } = useTranslation();
  const lore = useLore(world.data.id);
  const [creating, setCreating] = useState(false);
  const categories = lore.status === "ready" ? [...new Set(lore.docs.map((l) => l.data.category))] : [];
  return (
    <Section title={t("lore.title")} actions={editable && <Button size="sm" onClick={() => setCreating(true)}><Plus />{t("lore.new")}</Button>}>
      {lore.status === "loading" && <CardGridSkeleton count={1} />}
      {lore.status === "error" && <LoadError error={lore.error} />}
      {lore.status === "ready" && lore.docs.length === 0 && <EmptyState icon={<BookOpenText />} title={t("lore.empty.title")} body={t("lore.empty.body")} />}
      {lore.status === "ready" &&
        categories.map((c) => (
          <div key={c} className="grid gap-1">
            <h3 className="text-sm font-bold tracking-[0.08em] text-faint uppercase">{t(`lore.categories.${c}`)}</h3>
            <ul className="grid gap-1">
              {lore.docs
                .filter((l) => l.data.category === c)
                .map((l) => (
                  <li key={l.path}>
                    <LoreRow lore={l} />
                  </li>
                ))}
            </ul>
          </div>
        ))}
      {creating && <CreateEntityDialog world={world} kind="lore" onClose={() => setCreating(false)} />}
    </Section>
  );
}
