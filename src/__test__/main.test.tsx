import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { portalAlias } from "virtual:portal-alias";

const mocks = vi.hoisted(() => ({
  createRoot: vi.fn(() => ({ render: vi.fn() })),
  appImports: 0,
  storeImports: 0,
}));

vi.mock("react-dom/client", () => ({
  createRoot: mocks.createRoot,
}));
// Getters run on each import, including when Vitest has cached the module.
vi.mock("../app/App", () => ({
  get default() {
    mocks.appImports += 1;
    return () => null;
  },
}));
vi.mock("@/app/store/store", () => ({
  get default() {
    mocks.storeImports += 1;
    return {};
  },
}));
vi.mock("../index.css", () => ({}));
vi.mock("../styles/fontsRC8", () => ({}));

const setLocation = (
  hostname: string,
  pathname: string,
  search: string,
  hash: string
) => {
  const replace = vi.fn();
  vi.stubGlobal("location", { hostname, pathname, search, hash, replace });
  return replace;
};

const loadMain = () => import("../main");

describe("browser alias redirect", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.createRoot.mockClear();
    mocks.appImports = 0;
    mocks.storeImports = 0;
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test.each(Object.entries(portalAlias))(
    "sends %s to %s and does not render",
    async (hostname, origin) => {
      const replace = setLocation(
        hostname,
        "/details/abc-123",
        "?q=a&b",
        "#layer"
      );

      await loadMain();

      expect(replace).toHaveBeenCalledWith(
        `${origin}/details/abc-123?q=a&b#layer`
      );
      expect(mocks.appImports).toBe(0);
      expect(mocks.storeImports).toBe(0);
      expect(mocks.createRoot).not.toHaveBeenCalled();
    }
  );

  test.each([
    "localhost",
    "portal.aodn.org.au",
    "portal.edge.aodn.org.au",
    "portal.staging.aodn.org.au",
  ])("renders %s", async (hostname) => {
    document.body.innerHTML = '<div id="root"></div>';
    const replace = setLocation(hostname, "/search", "?q=imos", "");

    await loadMain();

    expect(replace).not.toHaveBeenCalled();
    expect(mocks.appImports).toBe(1);
    expect(mocks.storeImports).toBe(1);
    expect(mocks.createRoot).toHaveBeenCalledWith(
      document.getElementById("root")
    );
  });
});
