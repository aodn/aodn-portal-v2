// @vitest-environment node
/**
 * yarn seo:artifacts runs under plain Node (vite-node), not jsdom. Vitest's
 * default env gives DOMPurify a window, so store-side DOM hooks can pass unit
 * tests and still crash the SEO script. This smoke keeps that gap closed.
 */
import { expect, test } from "vitest";

test("fetchCollections loads under Node like yarn seo:artifacts", async () => {
  await expect(import("../fetchCollections")).resolves.toMatchObject({
    fetchCollections: expect.any(Function),
  });
});
