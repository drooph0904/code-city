import { useMemo } from "react";
import { Text, Billboard } from "@react-three/drei";
import type { CityGraph, EntryPoint } from "../types/cityGraph";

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
 * Render small billboarded labels above each entry-point's host building.
 * Multiple entry points on the same building are stacked vertically.
 */
export function EntryPointLabels({ graph, buildings }: Props) {
  // Build a mapping: nodeId → list of entry-points, to handle stacking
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

  const elements: React.ReactNode[] = [];

  for (const [nodeId, eps] of byNode) {
    const pos = buildings.get(nodeId);
    if (!pos) continue;
    const buildingH = nodeHeights.get(nodeId) ?? 1;
    // Start labels above the building top, stacked 0.65 units apart
    const baseY = buildingH + 0.9;

    eps.forEach((ep, idx) => {
      const y = baseY + idx * 0.65;
      elements.push(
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
    });
  }

  return <>{elements}</>;
}
