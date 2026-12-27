import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { clearRulesCache } from "../../content/rules";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const PLAYER_ID = "01ARYZ6S41041061050R3GG28C";
const CAMPAIGN_DIR = `worlds/sunken-${WORLD_ID}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`worlds/sunken-${WORLD_ID}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/players/${PLAYER_ID}.json`, {
    kind: "player", schemaVersion: 1, id: PLAYER_ID, name: "Alex", active: true, createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const sessionFile = (server: ReturnType<typeof fakeServer>) => [...server.files.entries()].find(([p]) => p.startsWith(`${CAMPAIGN_DIR}/sessions/`));

/** Roll one die from the dice tray. */
async function rollD6(face: number) {
  vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint32Array) => {
    array[0] = face - 1;
    return array;
  }) as unknown as typeof crypto.getRandomValues);
  const tray = screen.queryByRole("dialog", { name: "Dice" }) ?? (fireEvent.click(screen.getByRole("button", { name: "Dice" })), await screen.findByRole("dialog", { name: "Dice" }));
  await within(tray).findByRole("option", { name: "The Drowned Crown" });
  fireEvent.click(within(tray).getByRole("button", { name: "Roll a d6" }));
}

beforeEach(() => {
  clearContentCache();
  clearRulesCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sessions", () => {
  it("creates the next session, logs its rolls between start and end", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=sessions`);
    const create = await screen.findByRole("button", { name: "New session" });
    await vi.waitFor(() => expect(create).toBeEnabled()); // once the campaign's sessions are loaded (for the number)
    fireEvent.click(create);
    expect(await screen.findByRole("heading", { name: "Session 1", level: 1 })).toBeInTheDocument();
    const [, file] = sessionFile(server)!;
    expect(validateDocument("session", file.data)).toMatchObject({ ok: true });
    expect(file.data).toMatchObject({ number: 1, name: "Session 1", visibility: "players" });
    expect(screen.getByText("The log starts when you start the session.")).toBeInTheDocument();

    await rollD6(2); // before it starts: not in its log
    await vi.waitFor(() => expect(server.events).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(await screen.findByText("In progress")).toBeInTheDocument();
    await rollD6(5);
    const log = await screen.findByRole("list", { name: "Session log" });
    await vi.waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(1));
    expect(within(log).getByText("1d6 = 5")).toBeInTheDocument();
    expect(screen.getByText("1 rolls · 0 natural 20s · 0 level-ups")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(await screen.findByText("Played")).toBeInTheDocument();
    await rollD6(3); // after it ended: not in its log either
    await vi.waitFor(() => expect(server.events).toHaveLength(3));
    expect(within(screen.getByRole("list", { name: "Session log" })).getAllByRole("listitem")).toHaveLength(1);
    const saved = sessionFile(server)![1].data;
    expect(saved.startedAt).toBeTruthy();
    expect(saved.endedAt).toBeTruthy();
  });

  it("records attendance, a recap with mentions and DM notes", async () => {
    const server = seed();
    const id = "01ARYZ6S41041061050R3GG28S";
    server.put(`${CAMPAIGN_DIR}/sessions/${id}.json`, {
      kind: "session", schemaVersion: 1, id, campaignId: CAMPAIGN_ID, number: 4, name: "Session 4", date: "2026-12-27",
      visibility: "players", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/sessions/${id}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Into the Vaults" } });
    fireEvent.click(await screen.findByLabelText("Alex"));
    fireEvent.change(screen.getByLabelText("Recap"), { target: { value: "The party met @[The Drowned Crown](campaign:01ARYZ6S41041061050R3GG28B)." } });
    fireEvent.change(screen.getByLabelText("DM notes"), { target: { value: "The mayor is the villain." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(server.files.get(`${CAMPAIGN_DIR}/sessions/${id}.json`)?.data).toMatchObject({
        name: "Into the Vaults",
        attendance: [PLAYER_ID],
        recap: "The party met @[The Drowned Crown](campaign:01ARYZ6S41041061050R3GG28B).",
        dmNotes: "The mayor is the villain.",
      }),
    );
    await screen.findByRole("button", { name: "Edit" }); // back on the session's page
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Attendance: Alex")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "The Drowned Crown" }).length).toBeGreaterThan(1); // the way back, and the recap's mention
  });
});
