import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router as appRouter } from "../router";
import { TEST_LIBRARY, fakeServer } from "../test/fakeServer";
import { formatSize } from "./Backups";
import { page } from "./reload";

function renderApp(path: string) {
  cleanup();
  const router = createRouter({ routeTree: appRouter.routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}

let reload: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  reload = vi.fn<() => void>();
  vi.spyOn(page, "reload").mockImplementation(reload);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("backups", () => {
  it("backs up an older-format library, then upgrades it", async () => {
    const server = fakeServer({ ...TEST_LIBRARY, formatVersion: 1, supportedFormatVersion: 2, readOnly: "upgrade_required" });
    renderApp("/");
    expect(await screen.findByText("This library uses an older format")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back up and upgrade" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(server.snapshots).toMatchObject([{ reason: "before-upgrade", formatVersion: 1 }]);
  });

  it("lists the library's backups in Settings, backs up by hand, restores and deletes", async () => {
    const server = fakeServer();
    renderApp("/settings");
    expect(await screen.findByText("No backups of this library yet.")).toBeInTheDocument();
    expect(screen.getByText(/^Kept in C:\/Users\/dm\/AppData\/Local\/Waystone\/snapshots$/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back up now" }));
    const list = await screen.findByRole("list", { name: "Backups of this library" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Backed up by hand")).toBeInTheDocument();

    // Restoring asks first, says the library as it is now is backed up too, then starts afresh.
    fireEvent.click(within(list).getByRole("button", { name: /^Restore the backup from/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Waystone backs up the library as it is now first");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(server.snapshots.map((s) => s.reason)).toEqual(["before-restore", "manual"]);

    renderApp("/settings");
    const again = await screen.findByRole("list", { name: "Backups of this library" });
    expect(within(again).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(within(again).getAllByRole("button", { name: /^Delete the backup from/ })[1]!);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await vi.waitFor(() => expect(server.snapshots.map((s) => s.reason)).toEqual(["before-restore"]));
    await vi.waitFor(() => expect(within(again).getAllByRole("listitem")).toHaveLength(1));
  });

  it("offers no restore for a player view, which is published again instead", async () => {
    const server = fakeServer({ ...TEST_LIBRARY, readOnly: "player_view" });
    server.snapshots.push({ id: "20261228T120000000Z-manual.zip", reason: "manual", takenAt: "2026-12-28T12:00:00Z", formatVersion: 1, appVersion: "0.0.1", files: 3, size: 4096 });
    renderApp("/settings");
    const list = await screen.findByRole("list", { name: "Backups of this library" });
    expect(within(list).queryByRole("button", { name: /^Restore/ })).toBeNull();
  });

  it("gives sizes in KB and MB", () => {
    expect(formatSize(500, "en")).toBe("1 KB");
    expect(formatSize(840 * 1024, "en")).toBe("840 KB");
    expect(formatSize(12.44 * 1024 * 1024, "en")).toBe("12.4 MB");
  });
});
