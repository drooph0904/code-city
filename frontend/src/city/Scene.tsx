import { Canvas } from "@react-three/fiber";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const nodes = graph?.nodes ?? [];
  return (
    <Canvas camera={{ position: [4, 4, 8], fov: 50 }} style={{ background: "#0E1228" }}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={1.2} />
      {nodes.map((n, i) => (
        <Building key={n.id} node={n} x={i * 1.6 - (nodes.length - 1) * 0.8} />
      ))}
    </Canvas>
  );
}
