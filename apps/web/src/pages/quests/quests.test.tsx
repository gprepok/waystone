import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../../content/api";
import { router as appRouter } from "../../router";
import { fakeServer } from "../../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const CAMPAIGN_ID = "01ARYZ6S41041061050R3GG28B";
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const PORT = "01ARYZ6S41041061050R3GG28F";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const CAMPAIGN_DIR = `${WORLD_DIR}/campaigns/crown-${CAMPAIGN_ID}`;
const TS = "2026-12-27T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${CAMPAIGN_DIR}/campaign.json`, {
    kind: "campaign", schemaVersion: 1, id: CAMPAIGN_ID, worldId: WORLD_ID, name: "The Drowned Crown",
    system: { id: "dnd5e", ruleset: "2024" }, status: "active", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/npcs/${NPC_ID}.json`, {
    kind: "npc", schemaVersion: 1, id: NPC_ID, worldId: WORLD_ID, name: "Harbourmaster Ilse", category: "npc",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(`${WORLD_DIR}/entities/locations/${PORT}.json`, {
    kind: "location", schemaVersion: 1, id: PORT, worldId: WORLD_ID, name: "Gull’s Rest", type: "town",
    visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const questFile = (server: ReturnType<typeof fakeServer>) =>
  [...server.files.entries()].find(([p]) => p.startsWith(`${CAMPAIGN_DIR}/quests/`)) ?? ["", undefined];

beforeEach(() => {
  clearContentCache();
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("quests", () => {
  it("records a quest with objectives and possible rewards, then plays it out", async () => {
    const server = seed();
    renderApp(`/campaigns/${CAMPAIGN_ID}?tab=quests`);
    fireEvent.click(await screen.findByRole("button", { name: "New quest" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Raise the Drowned Crown" } });
    await within(dialog).findByRole("option", { name: "Harbourmaster Ilse" });
    fireEvent.change(within(dialog).getByLabelText("Quest giver"), { target: { value: NPC_ID } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add quest" }));

    // Fill it in, on the new quest's page (not the campaign's, which has an Edit button too).
    await screen.findByRole("heading", { name: "Objectives" });
    const edit = screen.getByRole("button", { name: "Edit" });
    await vi.waitFor(() => expect(edit).toBeEnabled()); // once the campaign has loaded
    fireEvent.click(edit);
    fireEvent.click(await screen.findByLabelText("Gull’s Rest"));
    fireEvent.click(screen.getByRole("button", { name: "Add objective" }));
    fireEvent.change(screen.getByLabelText("Objective 1"), { target: { value: "Find the wreck of the Sea Queen" } });
    fireEvent.click(screen.getByRole("button", { name: "Add objective" }));
    fireEvent.change(screen.getByLabelText("Objective 2"), { target: { value: "Learn the Harbourmaster is a smuggler" } });
    fireEvent.click(screen.getAllByLabelText("Secret")[1] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Coins" }));
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500" } });
    // Rewards start secret; this one is promised openly. (Secret boxes: objective 1, objective 2, the coins.)
    fireEvent.click(screen.getAllByLabelText("Secret")[2] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Something else" }));
    fireEvent.change(screen.getByLabelText("Reward", { selector: "input" }), { target: { value: "A ship of their own" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    // The quest page (the heading carries the progress badge: "Objectives 0/2 done").
    expect(await screen.findByRole("heading", { name: /^Objectives/ })).toBeInTheDocument();
    expect(screen.getByText("500 gp")).toBeInTheDocument();
    expect(screen.getByText("A ship of their own")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Harbourmaster Ilse" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gull’s Rest/ })).toBeInTheDocument();

    const [path, file] = questFile(server);
    expect(validateDocument("quest", file?.data)).toMatchObject({ ok: true });
    expect(file?.data).toMatchObject({
      giverId: NPC_ID,
      locationIds: [PORT],
      objectives: [
        { text: "Find the wreck of the Sea Queen", done: false, visibility: "players" },
        { text: "Learn the Harbourmaster is a smuggler", done: false, visibility: "dm" },
      ],
      rewards: [
        { type: "coins", amount: 500, unit: "gp", visibility: "players" },
        { type: "other", text: "A ship of their own", visibility: "dm" }, // new rewards start secret
      ],
    });

    // Play it out: tick an objective, complete the quest.
    fireEvent.click(screen.getByLabelText("Find the wreck of the Sea Queen"));
    expect(await screen.findByText("1/2 done")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "completed" } });
    await vi.waitFor(() => expect(server.files.get(path)?.data.status).toBe("completed"));
    expect((server.files.get(path)?.data.objectives as { done: boolean }[])[0]?.done).toBe(true);
  });

  it("lists quests on their giver's and their places' pages", async () => {
    const server = seed();
    server.put(`${CAMPAIGN_DIR}/quests/01ARYZ6S41041061050R3GG28H.json`, {
      kind: "quest", schemaVersion: 1, id: "01ARYZ6S41041061050R3GG28H", campaignId: CAMPAIGN_ID, name: "Smugglers’ Run",
      status: "rumoured", giverId: NPC_ID, locationIds: [PORT], visibility: "dm", createdAt: TS, updatedAt: TS,
    }); // prettier-ignore
    renderApp(`/bestiary/${NPC_ID}`);
    expect(await screen.findByRole("heading", { name: "Quests they give" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Smugglers’ Run/ }));
    fireEvent.click(await screen.findByRole("link", { name: /Gull’s Rest/ }));
    expect(await screen.findByRole("heading", { name: "Quests here" })).toBeInTheDocument();
  });
});
