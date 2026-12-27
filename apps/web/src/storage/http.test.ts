import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpStorageAdapter } from "./http";
import { type ChangeEvent, StorageError } from "./types";

type FetchArgs = [string, RequestInit];

function mockFetch(response: Response) {
  const fn = vi.fn(async (..._args: FetchArgs) => response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("HttpStorageAdapter", () => {
  const adapter = new HttpStorageAdapter();
  const npc = { kind: "npc", schemaVersion: 1, name: "Mira" };

  it("writes documents with the expected revision and encodes path segments", async () => {
    const fetch = mockFetch(Response.json({ path: "x", rev: "abc" }));
    const rev = await adapter.writeDocument("worlds/My World/npc #1.json", npc, null);

    expect(rev).toBe("abc");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/docs/worlds/My%20World/npc%20%231.json");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ data: npc, expectedRev: null });
  });

  it("turns a stale write into a revision_conflict StorageError with the current revision", async () => {
    mockFetch(
      Response.json(
        { error: "revision_conflict", message: "changed on disk", currentRev: "def" },
        { status: 412 },
      ),
    );
    const err = await adapter.writeDocument("a.json", npc, "abc").catch((e: unknown) => e);

    expect(err).toBeInstanceOf(StorageError);
    expect(err).toMatchObject({ code: "revision_conflict", status: 412, currentRev: "def" });
  });

  it("passes validation issues through", async () => {
    mockFetch(
      Response.json(
        { error: "invalid_document", message: "Invalid world", issues: [{ path: "/id", message: "bad" }] },
        { status: 422 },
      ),
    );
    await expect(adapter.writeDocument("w.json", npc, null)).rejects.toMatchObject({
      code: "invalid_document",
      issues: [{ path: "/id", message: "bad" }],
    });
  });

  it("reports an unreachable server as network_error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(adapter.listDocuments()).rejects.toMatchObject({ code: "network_error" });
  });

  it("handles 204 responses", async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(adapter.closeLibrary()).resolves.toBeUndefined();
  });

  it("builds event queries with repeated type filters", async () => {
    const fetch = mockFetch(Response.json([]));
    await adapter.readEvents("worlds/w/campaigns/c", { after: "01X", types: ["a", "b"], limit: 5 });
    expect(fetch.mock.calls[0]![0]).toBe(
      "/api/events?stream=worlds%2Fw%2Fcampaigns%2Fc&after=01X&limit=5&type=a&type=b",
    );
  });

  it("delivers change events and closes the stream on unsubscribe", () => {
    const source = { onmessage: null as ((m: MessageEvent) => void) | null, close: vi.fn() };
    const sse = new HttpStorageAdapter("/api", () => source as unknown as EventSource);
    const received: ChangeEvent[] = [];

    const unsubscribe = sse.subscribe((e) => received.push(e));
    source.onmessage?.(
      new MessageEvent("message", { data: '{"type":"deleted","path":"a.json"}' }),
    );
    unsubscribe();

    expect(received).toEqual([{ type: "deleted", path: "a.json" }]);
    expect(source.close).toHaveBeenCalled();
  });

  it("shares one stream between subscribers and closes it after the last one leaves", () => {
    const source = { onmessage: null as ((m: MessageEvent) => void) | null, close: vi.fn() };
    const create = vi.fn(() => source as unknown as EventSource);
    const sse = new HttpStorageAdapter("/api", create);
    const a: ChangeEvent[] = [];
    const b: ChangeEvent[] = [];

    const offA = sse.subscribe((e) => a.push(e));
    const offB = sse.subscribe((e) => b.push(e));
    source.onmessage?.(new MessageEvent("message", { data: '{"type":"library-closed"}' }));
    offA();
    expect(source.close).not.toHaveBeenCalled();
    offB();

    expect(create).toHaveBeenCalledTimes(1);
    expect(a).toEqual([{ type: "library-closed" }]);
    expect(b).toEqual([{ type: "library-closed" }]);
    expect(source.close).toHaveBeenCalledTimes(1);
  });
});
