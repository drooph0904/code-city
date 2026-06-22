import { Text } from "@react-three/drei";

export function DistrictZone({ d }: { d: { name: string; category: string; color: string; cx: number; cz: number; radius: number } }) {
  return (
    <group position={[d.cx, 0, d.cz]}>
      <Text
        position={[0, 1.6, -d.radius - 0.6]}
        rotation={[-Math.PI / 4, 0, 0]}
        fontSize={1.4}
        color={d.color}
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.1}
      >
        {d.name.toUpperCase()}
      </Text>
    </group>
  );
}
