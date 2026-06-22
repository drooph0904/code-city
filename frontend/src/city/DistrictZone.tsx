import { Text } from "@react-three/drei";
import * as THREE from "three";

export function DistrictZone({ d }: { d: { name: string; color: string; cx: number; cz: number; radius: number } }) {
  return (
    <group position={[d.cx, 0, d.cz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[d.radius, 48]} />
        <meshBasicMaterial color={d.color} transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <Text
        position={[0, 0.1, -d.radius - 0.6]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.9}
        color={d.color}
        anchorX="center"
        anchorY="middle"
      >
        {d.name.toUpperCase()}
      </Text>
    </group>
  );
}
