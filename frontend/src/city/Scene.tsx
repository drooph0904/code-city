import { Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");
  const cols = Math.max(1, Math.ceil(Math.sqrt(files.length)));
  const rows = Math.ceil(files.length / cols);
  const spacing = 1.8;
  return (
    <Canvas
      shadows
      camera={{ position: [cols * 1.5, cols * 1.4, cols * 2], fov: 50 }}
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, antialias: true }}
      style={{ background: "#0E1228" }}
    >
      <fog attach="fog" args={["#0E1228", cols * 2.2, cols * 6]} />
      <hemisphereLight args={["#26326A", "#0E1228", 0.6]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={[cols * 1.5, cols * 3, cols * 1.5]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />
      {files.map((n, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = (col - (cols - 1) / 2) * spacing;
        const z = (row - (rows - 1) / 2) * spacing;
        return <Building key={n.id} node={n} x={x} z={z} />;
      })}
      <EffectComposer>
        <Bloom intensity={0.7} luminanceThreshold={0.2} luminanceSmoothing={0.9} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.9} />
      </EffectComposer>
    </Canvas>
  );
}
