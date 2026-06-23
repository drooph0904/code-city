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

// Max jitter per axis as a fraction of CELL — stays within cell.
// Reduced from 0.28 to 0.14 so clusters sit neater and tighter.
const JITTER = 0.14;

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

  const maxPlot = ids.length ? Math.max(
    ...ids.map((did) => {
      const m = groups.get(did)!;
      const c = Math.max(1, Math.ceil(Math.sqrt(m.length)));
      const r = Math.ceil(m.length / c);
      return Math.max(c, r) * CELL;
    }),
  ) : 0;

  ids.forEach((did, di) => {
    const members = groups.get(did)!;
    const bcols = Math.max(1, Math.ceil(Math.sqrt(members.length)));
    const brows = Math.ceil(members.length / bcols);
    const plotW = bcols * CELL, plotD = brows * CELL;
    // district plot center on a grid of districts
    const dcol = di % dcols, drow = Math.floor(di / dcols);
    const cx = (dcol - (dcols - 1) / 2) * (maxPlot + DISTRICT_GAP);
    const cz = (drow - (Math.ceil(ids.length / dcols) - 1) / 2) * (maxPlot + DISTRICT_GAP);

    members.forEach((n, bi) => {
      const bc = bi % bcols, br = Math.floor(bi / bcols);
      // Grid cell center (same as before)
      const cellCx = cx + (bc - (bcols - 1) / 2) * CELL;
      const cellCz = cz + (br - (brows - 1) / 2) * CELL;
      // Deterministic per-building jitter within the cell
      // Jitter range: ±(JITTER * CELL) — guaranteed to stay within the cell
      const jx = (hashStr(n.id) * 2 - 1) * JITTER * CELL;
      const jz = (hashStr2(n.id) * 2 - 1) * JITTER * CELL;
      buildings.set(n.id, { x: cellCx + jx, z: cellCz + jz });
    });

    // Use the backend-provided district name, category, and color (no recomputation)
    const backendDistrict = graph.districts?.find((d) => d.id === did);
    const cat = (backendDistrict?.category ?? "core") as typeof members[0]["category"];
    const color = backendDistrict?.color ?? CATEGORY_COLOR[cat] ?? "#8B93AD";
    const name = backendDistrict?.name ?? prettyName(did);
    districts.push({
      id: did, name, category: cat, color,
      cx, cz, radius: Math.max(plotW, plotD) / 2 + 1,
    });
  });
  return { buildings, districts };
}
