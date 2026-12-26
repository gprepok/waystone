import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("App", () => {
  it("shows the server as online when the health check succeeds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ status: "ok", app: "waystone", version: "1.2.3" })),
    );
    render(<App />);
    expect(await screen.findByText("Local server online · v1.2.3")).toBeInTheDocument();
  });

  it("shows the server as unreachable when the health check fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<App />);
    expect(await screen.findByText("Local server unreachable")).toBeInTheDocument();
  });
});
