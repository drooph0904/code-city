import { useMemo, useEffect } from "react";
import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";
import { getWindowTexture } from "./windowTexture";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

const FOOTPRINT = 0.8;

export function Building({ node, x, z = 0 }: { node: CityNode; x: number; z?: number }) {
  const select = useCity((s) => s.select);
  const selected = useCity((s) => s.selectedId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);

  const bodyColor = CATEGORY_COLOR[node.category] ?? "#8B93AD";

  const winTex = useMemo(() => {
    // Clone the shared base texture so each building owns its own `repeat`
    // (a single shared texture would let the last-updated building's tiling
    // win for everyone). The clone shares the source canvas image cheaply.
    const t = getWindowTexture().clone();
    t.needsUpdate = true;
    // Repeat texture so each ~2 units of height = one tile
    t.repeat.set(1, Math.max(1, Math.round(height / 2)));
    return t;
  }, [height]);

  useEffect(() => () => { winTex.dispose(); }, [winTex]);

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
        emissive={selected ? "#9DB2FF" : "#FFE6AE"}
        emissiveIntensity={selected ? 1.2 : 0.4}
        emissiveMap={selected ? undefined : winTex}
        roughness={0.7}
        metalness={0.05}
      />
    </mesh>
  );
}
