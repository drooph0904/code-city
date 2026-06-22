import { describe, it, expect } from "vitest";
import { layoutCity } from "../layout";
import type { CityGraph } from "../../types/cityGraph";

function g(nodes: Array<[string, string]>): CityGraph {
  return {
    repo: "t", generatedAt: "x", languages: ["python"],
    nodes: nodes.map(([id, district]) => ({
      id, kind: "file", name: id, file: id, package: district, district,
      loc: 50, complexity: 1, fanIn: 0, fanOut: 0, exports: 0,
      category: "core", health: 100, trafficWeight: 0, churn: 0, dead: false, code: "", depth: "deep",
    })),
    edges: [], districts: [], entryPoints: [], flows: [],
    stats: { files: nodes.length, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
  } as CityGraph;
}

describe("layoutCity", () => {
  it("places every file building and groups by district", () => {
    const L = layoutCity(g([["a", "d1"], ["b", "d1"], ["c", "d2"]]));
    expect(L.buildings.size).toBe(3);
    expect(L.districts.map((d) => d.id).sort()).toEqual(["d1", "d2"]);
  });

  it("is deterministic", () => {
    const input = g([["a", "d1"], ["b", "d2"]]);
    expect(JSON.stringify([...layoutCity(input).buildings])).toBe(
      JSON.stringify([...layoutCity(input).buildings]),
    );
  });

  it("does not overlap buildings within a district", () => {
    const L = layoutCity(g([["a", "d1"], ["b", "d1"], ["c", "d1"], ["d", "d1"]]));
    const pts = ["a", "b", "c", "d"].map((id) => L.buildings.get(id)!);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++)
        expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z)).toBeGreaterThan(0.5);
  });

  it("large districts do not overlap their neighbors", () => {
    const nodes: Array<[string, string]> = [];
    for (let i = 0; i < 70; i++) nodes.push([`big${i}`, "big"]);
    nodes.push(["s1", "small"], ["s2", "small"]);
    const L = layoutCity(g(nodes));
    const big = L.districts.find((d) => d.id === "big")!;
    const small = L.districts.find((d) => d.id === "small")!;
    const dist = Math.hypot(big.cx - small.cx, big.cz - small.cz);
    expect(dist).toBeGreaterThan(big.radius + small.radius); // bounding circles don't intersect
  });

  it("is deterministic across independently-built inputs", () => {
    const a = layoutCity(g([["a", "d1"], ["b", "d2"]]));
    const b = layoutCity(g([["a", "d1"], ["b", "d2"]]));
    expect(JSON.stringify([...a.buildings])).toBe(JSON.stringify([...b.buildings]));
  });
});
