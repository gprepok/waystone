import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../router";
import { fakeServer } from "../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const OTHER_NPC = "01ARYZ6S41041061050R3GG28H";
const WORLD_PATH = `worlds/sunken-${WORLD_ID}/world.json`;
const NPC_PATH = `worlds/sunken-${WORLD_ID}/entities/npcs/${NPC_ID}.json`;
const TS = "2026-12-27T10:00:00.000Z";

const npc = (id: string, name: string) => ({
  kind: "npc", schemaVersion: 1, id, worldId: WORLD_ID, name, category: "npc", visibility: "dm", createdAt: TS, updatedAt: TS,
}); // prettier-ignore

function seed(description?: string) {
  const server = fakeServer();
  server.put(WORLD_PATH, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
    ...(description ? { description } : {}),
  }); // prettier-ignore
  server.put(NPC_PATH, npc(NPC_ID, "Captain Vex"));
  server.put(`worlds/sunken-${WORLD_ID}/entities/npcs/${OTHER_NPC}.json`, npc(OTHER_NPC, "Vexilla the Seer"));
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Type into a text area with the caret at the end, as a user would. */
function type(el: HTMLTextAreaElement, value: string) {
  fireEvent.change(el, { target: { value } });
  el.setSelectionRange(value.length, value.length);
  fireEvent.change(el, { target: { value } });
}

describe("mentions", () => {
  it("suggests library entries after @ and inserts a mention", async () => {
    const server = seed();
    renderApp(`/worlds/${WORLD_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const description = screen.getByLabelText("Description") as HTMLTextAreaElement;
    // Wait until the library has loaded, then type.
    await vi.waitFor(() => {
      type(description, "The docks belong to @vex");
      expect(screen.getByRole("listbox", { name: "Mention suggestions" })).toBeInTheDocument();
    });
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    // Names that start with the text come first.
    expect(options.map((o) => o.textContent)).toEqual(["Vexilla the SeerNPC", "Captain VexNPC"]);

    // Up from the first suggestion wraps to the last; Enter picks it.
    fireEvent.keyDown(description, { key: "ArrowUp" });
    fireEvent.keyDown(description, { key: "Enter" });
    expect(description.value).toBe(`The docks belong to @[Captain Vex](npc:${NPC_ID}) `);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("link", { name: "Captain Vex" })).toHaveAttribute("href", `/bestiary/${NPC_ID}`);
    expect(server.files.get(WORLD_PATH)?.data.description).toBe(`The docks belong to @[Captain Vex](npc:${NPC_ID}) `);
  });

  it("lists what mentions a page, and follows renames", async () => {
    const server = seed(`Ask @[Captain Vex](npc:${NPC_ID}) about the crown.`);
    renderApp(`/bestiary/${NPC_ID}`);
    const mentionedIn = await screen.findByRole("heading", { name: "Mentioned in" });
    expect(within(mentionedIn.parentElement as HTMLElement).getByRole("link", { name: /Sunken Realms/ })).toBeInTheDocument();

    // Renamed elsewhere: the mention shows the new name.
    act(() => server.externalWrite(NPC_PATH, npc(NPC_ID, "Admiral Vex")));
    fireEvent.click(within(mentionedIn.parentElement as HTMLElement).getByRole("link", { name: /Sunken Realms/ }));
    expect(await screen.findByRole("link", { name: "Admiral Vex" })).toBeInTheDocument();
  });

  it("shows a mention of something deleted as its old name, without a link", async () => {
    seed(`Ask @[The Spy](npc:01ARYZ6S41041061050R3GG28Z) quietly.`);
    renderApp(`/worlds/${WORLD_ID}`);
    const spy = await screen.findByText("The Spy");
    expect(spy.tagName).toBe("SPAN");
    await vi.waitFor(() => expect(spy).toHaveAttribute("title", "This was deleted, or isn’t in the library."));
  });

  it("Escape closes the suggestions", async () => {
    seed();
    renderApp(`/worlds/${WORLD_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const notes = screen.getByLabelText("DM notes") as HTMLTextAreaElement;
    await vi.waitFor(() => {
      type(notes, "@cap");
      expect(screen.getByRole("listbox")).toBeInTheDocument();
    });
    fireEvent.keyDown(notes, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(notes.value).toBe("@cap");
  });
});
