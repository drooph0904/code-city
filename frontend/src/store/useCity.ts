import { create } from "zustand";
import type { CityGraph } from "../types/cityGraph";
import { analyzeRepo } from "../api/client";

export type ColorMode = "district" | "techdebt" | "churn" | "deadcode";

interface LayersState {
  districts: boolean;
  routes: boolean;
  roads: boolean;
  traffic: boolean;
}

interface CityState {
  graph: CityGraph | null;
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  hoveredId: string | null;
  layers: LayersState;
  colorMode: ColorMode;
  missionFlowId: string | null;
  load: (repo: string) => Promise<void>;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  toggleLayer: (key: keyof LayersState) => void;
  setColorMode: (mode: ColorMode) => void;
  setMissionFlow: (id: string | null) => void;
}

export const useCity = create<CityState>((set) => ({
  graph: null,
  loading: false,
  error: null,
  selectedId: null,
  hoveredId: null,
  layers: { districts: true, routes: true, roads: true, traffic: true },
  colorMode: "district",
  missionFlowId: null,
  load: async (repo) => {
    set({ loading: true, error: null });
    try {
      const graph = await analyzeRepo(repo);
      set({ graph, loading: false });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), loading: false });
    }
  },
  select: (id) => set({ selectedId: id }),
  hover: (id) => set({ hoveredId: id }),
  toggleLayer: (key) =>
    set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),
  setColorMode: (mode) =>
    set((s) => ({ colorMode: s.colorMode === mode ? "district" : mode })),
  setMissionFlow: (id) => set({ missionFlowId: id }),
}));
