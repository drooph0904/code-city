import { describe, it, expect } from "vitest";
import { parseCityGraph } from "../api/client";

describe("parseCityGraph", () => {
  it("accepts a well-formed graph", () => {
    const g = parseCityGraph({
      repo: "demo/sample", generatedAt: "x", languages: ["python"],
      nodes: [], edges: [], districts: [], entryPoints: [], flows: [],
      stats: { files: 0, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
    });
    expect(g.repo).toBe("demo/sample");
  });

  it("rejects a non-graph", () => {
    expect(() => parseCityGraph({ foo: 1 })).toThrow();
  });
});
