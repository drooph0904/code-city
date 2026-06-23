import { useMemo, useEffect } from "react";
import { Text, Billboard } from "@react-three/drei";
import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";
import { getWindowTexture } from "./windowTexture";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

const FOOTPRINT = 0.8;

export function Building({ node, x, z = 0, districtColor, dimmed = false }: { node: CityNode; x: number; z?: number; districtColor?: string; dimmed?: boolean }) {
  const select = useCity((s) => s.select);
  const hover = useCity((s) => s.hover);
  const selected = useCity((s) => s.selectedId === node.id);
  const hovered = useCity((s) => s.hoveredId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);

  const bodyColor = districtColor ?? CATEGORY_COLOR[node.category] ?? "#8B93AD";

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

  // Show filename label when hovered or selected (selected takes priority)
  const showLabel = selected || hovered;
  const labelY = height + 0.6;

  return (
    <group>
      <mesh
        position={[x, height / 2, z]}
        castShadow
        receiveShadow
        onClick={(e) => { e.stopPropagation(); select(node.id); }}
        onPointerOver={(e) => { e.stopPropagation(); hover(node.id); }}
        onPointerOut={(e) => { e.stopPropagation(); hover(null); }}
      >
        <boxGeometry args={[FOOTPRINT, height, FOOTPRINT]} />
        <meshStandardMaterial
          color={bodyColor}
          emissive={selected ? "#9DB2FF" : "#FFE6AE"}
          emissiveIntensity={selected ? 1.2 : dimmed ? 0.0 : 0.4}
          emissiveMap={selected || dimmed ? undefined : winTex}
          roughness={dimmed ? 1.0 : 0.7}
          metalness={0.05}
          transparent={dimmed}
          opacity={dimmed ? 0.25 : 1.0}
        />
      </mesh>

      {/* Selection highlight ring at the base of the selected building */}
      {selected && (
        <mesh position={[x, 0.01, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[FOOTPRINT * 0.65, FOOTPRINT * 0.85, 32]} />
          <meshStandardMaterial
            color="#C7D2FF"
            emissive="#C7D2FF"
            emissiveIntensity={2.5}
            transparent
            opacity={0.9}
          />
        </mesh>
      )}

      {/* Filename label when hovered or selected */}
      {showLabel && (
        <Billboard position={[x, labelY, z]} follow={true}>
          <Text
            fontSize={0.5}
            color="#C7D2FF"
            anchorX="center"
            anchorY="bottom"
            outlineColor="#0E1228"
            outlineWidth={0.04}
          >
            {node.name}
          </Text>
        </Billboard>
      )}
    </group>
  );
}
