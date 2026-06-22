import { useEffect } from "react";
import Scene from "./city/Scene";
import { useCity } from "./store/useCity";

export default function App() {
  const load = useCity((s) => s.load);
  const loading = useCity((s) => s.loading);
  const error = useCity((s) => s.error);
  useEffect(() => { load("demo/sample"); }, [load]);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Scene />
      {loading && <div style={{ position: "absolute", top: 16, left: 16, color: "#E7EBF8" }}>Analyzing…</div>}
      {error && <div style={{ position: "absolute", top: 16, left: 16, color: "#F25C5C" }}>{error}</div>}
    </div>
  );
}
