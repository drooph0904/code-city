import { Edges } from "@react-three/drei";
import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

// Lighten a hex color by mixing with white for edge highlights
function lightenHex(hex: string, amount = 0.35): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, ((n >> 16) & 0xff) + Math.round((255 - ((n >> 16) & 0xff)) * amount));
  const g = Math.min(255, ((n >> 8) & 0xff) + Math.round((255 - ((n >> 8) & 0xff)) * amount));
  const b = Math.min(255, (n & 0xff) + Math.round((255 - (n & 0xff)) * amount));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

const FOOTPRINT = 0.8;

export function Building({ node, x, z = 0 }: { node: CityNode; x: number; z?: number }) {
  const select = useCity((s) => s.select);
  const selected = useCity((s) => s.selectedId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);

  const bodyColor = CATEGORY_COLOR[node.category] ?? "#8B93AD";
  const edgeColor = lightenHex(bodyColor, 0.35);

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
        emissive={selected ? "#9DB2FF" : bodyColor}
        emissiveIntensity={selected ? 1.2 : 0.0}
        roughness={0.7}
        metalness={0.05}
      />
      <Edges threshold={15} color={edgeColor} />
    </mesh>
  );
}
