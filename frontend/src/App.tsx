import { useEffect } from "react";
import Scene from "./city/Scene";
import { RepoBar } from "./ui/RepoBar";
import { LayersPanel } from "./ui/LayersPanel";
import { RouteDock } from "./ui/RouteDock";
import { Inspector } from "./ui/Inspector";
import { useCity } from "./store/useCity";

const DEFAULT_REPO = "/Users/salescode/development/samasocial-learning-assistant";

export default function App() {
  const load = useCity((s) => s.load);
  const error = useCity((s) => s.error);
  const stats = useCity((s) => s.graph?.stats);
  useEffect(() => { load(DEFAULT_REPO); }, [load]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "radial-gradient(120% 90% at 50% 8%, #2A3878 0%, #1A2150 30%, #141A38 58%, #0E1228 100%)" }}>
      <Scene />
      <RepoBar defaultRepo={DEFAULT_REPO} />
      <LayersPanel />
      <Inspector />
      <RouteDock />
      {stats && (
        <div style={{ position: "absolute", bottom: 16, left: 16, color: "#8790AE",
                      fontFamily: "monospace", fontSize: 12, zIndex: 10 }}>
          {stats.files} files · {stats.functions} functions · {stats.edges} imports · {stats.entryPoints} entry points
        </div>
      )}
      {error && <div style={{ position: "absolute", top: 60, left: 16, color: "#F25C5C", zIndex: 10 }}>{error}</div>}
    </div>
  );
}
