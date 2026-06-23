import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../api/client", () => ({
  analyzeRepo: vi.fn(async () => ({
    repo: "demo/sample", generatedAt: "x", languages: ["python"],
    nodes: [], edges: [], districts: [], entryPoints: [], flows: [],
    stats: { files: 0, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
  })),
}));

import { useCity } from "../store/useCity";

beforeEach(() =>
  useCity.setState({
    graph: null, loading: false, error: null, selectedId: null, hoveredId: null,
    layers: { districts: true, routes: true, roads: true, traffic: true },
    colorMode: "district",
    missionFlowId: null,
    missionStep: 0,
  }),
);

describe("useCity", () => {
  it("load() populates the graph", async () => {
    await useCity.getState().load("demo/sample");
    const s = useCity.getState();
    expect(s.graph?.repo).toBe("demo/sample");
    expect(s.loading).toBe(false);
  });

  it("load() stores error on failure", async () => {
    const { analyzeRepo } = await import("../api/client");
    vi.mocked(analyzeRepo).mockRejectedValueOnce(new Error("network down"));
    await useCity.getState().load("bad/repo");
    const s = useCity.getState();
    expect(s.error).toBe("network down");
    expect(s.loading).toBe(false);
    expect(s.graph).toBeNull();
  });

  it("select() sets selectedId", () => {
    useCity.getState().select("api/server.py");
    expect(useCity.getState().selectedId).toBe("api/server.py");
  });

  it("hover() sets hoveredId and clears it", () => {
    useCity.getState().hover("api/server.py");
    expect(useCity.getState().hoveredId).toBe("api/server.py");
    useCity.getState().hover(null);
    expect(useCity.getState().hoveredId).toBeNull();
  });

  it("toggleLayer() flips a layer boolean", () => {
    expect(useCity.getState().layers.roads).toBe(true);
    useCity.getState().toggleLayer("roads");
    expect(useCity.getState().layers.roads).toBe(false);
    useCity.getState().toggleLayer("roads");
    expect(useCity.getState().layers.roads).toBe(true);
  });

  it("setColorMode() switches mode and toggles back to district on repeat", () => {
    expect(useCity.getState().colorMode).toBe("district");
    useCity.getState().setColorMode("churn");
    expect(useCity.getState().colorMode).toBe("churn");
    useCity.getState().setColorMode("churn");
    expect(useCity.getState().colorMode).toBe("district");
    useCity.getState().setColorMode("techdebt");
    useCity.getState().setColorMode("deadcode");
    expect(useCity.getState().colorMode).toBe("deadcode");
  });

  it("missionFlowId defaults to null", () => {
    expect(useCity.getState().missionFlowId).toBeNull();
  });

  it("setMissionFlow() sets and clears missionFlowId, resets missionStep", () => {
    useCity.getState().setMissionStep(3);
    useCity.getState().setMissionFlow("flow-abc");
    expect(useCity.getState().missionFlowId).toBe("flow-abc");
    expect(useCity.getState().missionStep).toBe(0);
    useCity.getState().setMissionFlow(null);
    expect(useCity.getState().missionFlowId).toBeNull();
  });

  it("setMissionStep() updates the active step index", () => {
    expect(useCity.getState().missionStep).toBe(0);
    useCity.getState().setMissionStep(2);
    expect(useCity.getState().missionStep).toBe(2);
  });
});
