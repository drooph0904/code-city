import { Canvas } from "@react-three/fiber";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");
  const cols = Math.max(1, Math.ceil(Math.sqrt(files.length)));
  const spacing = 1.8;
  return (
    <Canvas camera={{ position: [cols * 1.6, cols * 1.4, cols * 2], fov: 50 }} style={{ background: "#0E1228" }}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[10, 20, 10]} intensity={1.2} />
      {files.map((n, i) => {
        const rows = Math.ceil(files.length / cols);
        const row = Math.floor(i / cols);
        const col = i % cols;
        const x = (col - (cols - 1) / 2) * spacing;
        const z = (row - (rows - 1) / 2) * spacing;
        return <Building key={n.id} node={n} x={x} z={z} />;
      })}
    </Canvas>
  );
}
