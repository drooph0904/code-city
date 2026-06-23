import { create } from "zustand";
import type { CityGraph } from "../types/cityGraph";
import { analyzeRepo } from "../api/client";

interface CityState {
  graph: CityGraph | null;
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  hoveredId: string | null;
  load: (repo: string) => Promise<void>;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
}

export const useCity = create<CityState>((set) => ({
  graph: null,
  loading: false,
  error: null,
  selectedId: null,
  hoveredId: null,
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
}));
