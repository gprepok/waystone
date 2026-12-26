import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// Unmount between tests (automatic only when vitest globals are enabled).
afterEach(cleanup);
