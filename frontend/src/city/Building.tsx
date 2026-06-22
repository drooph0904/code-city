import { useMemo } from "react";
import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";
import { getWindowTexture } from "./windowTexture";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

const FOOTPRINT = 0.7; // slim tower footprint

export function Building({ node, x, z = 0 }: { node: CityNode; x: number; z?: number }) {
  const select = useCity((s) => s.select);
  const selected = useCity((s) => s.selectedId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);

  // Clone texture per building so each can have its own repeat
  const winTex = useMemo(() => {
    const t = getWindowTexture().clone();
    t.needsUpdate = true;
    // Tile: 1 repeat horizontally, scale vertically by building height so window rows grow with tower
    t.repeat.set(1, Math.max(1, Math.round(height)));
    return t;
  }, [height]);

  const bodyColor = CATEGORY_COLOR[node.category] ?? "#8B93AD";

  return (
    <mesh
      position={[x, height / 2, z]}
      castShadow
      receiveShadow
      onClick={(e) => { e.stopPropagation(); select(node.id); }}
    >
      <boxGeometry args={[FOOTPRINT, height, FOOTPRINT]} />
      <meshStandardMaterial
        color={bodyColor}
        emissiveMap={winTex}
        emissive={selected ? "#9DB2FF" : "#FFE6AE"}
        emissiveIntensity={selected ? 1.4 : 0.7}
        roughness={0.65}
        metalness={0.1}
      />
    </mesh>
  );
}
