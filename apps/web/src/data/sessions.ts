import type { SessionDocument } from "@waystone/schema";
import { useMemo } from "react";
import { type StoredDocument, type TrashItem, storage } from "../storage";
import { type CollectionState, announceWrite, useCollection } from "./collection";
import { newId, nowTimestamp } from "./ids";
import { saveChanges } from "./save";
import type { StoredCampaign } from "./worlds";

/**
 * A campaign's game sessions (PLANNING.md Phase 3.2): date, attendance, recap and DM notes. What
 * happened in play comes from the campaign's event log between `startedAt` and `endedAt`.
 */

export type Session = SessionDocument & { [key: string]: unknown };
export type StoredSession = StoredDocument<Session>;
export type SessionStatus = "planned" | "running" | "played";

/** `worlds/<world>/campaigns/<campaign>/sessions/<id>.json`. */
export const SESSION_FILE = /^worlds\/[^/]+\/campaigns\/[^/]+\/sessions\/[^/]+\.json$/;

export function sessionsDir(campaign: StoredCampaign): string {
  return `${campaign.path.slice(0, campaign.path.lastIndexOf("/"))}/sessions`;
}

/** Every session in the library (or one campaign's), newest first. */
export function useSessions(campaignId?: string): CollectionState<Session> {
  const state = useCollection<Session>("worlds", SESSION_FILE, "session");
  return useMemo(() => {
    if (state.status !== "ready") return state;
    const docs = state.docs.filter((s) => !campaignId || s.data.campaignId === campaignId).sort((a, b) => b.data.number - a.data.number);
    return { status: "ready", docs };
  }, [state, campaignId]);
}

export function sessionStatus(s: Session): SessionStatus {
  if (s.endedAt) return "played";
  return s.startedAt ? "running" : "planned";
}

/** Today in the local calendar, as the schemas' `date`. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The next session of a campaign: numbered after the last, dated today, shared (the recap is for the players). */
export async function createSession(campaign: StoredCampaign, existing: Session[]): Promise<StoredSession> {
  const now = nowTimestamp();
  const number = Math.max(0, ...existing.map((s) => s.number)) + 1;
  const data: Session = {
    kind: "session",
    schemaVersion: 1,
    id: newId(),
    campaignId: campaign.data.id,
    number,
    name: `Session ${number}`,
    date: today(),
    visibility: "players",
    createdAt: now,
    updatedAt: now,
  };
  const path = `${sessionsDir(campaign)}/${data.id}.json`;
  const rev = await storage.writeDocument(path, data, null);
  announceWrite(path);
  return { path, rev, data, migrated: false, readOnly: false };
}

export function trashSession(session: StoredSession): Promise<TrashItem> {
  return storage.trashDocument(session.path, session.rev);
}

/** The smallest event id after `iso`: the event log is asked for what came since a session started. */
export function idBefore(iso: string): string {
  const ms = Date.parse(iso) - 1;
  return `${newId(ms, new Uint8Array(10).fill(255))}`;
}

/** The lists a session keeps for the DM's plan (PLANNING.md Phase 3.9). */
export type SessionList = "scenes" | "threads" | "checklist" | "awarded";

/**
 * Change one of the session's lists. `update` is applied to the latest saved list, so quick
 * changes (a second tick before the first has saved, or a change in another window) all count.
 */
export async function updateList<K extends SessionList>(
  session: StoredSession,
  field: K,
  update: (list: NonNullable<Session[K]>) => NonNullable<Session[K]>,
): Promise<void> {
  let target = session;
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = update((target.data[field] ?? []) as NonNullable<Session[K]>);
    const result = await saveChanges(target, { [field]: next } as Partial<Session>);
    if (result.status !== "conflict") return;
    target = result.latest as StoredSession;
  }
}
