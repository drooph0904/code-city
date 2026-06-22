import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCity } from "../store/useCity";
import { Building } from "./Building";
import { DistrictZone } from "./DistrictZone";
import { layoutCity } from "./layout";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const layout = useMemo(() => (graph ? layoutCity(graph) : null), [graph]);

  // Camera distance computed so all districts fit in view.
  const camDist = useMemo(() => {
    if (!layout || layout.districts.length === 0) return 30;
    let maxExtent = 0;
    for (const d of layout.districts) {
      maxExtent = Math.max(maxExtent, Math.abs(d.cx) + d.radius, Math.abs(d.cz) + d.radius);
    }
    return Math.max(30, maxExtent * 1.6);
  }, [layout]);

  const groundSize = useMemo(() => camDist * 1.5, [camDist]);

  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");

  // Isometric-style camera: low fov + equal x/z at elevated angle
  const camPos: [number, number, number] = [camDist * 0.85, camDist * 0.95, camDist * 0.85];

  return (
    <Canvas
      shadows
      camera={{ position: camPos, fov: 30 }}
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1, antialias: true }}
      style={{ background: "#0E1228" }}
    >
      {/* Atmospheric fog: closer near, farther far for depth */}
      <fog attach="fog" args={["#0E1228", camDist * 0.7, camDist * 2.2]} />
      <hemisphereLight args={["#26326A", "#0E1228", 0.6]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={[camDist * 0.5, camDist, camDist * 0.5]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={0.5}
        shadow-camera-far={camDist * 4}
        shadow-camera-left={-camDist}
        shadow-camera-right={camDist}
        shadow-camera-top={camDist}
        shadow-camera-bottom={-camDist}
      />

      {/* Orbit controls constrained to elevated iso-friendly angles */}
      <OrbitControls
        target={[0, 0, 0]}
        maxPolarAngle={1.15}
        minDistance={camDist * 0.3}
        maxDistance={camDist * 2.5}
        enablePan
      />

      {/* Ground plane — dark city floor that receives shadows */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[groundSize, groundSize]} />
        <meshStandardMaterial color="#0B0E1A" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* District glowing footprint discs + labels */}
      {layout?.districts.map((d) => (
        <DistrictZone key={d.id} d={d} />
      ))}

      {/* Buildings placed at layout positions */}
      {files.map((n) => {
        const pos = layout?.buildings.get(n.id);
        const x = pos?.x ?? 0;
        const z = pos?.z ?? 0;
        return <Building key={n.id} node={n} x={x} z={z} />;
      })}

      {/* Bloom tuned for warm window glow — lower threshold catches emissive windows */}
      <EffectComposer>
        <Bloom intensity={0.9} luminanceThreshold={0.15} luminanceSmoothing={0.9} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.9} />
      </EffectComposer>
    </Canvas>
  );
}
