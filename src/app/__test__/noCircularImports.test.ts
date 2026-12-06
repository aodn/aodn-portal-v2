// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const normalizeCycle = (cycle: string[]): string[] => {
  let minIndex = 0;
  for (let i = 1; i < cycle.length; i++) {
    if (cycle[i] < cycle[minIndex]) minIndex = i;
  }
  return [...cycle.slice(minIndex), ...cycle.slice(0, minIndex)];
};

const findCycles = (
  graph: ReadonlyMap<string, readonly string[]>
): string[] => {
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const seen = new Set<string>();
  const cycles: string[] = [];

  const dfs = (node: string) => {
    visited.add(node);
    onStack.add(node);
    stack.push(node);

    for (const next of graph.get(node) ?? []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (onStack.has(next)) {
        const startIndex = stack.indexOf(next);
        const normalized = normalizeCycle(stack.slice(startIndex));
        const formatted = [...normalized, normalized[0]].join(" -> ");
        if (!seen.has(formatted)) {
          seen.add(formatted);
          cycles.push(formatted);
        }
      }
    }

    stack.pop();
    onStack.delete(node);
  };

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node);
  }

  return cycles.sort();
};

const buildSourceImportGraph = (
  repoRoot: string
): Map<string, readonly string[]> => {
  const tsconfigPath = path.join(repoRoot, "tsconfig.json");
  const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(
      ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n")
    );
  }

  const parsed = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    repoRoot
  );
  const host = ts.createCompilerHost(parsed.options);
  const srcRoot = path.join(repoRoot, "src");
  const graph = new Map<string, readonly string[]>();

  const toRepoRel = (filePath: string) =>
    path.relative(repoRoot, filePath).split(path.sep).join("/");

  for (const file of parsed.fileNames) {
    if (file.endsWith(".d.ts")) continue;

    const source = fs.readFileSync(file, "utf8");
    const info = ts.preProcessFile(source, true, true);
    const deps = new Set<string>();

    for (const imp of info.importedFiles) {
      const resolved = ts.resolveModuleName(
        imp.fileName,
        file,
        parsed.options,
        host
      ).resolvedModule;

      if (!resolved) continue;
      const target = resolved.resolvedFileName;
      if (
        target.startsWith(`${srcRoot}${path.sep}`) &&
        !target.includes(`${path.sep}node_modules${path.sep}`) &&
        !target.endsWith(".d.ts")
      ) {
        deps.add(toRepoRel(target));
      }
    }

    graph.set(toRepoRel(file), [...deps]);
  }

  return graph;
};

describe("circular import guard", () => {
  it("detects direct and transitive cycles", () => {
    expect(
      findCycles(
        new Map([
          ["a.ts", ["b.ts"]],
          ["b.ts", ["c.ts"]],
          ["c.ts", []],
        ])
      )
    ).toEqual([]);

    expect(
      findCycles(
        new Map([
          ["b.ts", ["a.ts"]],
          ["a.ts", ["b.ts"]],
        ])
      )
    ).toEqual(["a.ts -> b.ts -> a.ts"]);

    expect(
      findCycles(
        new Map([
          ["a.ts", ["b.ts"]],
          ["b.ts", ["c.ts"]],
          ["c.ts", ["a.ts"]],
        ])
      )
    ).toEqual(["a.ts -> b.ts -> c.ts -> a.ts"]);
  });

  it("forbids circular imports anywhere in src/", () => {
    const repoRoot = path.resolve(__dirname, "../../..");
    const graph = buildSourceImportGraph(repoRoot);
    const cycles = findCycles(graph);

    expect(
      cycles,
      "Circular imports detected in src/. Extract shared types or constants into a leaf module (e.g. searchTypes.ts, datasetEnums.ts, result/types.ts, common/constants.ts) so imports flow one way."
    ).toEqual([]);
  });
});
