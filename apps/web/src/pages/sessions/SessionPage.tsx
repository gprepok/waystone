import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { Badge, Button, Card, TabPanel, Tabs } from "@waystone/ui";
import { CalendarDays, Maximize2, Pencil, Play, Square, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteErrorText } from "../../data/deleteErrors";
import { nowTimestamp } from "../../data/ids";
import { usePlayers } from "../../data/players";
import { saveChanges } from "../../data/save";
import { type SessionStatus, type StoredSession, sessionStatus, trashSession, useSessions } from "../../data/sessions";
import { type StoredCampaign, useCampaigns } from "../../data/worlds";
import { campaignStream } from "../../dice/DiceTray";
import { useCanEdit } from "../../library";
import { CardGridSkeleton, ConfirmDialog, EmptyState, LoadError, PageHeader, Prose, Section, Tags, VisibilityBadge } from "../common";
import { MentionedIn } from "../mentions";
import { FullScreenPlay } from "./FullScreenPlay";
import { PlayView } from "./PlayView";
import { SessionForm, SessionLog, SessionStatusBadge, formatDate } from "./components";

const route = getRouteApi("/sessions/$sessionId");

type Mode = "prepare" | "play" | "wrapup";
const MODES: Mode[] = ["prepare", "play", "wrapup"];
/** The mode a session opens in: what it is ready for. */
const DEFAULT_MODE: Record<SessionStatus, Mode> = { planned: "prepare", running: "play", played: "wrapup" };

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
  const previous = sessions.docs.filter((s) => s.data.campaignId === campaign.data.id && s.data.number < session.data.number).sort((a, b) => b.data.number - a.data.number)[0];
  return <SessionView session={session} campaign={campaign} previous={previous} />;
}

function SessionView({ session, campaign, previous }: { session: StoredSession; campaign: StoredCampaign; previous?: StoredSession }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const search = route.useSearch() as { mode?: string; full?: string };
  const canEdit = useCanEdit();
  const players = usePlayers(campaign);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const s = session.data;
  const editable = canEdit && !session.readOnly;
  const status = sessionStatus(s);
  const mode = MODES.find((m) => m === search.mode) ?? DEFAULT_MODE[status];
  const setMode = (next: string) =>
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id }, search: next === DEFAULT_MODE[status] ? {} : { mode: next }, replace: true });
  // Full screen is kept in the address, so a reload stays in it.
  const full = search.full === "1" && mode === "play" && status === "running";
  const setFull = useCallback(
    (on: boolean) =>
      void navigate({
        to: "/sessions/$sessionId",
        params: { sessionId: s.id },
        search: (prev: Record<string, string | undefined>) => {
          const { full: _old, ...rest } = prev;
          return on ? { ...rest, full: "1" } : rest;
        },
        replace: true,
      }),
    [navigate, s.id],
  );
  const attending = players.status === "ready" ? players.docs.filter((p) => s.attendance?.includes(p.data.id)) : [];

  const start = async () => {
    await saveChanges(session, { startedAt: nowTimestamp() });
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id }, search: {}, replace: true });
  };
  const end = async () => {
    await saveChanges(session, { endedAt: nowTimestamp() });
    void navigate({ to: "/sessions/$sessionId", params: { sessionId: s.id }, search: {}, replace: true });
  };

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
    <article className="grid gap-6">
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
                <Button variant="primary" onClick={() => void start()}>
                  <Play />
                  {t("sessions.start")}
                </Button>
              )}
              {status === "running" && (
                <Button variant="primary" onClick={() => void end()}>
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

      <Tabs
        idPrefix="session"
        label={t("sessions.modes.label")}
        value={mode}
        onChange={setMode}
        tabs={MODES.map((m) => ({ id: m, label: t(`sessions.modes.${m}`) }))}
      />
      <TabPanel idPrefix="session" tabId={mode}>
        {mode === "prepare" && (
          <div className="grid gap-6">
            {previous && (
              <Section title={t("sessions.lastTime", { name: previous.data.name })}>
                {previous.data.recap ? <Prose text={previous.data.recap} /> : <p className="text-faint">{t("sessions.noRecap")}</p>}
              </Section>
            )}
            <Section title={t("sessions.attendance")}>
              {attending.length ? <p className="text-ink">{attending.map((p) => p.data.name).join(", ")}</p> : <p className="text-faint">{t("sessions.noAttendance")}</p>}
            </Section>
            <Section title={t("sessions.dmNotes")} badge={<Badge>{t("common.dmOnly")}</Badge>}>
              {s.dmNotes ? (
                <Card className="border-dashed">
                  <Prose text={s.dmNotes} />
                </Card>
              ) : (
                <p className="text-faint">{t("sessions.noDmNotes")}</p>
              )}
            </Section>
          </div>
        )}

        {mode === "play" &&
          (status === "running" ? (
            full ? (
              <FullScreenPlay title={s.name} subtitle={campaign.data.name} onExit={() => setFull(false)} {...(editable ? { onEnd: () => void end() } : {})}>
                <PlayView session={session} campaign={campaign} />
              </FullScreenPlay>
            ) : (
              <div className="grid gap-3">
                <Button className="justify-self-end" size="sm" onClick={() => setFull(true)}>
                  <Maximize2 />
                  {t("play.fullScreen.enter")}
                </Button>
                <PlayView session={session} campaign={campaign} />
              </div>
            )
          ) : (
            <Card className="grid justify-items-start gap-3">
              <p className="text-muted">{t(status === "planned" ? "sessions.play.notStarted" : "sessions.play.ended")}</p>
              {status === "planned" && editable && (
                <Button variant="primary" onClick={() => void start()}>
                  <Play />
                  {t("sessions.start")}
                </Button>
              )}
              {status === "played" && (
                <Button onClick={() => setMode("wrapup")}>{t("sessions.modes.wrapup")}</Button>
              )}
            </Card>
          ))}

        {mode === "wrapup" && (
          <div className="grid gap-6">
            {attending.length > 0 && (
              <p className="text-muted">
                <span className="font-bold text-ink">{t("sessions.attendance")}:</span> {attending.map((p) => p.data.name).join(", ")}
              </p>
            )}
            <Section title={t("sessions.recap")}>{s.recap ? <Prose text={s.recap} /> : <p className="text-faint">{t("sessions.noRecap")}</p>}</Section>
            <Section title={t("sessions.log.title")}>
              <SessionLog session={s} stream={campaignStream(campaign)} />
            </Section>
            <MentionedIn id={s.id} />
          </div>
        )}
      </TabPanel>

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
