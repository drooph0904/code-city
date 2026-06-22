import { Text } from "@react-three/drei";
import * as THREE from "three";

export function DistrictZone({ d }: { d: { name: string; color: string; cx: number; cz: number; radius: number } }) {
  // Footprint sized to the cluster bounds, not a giant blob
  const planeRadius = d.radius * 1.05;

  return (
    <group position={[d.cx, 0, d.cz]}>
      {/* Thin flat disc — faint footprint only */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <circleGeometry args={[planeRadius, 48]} />
        <meshBasicMaterial
          color={d.color}
          transparent
          opacity={0.10}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Text
        position={[0, 0.1, -d.radius - 0.8]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={1.1}
        color={d.color}
        anchorX="center"
        anchorY="middle"
      >
        {d.name}
      </Text>
    </group>
  );
}
