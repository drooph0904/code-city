import { useMemo } from "react";
import { Text, Billboard } from "@react-three/drei";
import type { CityGraph, EntryPoint } from "../types/cityGraph";
import { useCity } from "../store/useCity";

interface Props {
  graph: CityGraph;
  buildings: Map<string, { x: number; z: number }>;
}

/** Format entry-point label text by kind. */
function formatLabel(ep: EntryPoint): string {
  if (ep.kind === "command") return `${ep.label}()`;
  if (ep.kind === "main") return "main()";
  // route: show label as-is (e.g. "POST /api/chat" or just "/api/chat")
  return ep.label;
}

/**
 * Render small billboarded labels above the hovered or selected building only.
 * Selected takes priority over hovered when both differ.
 * When nothing is hovered or selected, no labels are rendered → clean default.
 */
export function EntryPointLabels({ graph, buildings }: Props) {
  const selectedId = useCity((s) => s.selectedId);
  const hoveredId = useCity((s) => s.hoveredId);

  // Active building: selected wins over hovered
  const activeId = selectedId ?? hoveredId;

  // Build a mapping: nodeId → list of entry-points, for fast lookup
  const byNode = useMemo(() => {
    const map = new Map<string, EntryPoint[]>();
    for (const ep of graph.entryPoints ?? []) {
      const list = map.get(ep.node) ?? [];
      list.push(ep);
      map.set(ep.node, list);
    }
    return map;
  }, [graph.entryPoints]);

  // Compute building heights the same way Building.tsx does (loc * 0.02, min 0.4)
  const nodeHeights = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of graph.nodes) {
      if (n.kind === "file") m.set(n.id, Math.max(0.4, n.loc * 0.02));
    }
    return m;
  }, [graph.nodes]);

  // Nothing active → render nothing
  if (!activeId) return null;

  const eps = byNode.get(activeId);
  if (!eps || eps.length === 0) return null;

  const pos = buildings.get(activeId);
  if (!pos) return null;

  const buildingH = nodeHeights.get(activeId) ?? 1;
  // Start labels above the building top, stacked 0.65 units apart
  const baseY = buildingH + 0.9;

  return (
    <>
      {eps.map((ep, idx) => {
        const y = baseY + idx * 0.65;
        return (
          <Billboard key={ep.id} position={[pos.x, y, pos.z]} follow={true}>
            <Text
              fontSize={0.45}
              color="#35D0E8"
              anchorX="center"
              anchorY="bottom"
              outlineColor="#0A0C1A"
              outlineWidth={0.04}
            >
              {formatLabel(ep)}
            </Text>
          </Billboard>
        );
      })}
    </>
  );
}
