import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, ContactShadows } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCity } from "../store/useCity";
import { Building } from "./Building";
import { DistrictZone } from "./DistrictZone";
import { Roads } from "./Roads";
import { EntryPointLabels } from "./EntryPointLabels";
import { MissionStepList } from "./MissionStepList";
import { layoutCity } from "./layout";

/**
 * Centered bottom caption showing the active step description.
 * Positioned above the RouteDock (bottom: ~90px). Only renders in Mission Mode.
 */
function MissionCaption() {
  const missionFlowId = useCity((s) => s.missionFlowId);
  const missionStep = useCity((s) => s.missionStep);
  const graph = useCity((s) => s.graph);

  const desc = useMemo(() => {
    if (!missionFlowId || !graph) return null;
    const flow = graph.flows.find((f) => f.id === missionFlowId);
    if (!flow?.steps?.length) return null;
    const step = flow.steps[missionStep % flow.steps.length];
    return step?.desc ?? null;
  }, [missionFlowId, missionStep, graph]);

  if (!desc) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 90,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 45,
        maxWidth: 480,
        padding: "6px 16px",
        borderRadius: 8,
        background: "rgba(14, 18, 40, 0.80)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        border: "1px solid rgba(123, 140, 222, 0.3)",
        boxShadow: "0 2px 16px rgba(0,0,0,0.4)",
        fontFamily: "sans-serif",
        fontSize: 12,
        color: "#C7D2FF",
        textAlign: "center",
        lineHeight: 1.45,
        pointerEvents: "none",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {desc}
    </div>
  );
}

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const selectedId = useCity((s) => s.selectedId);
  const layers = useCity((s) => s.layers);
  const missionFlowId = useCity((s) => s.missionFlowId);
  const layout = useMemo(() => (graph ? layoutCity(graph) : null), [graph]);

  // Connected set: the selected building + all its direct import neighbors.
  // When something is selected, every building NOT in this set is dimmed.
  const connectedSet = useMemo<Set<string> | null>(() => {
    if (!selectedId || !graph) return null;
    const set = new Set<string>([selectedId]);
    for (const e of graph.edges) {
      if (e.kind === "import") {
        if (e.from === selectedId) set.add(e.to);
        else if (e.to === selectedId) set.add(e.from);
      }
    }
    return set;
  }, [selectedId, graph]);

  // Mission mode: find the active flow and deduplicate its path.
  const missionPath = useMemo<string[] | null>(() => {
    if (!missionFlowId || !graph) return null;
    const flow = graph.flows.find((f) => f.id === missionFlowId);
    if (!flow) return null;
    const seen = new Set<string>();
    return flow.path.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [missionFlowId, graph]);

  const missionPathSet = useMemo<Set<string> | null>(
    () => (missionPath ? new Set(missionPath) : null),
    [missionPath],
  );

  // Camera distance tightened so city fills frame with modest margin.
  const camDist = useMemo(() => {
    if (!layout || layout.districts.length === 0) return 24;
    let maxExtent = 0;
    for (const d of layout.districts) {
      maxExtent = Math.max(maxExtent, Math.abs(d.cx) + d.radius, Math.abs(d.cz) + d.radius);
    }
    return Math.max(24, maxExtent * 1.4);
  }, [layout]);

  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");

  // Elevated isometric: y pushed higher, equal x/z
  const camPos: [number, number, number] = [camDist * 0.7, camDist * 1.15, camDist * 0.7];

  return (
    <>
      <Canvas
        camera={{ position: camPos, fov: 30 }}
        gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05, antialias: true, alpha: true }}
      >
        {/* Fog pushed back so city is dark-but-clear */}
        <fog attach="fog" args={["#0E1228", camDist * 1.0, camDist * 3.0]} />

        {/* Low ambient so directional light drives strong 3-face contrast */}
        <ambientLight intensity={0.15} />
        <directionalLight
          position={[camDist * 0.5, camDist, camDist * 0.5]}
          intensity={1.6}
        />

        {/* Orbit controls constrained to elevated iso-friendly angles */}
        <OrbitControls
          target={[0, 0, 0]}
          maxPolarAngle={1.1}
          minDistance={camDist * 0.3}
          maxDistance={camDist * 2.5}
          enablePan
        />

        {/* Subtle contact shadows ground the buildings without hiding the blue gradient */}
        <ContactShadows
          position={[0, 0, 0]}
          opacity={0.35}
          blur={2.5}
          far={20}
          width={camDist * 1.4}
          height={camDist * 1.4}
          color="#000010"
        />

        {/* Road network (import edges) — rendered behind buildings */}
        {layout && graph && (
          <Roads
            graph={graph}
            positions={layout.buildings}
            showRoads={layers.roads}
            showTraffic={layers.traffic}
            missionPath={missionPath}
          />
        )}

        {/* District faint footprint discs + labels */}
        {layers.districts && layout?.districts.map((d) => (
          <DistrictZone key={d.id} d={d} />
        ))}

        {/* Buildings placed at layout positions, colored by district's modal category */}
        {files.map((n) => {
          const pos = layout?.buildings.get(n.id);
          const x = pos?.x ?? 0;
          const z = pos?.z ?? 0;
          const districtColor = layout?.districts.find((d) => d.id === n.district)?.color;
          // Mission mode takes precedence over selection dimming
          const dimmed = missionPathSet !== null
            ? !missionPathSet.has(n.id)
            : (connectedSet !== null && !connectedSet.has(n.id));
          return <Building key={n.id} node={n} x={x} z={z} districtColor={districtColor} dimmed={dimmed} strongDim={missionPathSet !== null && dimmed} />;
        })}

        {/* Entry-point / route labels floating above their buildings */}
        {layers.routes && layout && graph && (
          <EntryPointLabels graph={graph} buildings={layout.buildings} />
        )}

        {/* Minimal bloom — only brightest highlights (selection glow) bloom */}
        <EffectComposer>
          <Bloom intensity={0.25} luminanceThreshold={0.6} luminanceSmoothing={0.4} mipmapBlur />
          <Vignette eskil={false} offset={0.2} darkness={0.7} />
        </EffectComposer>
      </Canvas>

      {/* Mission step list — DOM overlay, outside Canvas */}
      {missionPath && graph && (
        <MissionStepList graph={graph} path={missionPath} />
      )}

      {/* Moving caption: active step desc, bottom-center, above RouteDock */}
      <MissionCaption />
    </>
  );
}
