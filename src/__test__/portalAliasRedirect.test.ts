import { describe, expect, test } from "vitest";
import fs from "fs";
import path from "path";
import vm from "vm";
import { portalAlias } from "virtual:portal-alias";
import { portalAliasRedirectScript } from "@/portalAliasRedirect";

const script = portalAliasRedirectScript(JSON.stringify(portalAlias));
const source = script.replace(/^<script>/i, "").replace(/<\/script>$/i, "");

const run = (
  hostname: string,
  pathname: string,
  search: string,
  hash: string
) => {
  const replace = (...args: unknown[]) => {
    calls.push(args);
  };
  const calls: unknown[][] = [];
  vm.runInContext(
    source,
    vm.createContext({
      location: { hostname, pathname, search, hash, replace },
    })
  );
  return calls;
};

describe("portal alias redirect script", () => {
  test("is a classic script ahead of the module entry", () => {
    const html = fs.readFileSync(
      path.resolve(__dirname, "../../index.html"),
      "utf8"
    );
    const injected = html.replace("<!-- portal-alias-redirect -->", script);

    expect(script.startsWith("<script>")).toBe(true);
    expect(script.includes('type="module"')).toBe(false);
    expect(injected.indexOf("location.replace")).toBeLessThan(
      injected.indexOf('src="/legacy_portal.js"')
    );
    expect(injected.indexOf("location.replace")).toBeLessThan(
      injected.indexOf('src="/src/main.tsx"')
    );
  });

  test.each(Object.entries(portalAlias))(
    "sends %s to %s with the path, query, and hash",
    (hostname, origin) => {
      expect(run(hostname, "/details/abc-123", "?q=a&b", "#layer")).toEqual([
        [`${origin}/details/abc-123?q=a&b#layer`],
      ]);
    }
  );

  test.each([
    "localhost",
    "portal.aodn.org.au",
    "portal.edge.aodn.org.au",
    "portal.staging.aodn.org.au",
  ])("leaves %s in place", (hostname) => {
    expect(run(hostname, "/search", "?q=imos", "")).toEqual([]);
  });
});
