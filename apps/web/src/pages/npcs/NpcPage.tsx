import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, Select } from "@waystone/ui";
import { BookOpen, PenLine, Pencil, Skull, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { entrySlug } from "../../content/api";
import { LightStatBlockView } from "../../content/views/LightStatBlockView";
import { deleteErrorText } from "../../data/deleteErrors";
import { useFactions } from "../../data/factions";
import { useLocations } from "../../data/locations";
import { BLANK_STATS, monsterToStats, trashNpc, useNpcs } from "../../data/npcs";
import { saveChanges } from "../../data/save";
import { useWorlds } from "../../data/worlds";
import { useCanEdit } from "../../library";
import { PinnedOn } from "../maps/pins";
import { PictureView } from "../pictures";
import { BackLink, CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MentionedIn } from "../mentions";
import { LinkedQuests } from "../quests/components";
import { AttitudeBadge, NpcForm, useMonsters } from "./components";

const route = getRouteApi("/bestiary/$npcId");

export function NpcPage() {
  const { t } = useTranslation();
  const { npcId } = route.useParams();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const npcs = useNpcs();
  const worlds = useWorlds();
  const monsters = useMonsters();
  const locations = useLocations();
  const factions = useFactions();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  const back = <BackLink to="/bestiary">{t("npcs.title")}</BackLink>;

  if (npcs.status === "loading") return <CardGridSkeleton count={1} />;
  if (npcs.status === "error") return <LoadError error={npcs.error} />;
  const npc = npcs.docs.find((n) => n.data.id === npcId);
  if (!npc) {
    return (
      <section className="grid gap-6">
        {back}
        <EmptyState icon={<Skull />} title={t("npcs.title")} body={t("npcs.notFound")} />
      </section>
    );
  }
  const n = npc.data;
  const world = worlds.status === "ready" ? worlds.docs.find((w) => w.data.id === n.worldId) : undefined;
  const editable = canEdit && !npc.readOnly;
  const place = locations.status === "ready" ? locations.docs.find((l) => l.data.id === n.locationId) : undefined;
  const group = factions.status === "ready" ? factions.docs.find((f) => f.data.id === n.factionId) : undefined;

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={n.name} back={back} />
        <Card>
          <NpcForm npc={npc} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  const addStats = async (fromKey: string) => {
    const monster = monsters.find((m) => m.key === fromKey);
    await saveChanges(npc, monster ? { stats: monsterToStats(monster), source: monster.key } : { stats: BLANK_STATS });
    if (!monster) setEditing(true);
  };

  return (
    <article className="grid gap-6">
      <PageHeader
        back={back}
        title={n.name}
        subtitle={n.summary}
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
        <Badge>{t(`npcs.categories.${n.category}`)}</Badge>
        <AttitudeBadge attitude={n.attitude} />
        {n.status && <Badge tone={n.status === "alive" ? "success" : "warning"}>{t(`npcs.statuses.${n.status}`)}</Badge>}
        <VisibilityBadge visibility={n.visibility} />
        <Tags tags={n.tags} />
      </div>
      {n.picture && <PictureView picture={n.picture} alt={n.name} className="w-full max-w-xs" sizes="20rem" />}
      <PinnedOn id={n.id} />
      {(world || place || group || n.location || n.faction) && (
        <p className="text-muted">
          {[
            world && (
              <Link key="w" to="/worlds/$worldId" params={{ worldId: world.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {world.data.name}
              </Link>
            ),
            place && (
              <Link key="p" to="/locations/$locationId" params={{ locationId: place.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {t("npcs.at", { location: place.data.name })}
              </Link>
            ),
            n.location && <span key="l">{t("npcs.at", { location: n.location })}</span>,
            group && (
              <Link key="g" to="/factions/$factionId" params={{ factionId: group.data.id }} className="text-arcane-ink underline-offset-4 hover:underline">
                {t("npcs.of", { faction: group.data.name })}
              </Link>
            ),
            n.faction && <span key="f">{t("npcs.of", { faction: n.faction })}</span>,
          ]
            .filter(Boolean)
            .flatMap((el, i) => (i ? [" · ", el] : [el]))}
        </p>
      )}

      {n.description && <Prose text={n.description} />}

      {n.stats ? (
        <div className="grid gap-2">
          <LightStatBlockView name={n.name} stats={n.stats} />
          {n.source && (
            <p className="text-sm text-faint">
              <BookOpen className="mr-1 inline size-3.5" aria-hidden />
              {t("npcs.copiedFrom")}{" "}
              <Link to="/compendium/$kind/$slug" params={{ kind: "monsters", slug: entrySlug(n.source) }} className="text-arcane-ink underline-offset-4 hover:underline">
                {monsters.find((m) => m.key === n.source)?.name ?? entrySlug(n.source)}
              </Link>
            </p>
          )}
        </div>
      ) : (
        editable && (
          <Card className="grid gap-3">
            <p className="text-muted">{t("npcs.noStatsYet")}</p>
            <div className="flex flex-wrap items-end gap-2">
              <Select
                className="min-w-64 flex-1"
                label={t("npcs.fromMonster")}
                value={copyFrom}
                onChange={(e) => setCopyFrom(e.target.value)}
                options={[{ value: "", label: t("builder.choose") }, ...monsters.map((m) => ({ value: m.key, label: m.name }))]}
              />
              <Button disabled={!copyFrom} onClick={() => void addStats(copyFrom)}>
                <BookOpen />
                {t("npcs.copy")}
              </Button>
              <Button variant="ghost" onClick={() => void addStats("")}>
                <PenLine />
                {t("npcs.writeOwn")}
              </Button>
            </div>
          </Card>
        )
      )}

      <MentionedIn id={n.id} />

      <LinkedQuests title={t("quests.givesQuests")} filter={(q) => q.data.giverId === n.id} />

      {n.dmNotes && (
        <Section title={t("fields.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={n.dmNotes} />
          </Card>
        </Section>
      )}

      {deleting && (
        <ConfirmDialog
          title={t("npcs.deleteTitle", { name: n.name })}
          body={t("npcs.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashNpc(npc);
            void navigate({ to: "/bestiary" });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}
