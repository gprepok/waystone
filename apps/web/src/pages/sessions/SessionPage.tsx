import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card } from "@waystone/ui";
import { CalendarDays, Pencil, Play, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { nowTimestamp } from "../../data/ids";
import { usePlayers } from "../../data/players";
import { saveChanges } from "../../data/save";
import { type StoredSession, sessionStatus, trashSession, useSessions } from "../../data/sessions";
import { type StoredCampaign, useCampaigns } from "../../data/worlds";
import { campaignStream } from "../../dice/DiceTray";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MentionedIn } from "../mentions";
import { SessionForm, SessionLog, SessionStatusBadge, formatDate } from "./components";

const route = getRouteApi("/sessions/$sessionId");

export function SessionPage() {
  const { t } = useTranslation();
  const { sessionId } = route.useParams();
  const sessions = useSessions();
  const campaigns = useCampaigns();

  if (sessions.status === "loading" || campaigns.status === "loading") return <CardGridSkeleton count={1} />;
  if (sessions.status === "error") return <LoadError error={sessions.error} />;
  const session = sessions.docs.find((s) => s.data.id === sessionId);
  const campaign = campaigns.status === "ready" ? campaigns.docs.find((c) => c.data.id === session?.data.campaignId) : undefined;
  if (!session || !campaign) return <EmptyState icon={<CalendarDays />} title={t("sessions.title")} body={t("sessions.notFound")} />;
  return <SessionView session={session} campaign={campaign} />;
}

function SessionView({ session, campaign }: { session: StoredSession; campaign: StoredCampaign }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const players = usePlayers(campaign);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const s = session.data;
  const editable = canEdit && !session.readOnly;
  const status = sessionStatus(s);
  const attending = players.status === "ready" ? players.docs.filter((p) => s.attendance?.includes(p.data.id)) : [];

  const back = (
    <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.data.id }} search={{ tab: "sessions" }} className="w-fit text-sm text-muted hover:text-arcane-ink">
      {campaign.data.name}
    </Link>
  );

  if (editing) {
    return (
      <section className="grid gap-6">
        <PageHeader title={s.name} back={back} />
        <Card>
          <SessionForm session={session} campaign={campaign} onClose={() => setEditing(false)} />
        </Card>
      </section>
    );
  }

  return (
    <article className="grid gap-8">
      <PageHeader
        back={back}
        title={s.name}
        subtitle={formatDate(s.date, i18n.language)}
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
              {status === "planned" && (
                <Button variant="primary" onClick={() => void saveChanges(session, { startedAt: nowTimestamp() })}>
                  <Play />
                  {t("sessions.start")}
                </Button>
              )}
              {status === "running" && (
                <Button variant="primary" onClick={() => void saveChanges(session, { endedAt: nowTimestamp() })}>
                  <Square />
                  {t("sessions.end")}
                </Button>
              )}
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <SessionStatusBadge session={s} />
        <VisibilityBadge visibility={s.visibility} />
        <Tags tags={s.tags} />
      </div>
      {status === "running" && <p className="text-muted">{t("sessions.runningHint")}</p>}
      {attending.length > 0 && (
        <p className="text-muted">
          <span className="font-bold text-ink">{t("sessions.attendance")}:</span> {attending.map((p) => p.data.name).join(", ")}
        </p>
      )}

      <Section title={t("sessions.recap")}>{s.recap ? <Prose text={s.recap} /> : <p className="text-faint">{t("sessions.noRecap")}</p>}</Section>

      <Section title={t("sessions.log.title")}>
        <SessionLog session={s} stream={campaignStream(campaign)} />
      </Section>

      {s.dmNotes && (
        <Section title={t("sessions.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
          <Card className="border-dashed">
            <Prose text={s.dmNotes} />
          </Card>
        </Section>
      )}
      <MentionedIn id={s.id} />

      {deleting && (
        <ConfirmDialog
          title={t("sessions.deleteTitle", { name: s.name })}
          body={t("sessions.deleteBody")}
          confirmLabel={t("common.delete")}
          busyLabel={t("common.deleting")}
          onConfirm={async () => {
            await trashSession(session);
            void navigate({ to: "/campaigns/$campaignId", params: { campaignId: campaign.data.id }, search: { tab: "sessions" } });
          }}
          onClose={() => setDeleting(false)}
          errorText={(err) => deleteErrorText(err, t)}
        />
      )}
    </article>
  );
}
