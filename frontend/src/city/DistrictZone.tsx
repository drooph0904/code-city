import { useMemo } from "react";
import { Text } from "@react-three/drei";
import * as THREE from "three";

function makeRadialGradientTexture(color: string): THREE.CanvasTexture {
  const SIZE = 256;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const cx = SIZE / 2, cy = SIZE / 2, r = SIZE / 2;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  gradient.addColorStop(0, color + "55");   // center: district color ~33% opacity
  gradient.addColorStop(0.55, color + "22"); // mid: ~13% opacity
  gradient.addColorStop(1, color + "00");   // edge: transparent
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return new THREE.CanvasTexture(canvas);
}

export function DistrictZone({ d }: { d: { name: string; color: string; cx: number; cz: number; radius: number } }) {
  const gradTex = useMemo(() => makeRadialGradientTexture(d.color), [d.color]);
  const planeRadius = d.radius * 1.4;

  return (
    <group position={[d.cx, 0, d.cz]}>
      {/* Radial gradient footprint — softer, larger than old flat disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[planeRadius * 2, planeRadius * 2]} />
        <meshBasicMaterial
          map={gradTex}
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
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
