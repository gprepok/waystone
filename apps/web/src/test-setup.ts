import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import "./i18n";

// jsdom lacks a few layout APIs that UI libraries call (cmdk, Radix).
Element.prototype.scrollIntoView ??= () => {};
window.scrollTo = () => {}; // the router restores scroll on navigation
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Unmount between tests (automatic only when vitest globals are enabled).
afterEach(cleanup);
