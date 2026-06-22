import type { CityGraph, Category } from "../types/cityGraph";

export const CATEGORY_COLOR: Record<Category, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

export interface CityLayout {
  buildings: Map<string, { x: number; z: number }>;
  districts: Array<{ id: string; name: string; category: Category; color: string; cx: number; cz: number; radius: number }>;
}

const CELL = 1.8;        // building cell size
const DISTRICT_GAP = 4;  // gap between district plots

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

  ids.forEach((did, di) => {
    const members = groups.get(did)!;
    const bcols = Math.max(1, Math.ceil(Math.sqrt(members.length)));
    const brows = Math.ceil(members.length / bcols);
    const plotW = bcols * CELL, plotD = brows * CELL;
    // district plot center on a grid of districts
    const dcol = di % dcols, drow = Math.floor(di / dcols);
    const maxPlot = 8 * CELL; // generous stride so plots never collide
    const cx = (dcol - (dcols - 1) / 2) * (maxPlot + DISTRICT_GAP);
    const cz = (drow - (Math.ceil(ids.length / dcols) - 1) / 2) * (maxPlot + DISTRICT_GAP);
    members.forEach((n, bi) => {
      const bc = bi % bcols, br = Math.floor(bi / bcols);
      buildings.set(n.id, {
        x: cx + (bc - (bcols - 1) / 2) * CELL,
        z: cz + (br - (brows - 1) / 2) * CELL,
      });
    });
    const cat = members[0].category;
    districts.push({
      id: did, name: did, category: cat, color: CATEGORY_COLOR[cat] ?? "#8B93AD",
      cx, cz, radius: Math.max(plotW, plotD) / 2 + 1,
    });
  });
  return { buildings, districts };
}
