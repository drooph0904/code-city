import type { CityGraph, Category } from "../types/cityGraph";

export const CATEGORY_COLOR: Record<Category, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

const ACRONYMS = new Set(["rag", "api", "ui", "db", "llm", "io", "cli", "sdk"]);

export function prettyName(key: string): string {
  // Strip enclosing parens for display (e.g. "(root)" → "Root")
  const stripped = key.replace(/^\((.+)\)$/, "$1");
  const segment = stripped.split("/").filter(Boolean).pop() ?? stripped;
  const words = segment.split(/[_\-\s]+/).filter(Boolean);
  return words
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}

export interface CityLayout {
  buildings: Map<string, { x: number; z: number }>;
  districts: Array<{ id: string; name: string; category: Category; color: string; cx: number; cz: number; radius: number }>;
}

const CELL = 1.8;        // building cell size
const DISTRICT_GAP = 1;  // gap between district plots — tightened ~40% for connected cityscape

// Deterministic hash of a string → float in [0, 1)
function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (Math.imul(h, 0x01000193) | 0) >>> 0;
  }
  return (h >>> 0) / 0x100000000;
}

// Second independent hash (use seed suffix)
function hashStr2(s: string): number {
  return hashStr(s + "\x01");
}

// Nth hash (index-suffixed) for retry candidates
function hashStrN(s: string, n: number): number {
  return hashStr(s + "\x02" + n);
}

// Minimum inter-building distance (footprint = 0.8, so 1.0 gives clear gap)
const MIN_DIST = 1.0;
// Organic scatter: buildings placed in a disc of this radius multiplier × sqrt(count)
// Generous enough that rejection sampling resolves quickly even for large districts.
const SCATTER_FACTOR = 1.05;

/**
 * Deterministically scatter `count` buildings within a disc of radius `plotR`
 * centred at (cx, cz).  Uses rejection sampling (hash-perturbed candidates per
 * building) to enforce MIN_DIST between all placed buildings — no Math.random.
 * Returns an array of {x,z} in world space, ordered matching `members`.
 */
function scatterBuildings(
  ids: string[],
  cx: number,
  cz: number,
  plotR: number,
): Array<{ x: number; z: number }> {
  const placed: Array<{ x: number; z: number }> = [];

  for (let bi = 0; bi < ids.length; bi++) {
    const id = ids[bi];
    let px = cx, pz = cz;
    let found = false;
    // Try up to 64 hash-perturbed candidates for this building
    for (let attempt = 0; attempt < 64; attempt++) {
      // Two independent hashes per attempt
      const h1 = hashStr(id + "\xA0" + attempt);
      const h2 = hashStr2(id + "\xA0" + attempt);
      // Uniform disc sampling: angle + sqrt-radius to avoid centre clustering
      const angle = h1 * 2 * Math.PI;
      const r = Math.sqrt(h2) * plotR;
      const cx2 = cx + Math.cos(angle) * r;
      const cz2 = cz + Math.sin(angle) * r;
      // Check min distance against already-placed buildings
      let tooClose = false;
      for (const p of placed) {
        if (Math.hypot(p.x - cx2, p.z - cz2) < MIN_DIST) { tooClose = true; break; }
      }
      if (!tooClose) { px = cx2; pz = cz2; found = true; break; }
    }
    // Fallback (extremely dense district): place on expanding spiral shell
    if (!found) {
      const angle = hashStrN(id, 0) * 2 * Math.PI;
      const r = plotR * (1 + bi * 0.05);
      px = cx + Math.cos(angle) * r;
      pz = cz + Math.sin(angle) * r;
    }
    placed.push({ x: px, z: pz });
  }
  return placed;
}

export function layoutCity(graph: CityGraph): CityLayout {
  const files = (graph.nodes ?? []).filter((n) => n.kind === "file");
  // group by district id (fall back to package)
  const groups = new Map<string, typeof files>();
  for (const n of files) {
    const key = n.district || n.package || "(root)";
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(n);
  }
  const ids = [...groups.keys()].sort();
  const dcols = Math.max(1, Math.ceil(Math.sqrt(ids.length)));
  const buildings = new Map<string, { x: number; z: number }>();
  const districts: CityLayout["districts"] = [];

  // Compute scatter plot radius for each district (based on count)
  // Using SCATTER_FACTOR * sqrt(count) * CELL/2 gives a disc that comfortably
  // fits `count` buildings at MIN_DIST spacing.
  function plotRadius(count: number): number {
    return Math.max(CELL, SCATTER_FACTOR * Math.sqrt(count) * CELL);
  }

  const maxPlot = ids.length ? Math.max(
    ...ids.map((did) => plotRadius(groups.get(did)!.length) * 2),
  ) : 0;

  ids.forEach((did, di) => {
    const members = groups.get(did)!;
    const pR = plotRadius(members.length);
    // district plot center on a grid of districts
    const dcol = di % dcols, drow = Math.floor(di / dcols);
    const cx = (dcol - (dcols - 1) / 2) * (maxPlot + DISTRICT_GAP);
    const cz = (drow - (Math.ceil(ids.length / dcols) - 1) / 2) * (maxPlot + DISTRICT_GAP);

    const memberIds = members.map((n) => n.id);
    const positions = scatterBuildings(memberIds, cx, cz, pR);
    members.forEach((n, bi) => {
      buildings.set(n.id, positions[bi]);
    });

    // Use the backend-provided district name, category, and color (no recomputation)
    const backendDistrict = graph.districts?.find((d) => d.id === did);
    const cat = (backendDistrict?.category ?? "core") as typeof members[0]["category"];
    const color = backendDistrict?.color ?? CATEGORY_COLOR[cat] ?? "#8B93AD";
    const name = backendDistrict?.name ?? prettyName(did);
    districts.push({
      id: did, name, category: cat, color,
      cx, cz, radius: pR + 1,
    });
  });
  return { buildings, districts };
}
