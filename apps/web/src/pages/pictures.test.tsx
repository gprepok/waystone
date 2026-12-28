import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { validateDocument } from "@waystone/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContentCache } from "../content/api";
import { router as appRouter } from "../router";
import { fakeServer } from "../test/fakeServer";

const WORLD_ID = "01ARYZ6S41041061050R3GG28A";
const NPC_ID = "01ARYZ6S41041061050R3GG28G";
const INN = "01ARYZ6S41041061050R3GG28H";
const WORLD_DIR = `worlds/sunken-${WORLD_ID}`;
const NPC_PATH = `${WORLD_DIR}/entities/npcs/${NPC_ID}.json`;
const INN_PATH = `${WORLD_DIR}/entities/locations/${INN}.json`;
const TS = "2026-12-28T10:00:00.000Z";

function seed() {
  const server = fakeServer();
  server.put(`${WORLD_DIR}/world.json`, {
    kind: "world", schemaVersion: 1, id: WORLD_ID, name: "Sunken Realms", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(NPC_PATH, {
    kind: "npc", schemaVersion: 1, id: NPC_ID, worldId: WORLD_ID, name: "Captain Vex", category: "npc", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  server.put(INN_PATH, {
    kind: "location", schemaVersion: 1, id: INN, worldId: WORLD_ID, name: "The Drowned Anchor", type: "building", visibility: "dm", createdAt: TS, updatedAt: TS,
  }); // prettier-ignore
  return server;
}

function renderApp(path: string) {
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

const upload = (name: string) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(64)], name, { type: "image/png" })] } });
};

async function edit() {
  const button = await screen.findByRole("button", { name: "Edit" });
  await vi.waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await screen.findByRole("button", { name: "Save" });
}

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

describe("pictures", () => {
  it("gives an NPC a portrait, and trashes the old one when it's replaced", async () => {
    const server = seed();
    renderApp(`/bestiary/${NPC_ID}`);
    await edit();
    upload("vex.png");
    const preview = await screen.findByRole("img", { name: "Captain Vex" });
    expect(preview.getAttribute("src")).toMatch(new RegExp(`^/api/assets/${WORLD_DIR}/assets/[0-9A-Z]{26}\\.png\\?w=1024$`));
    fireEvent.change(screen.getByLabelText("What it shows"), { target: { value: "Vex in her salt-stained coat" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await vi.waitFor(() => expect(server.files.get(NPC_PATH)?.data.picture).toMatchObject({ width: 1200, height: 800, alt: "Vex in her salt-stained coat" }));
    expect(validateDocument("npc", server.files.get(NPC_PATH)?.data)).toMatchObject({ ok: true });
    const first = (server.files.get(NPC_PATH)?.data.picture as { asset: string }).asset;
    // On the page, with smaller copies for the browser to choose from.
    const portrait = await screen.findByRole("img", { name: "Vex in her salt-stained coat" });
    expect(portrait.getAttribute("srcset")).toContain("?w=256 256w");

    // Replaced: once saved, the old picture goes to the trash.
    await edit();
    upload("vex-2.png");
    await vi.waitFor(() => expect(server.assets.size).toBe(2));
    // The form shows the new picture once the upload is back.
    await vi.waitFor(() => expect(screen.getByRole("img", { name: "Vex in her salt-stained coat" }).getAttribute("src")).not.toContain(first));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect((server.files.get(NPC_PATH)?.data.picture as { asset: string }).asset).not.toBe(first));
    await vi.waitFor(() => expect(server.assets.has(first)).toBe(false));
    expect(server.assets.size).toBe(1);
  });

  it("trashes a picture uploaded during an edit that's cancelled", async () => {
    const server = seed();
    renderApp(`/locations/${INN}`);
    await edit();
    upload("inn.png");
    await screen.findByRole("img", { name: "The Drowned Anchor" });
    expect(server.assets.size).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await vi.waitFor(() => expect(server.assets.size).toBe(0));
    expect(server.files.get(INN_PATH)?.data.picture).toBeUndefined();
  });

  it("says why a file can't be used", async () => {
    seed();
    renderApp(`/locations/${INN}`);
    await edit();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["GIF89a"], "map.gif", { type: "image/gif" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Pictures must be PNG, JPEG or WebP");
    expect(within(document.body).queryByRole("img", { name: "The Drowned Anchor" })).not.toBeInTheDocument();
  });
});
