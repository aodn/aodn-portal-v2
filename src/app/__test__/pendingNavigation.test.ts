import { afterEach, expect, test } from "vitest";
import {
  canRewriteSearchUrl,
  registerPendingPath,
} from "@/app/pendingNavigation";

let unregister = () => {};

afterEach(() => {
  unregister();
});

test("a rewrite is allowed while the address is still the search page", () => {
  unregister = registerPendingPath(() => undefined);

  expect(canRewriteSearchUrl("/search", "/search")).toBe(true);
});

test("a rewrite is skipped when a navigation away has started", () => {
  unregister = registerPendingPath(() => "/");

  expect(canRewriteSearchUrl("/search", "/search")).toBe(false);
});

test("a rewrite is skipped once the address has left the search page", () => {
  unregister = registerPendingPath(() => undefined);

  expect(canRewriteSearchUrl("/search", "/")).toBe(false);
});
