import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../api/client", () => ({
  analyzeRepo: vi.fn(async () => ({
    repo: "demo/sample", generatedAt: "x", languages: ["python"],
    nodes: [], edges: [], districts: [], entryPoints: [], flows: [],
    stats: { files: 0, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
  })),
}));

import { useCity } from "../store/useCity";

beforeEach(() => useCity.setState({ graph: null, loading: false, error: null, selectedId: null }));

describe("useCity", () => {
  it("load() populates the graph", async () => {
    await useCity.getState().load("demo/sample");
    const s = useCity.getState();
    expect(s.graph?.repo).toBe("demo/sample");
    expect(s.loading).toBe(false);
  });

  it("select() sets selectedId", () => {
    useCity.getState().select("api/server.py");
    expect(useCity.getState().selectedId).toBe("api/server.py");
  });
});
