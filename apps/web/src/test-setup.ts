import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { clearCollections } from "./data/collection";
import "./i18n";

// Pages load lazily (their own chunks); under a full parallel run that can take over a second.
configure({ asyncUtilTimeout: 3000 });
// The same for vi.waitFor, which the tests use to wait for saves.
const waitFor = vi.waitFor;
vi.waitFor = ((callback, options) => waitFor(callback, typeof options === "number" ? options : { timeout: 3000, ...options })) as typeof vi.waitFor;

// jsdom lacks a few layout APIs that UI libraries call (cmdk, Radix).
Element.prototype.scrollIntoView ??= () => {};
window.scrollTo = () => {}; // the router restores scroll on navigation
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Unmount between tests (automatic only when vitest globals are enabled).
afterEach(() => {
  cleanup();
  clearCollections(); // the next test has its own server
});
