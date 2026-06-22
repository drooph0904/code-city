import type { CityGraph } from "../types/cityGraph";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000";

export function parseCityGraph(json: unknown): CityGraph {
  if (
    typeof json !== "object" || json === null ||
    typeof (json as Record<string, unknown>).repo !== "string" ||
    !Array.isArray((json as Record<string, unknown>).nodes)
  ) {
    throw new Error("Not a City Graph: missing repo/nodes");
  }
  return json as CityGraph;
}

export async function analyzeRepo(repo: string): Promise<CityGraph> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo }),
  });
  if (!res.ok) throw new Error(`analyze failed: HTTP ${res.status}`);
  return parseCityGraph(await res.json());
}
