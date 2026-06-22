import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

export function Building({ node, x, z = 0 }: { node: CityNode; x: number; z?: number }) {
  const select = useCity((s) => s.select);
  const selected = useCity((s) => s.selectedId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);
  return (
    <mesh
      position={[x, height / 2, z]}
      castShadow
      receiveShadow
      onClick={(e) => { e.stopPropagation(); select(node.id); }}
    >
      <boxGeometry args={[1, height, 1]} />
      <meshStandardMaterial
        color={CATEGORY_COLOR[node.category] ?? "#8B93AD"}
        emissive={selected ? "#C7D2FF" : "#000000"}
        emissiveIntensity={selected ? 0.6 : 0}
      />
    </mesh>
  );
}
