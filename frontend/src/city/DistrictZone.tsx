import { Text, Billboard } from "@react-three/drei";

export function DistrictZone({ d }: { d: { name: string; category: string; color: string; cx: number; cz: number; radius: number } }) {
  // Estimate tallest building height ≈ radius * 0.8 heuristic; label floats cleanly above.
  const labelY = d.radius * 0.8 + 2.0;
  return (
    <group position={[d.cx, 0, d.cz]}>
      <Billboard follow>
        <Text
          position={[0, labelY, 0]}
          fontSize={0.64}
          color={d.color}
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.08}
        >
          {d.name.toUpperCase()}
        </Text>
      </Billboard>
    </group>
  );
}
