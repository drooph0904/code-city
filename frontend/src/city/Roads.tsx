import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { CityGraph } from "../types/cityGraph";
import { useCity } from "../store/useCity";

/** Seconds each step is "active" before advancing to the next. Must match caption/step-list pacing. */
export const SECONDS_PER_STEP = 1.1;

type Pos = { x: number; z: number };

interface RoadsProps {
  graph: CityGraph;
  positions: Map<string, Pos>;
  showRoads?: boolean;
  showTraffic?: boolean;
  /** Deduped ordered file-id path from mission flow, or null when not in mission mode. */
  missionPath?: string[] | null;
}

const _scratch = new THREE.Vector3(); // reusable scratch — avoids per-frame allocation

// Default (nothing selected) — show top ~28 roads by endpoint importance; no traffic dots
const MAX_AMBIENT_ROADS = 28;
// Per-district minimum: ensure each district with edges gets at least this many visible roads
const MIN_PER_DISTRICT = 2;
// Focused (building selected) — show all edges touching it, bright
const MAX_TRAFFIC_DOTS = 22; // cap animated dots in focused mode
const DOT_SPEED = 0.18;      // units/sec along t∈[0,1]
const Y_LIFT = 0.08;         // road arc start/end height

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Build a pre-sampled segment from two positions
function makeSegment(from: string, to: string, score: number, a: Pos, b: Pos) {
  const midX = (a.x + b.x) / 2;
  const midZ = (a.z + b.z) / 2;
  // Lift scales with horizontal distance so roads arc well above tall buildings.
  // Short roads still lift at least 3 units (above most towers); longer roads arc higher.
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const midY = Math.max(3.0, dist * 0.28);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(a.x, Y_LIFT, a.z),
    new THREE.Vector3(midX, midY, midZ),
    new THREE.Vector3(b.x, Y_LIFT, b.z),
  );
  return { from, to, score, curve, points: curve.getPoints(12) };
}

export function Roads({ graph, positions, showRoads = true, showTraffic = true, missionPath = null }: RoadsProps) {
  const selectedId = useCity((s) => s.selectedId);

  // All valid import edges ranked by endpoint importance (fanIn+fanOut of both endpoints).
  // Raw weight is always 1 for import edges so we rank by node connectivity instead.
  const allSegments = useMemo(() => {
    // Build node lookup for fast fanIn/fanOut access
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    const districtOf = (id: string) => nodeMap.get(id)?.district ?? nodeMap.get(id)?.package ?? "(root)";

    const scored = graph.edges
      .filter((e) => e.kind === "import")
      .filter((e) => positions.has(e.from) && positions.has(e.to))
      .map((e) => {
        const nf = nodeMap.get(e.from);
        const nt = nodeMap.get(e.to);
        const score =
          ((nf?.fanIn ?? 0) + (nf?.fanOut ?? 0)) +
          ((nt?.fanIn ?? 0) + (nt?.fanOut ?? 0));
        return { from: e.from, to: e.to, score, districtFrom: districtOf(e.from), districtTo: districtOf(e.to) };
      })
      .sort((a, b) => b.score - a.score);

    return scored.map((s) =>
      makeSegment(s.from, s.to, s.score, positions.get(s.from)!, positions.get(s.to)!)
    );
  }, [graph, positions]);

  // Mission segments: consecutive pairs along the mission path (path[i] → path[i+1])
  const missionSegments = useMemo(() => {
    if (!missionPath || missionPath.length < 2) return null;
    const segments: ReturnType<typeof makeSegment>[] = [];
    for (let i = 0; i < missionPath.length - 1; i++) {
      const from = missionPath[i];
      const to = missionPath[i + 1];
      const a = positions.get(from);
      const b = positions.get(to);
      if (!a || !b) continue;
      segments.push(makeSegment(from, to, 0, a, b));
    }
    return segments.length > 0 ? segments : null;
  }, [missionPath, positions]);

  // Focused segments: only edges touching selectedId
  const focusedSegments = useMemo(() => {
    if (!selectedId) return null;
    return allSegments.filter((s) => s.from === selectedId || s.to === selectedId);
  }, [allSegments, selectedId]);

  // Ambient segments: guarantee per-district coverage then fill by global score.
  // This ensures no district is left with zero visible roads even if its edges rank low.
  const ambientSegments = useMemo(() => {
    // Build node district lookup
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    const districtOf = (id: string) => nodeMap.get(id)?.district ?? nodeMap.get(id)?.package ?? "(root)";

    const selected = new Set<number>();
    // Phase 1: per-district coverage — track district pairs to avoid duplication
    const districtCoverage = new Map<string, number>(); // districtKey → count
    allSegments.forEach((s, i) => {
      const da = districtOf(s.from);
      const db = districtOf(s.to);
      // Use canonical key (sorted) for the district pair
      const pairKey = [da, db].sort().join("||");
      // Cover each distinct district that appears as endpoint
      for (const dk of [da, db]) {
        const covered = districtCoverage.get(dk) ?? 0;
        if (covered < MIN_PER_DISTRICT) {
          selected.add(i);
          districtCoverage.set(dk, covered + 1);
          districtCoverage.set(pairKey, (districtCoverage.get(pairKey) ?? 0) + 1);
        }
      }
    });
    // Phase 2: fill remaining slots by global score (already sorted desc)
    for (let i = 0; i < allSegments.length && selected.size < MAX_AMBIENT_ROADS; i++) {
      selected.add(i);
    }
    return [...selected].sort((a, b) => a - b).map((i) => allSegments[i]);
  }, [allSegments, graph.nodes]);

  // Mission mode overrides selection focus
  const isMission = missionSegments !== null;
  // Which segments are visible (and which mode)
  const isFocused = !isMission && selectedId !== null && focusedSegments !== null;
  const segments = isMission ? missionSegments! : isFocused ? focusedSegments! : ambientSegments;

  // Traffic dots: in focused mode (normal) or always in mission mode
  const trafficEdges = useMemo(() => {
    if (isMission) return segments.slice(0, MAX_TRAFFIC_DOTS);
    if (!isFocused) return [];
    return segments.slice(0, MAX_TRAFFIC_DOTS);
  }, [isMission, isFocused, segments]);

  // In mission mode dots travel sequentially through the path: each dot covers one segment
  // and is offset so the first dot is at segment 0 t=0, advancing monotonically.
  // In non-mission mode dots are staggered by index (existing behavior).
  const dotOffsets = useMemo(
    () => trafficEdges.map((_, i) => i / Math.max(trafficEdges.length, 1)),
    [trafficEdges],
  );

  // Refs for dot meshes
  const dotRefs = useRef<(THREE.Mesh | null)[]>([]);
  // Throttle step-index updates to ~5/sec (every 0.2s) to avoid per-frame React re-renders.
  const lastStepUpdateRef = useRef<number>(-1);

  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  const setMissionStep = useCity((s) => s.setMissionStep);
  const missionPathLen = missionPath?.length ?? 0;

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const elapsed = clock.getElapsedTime();
    const n = trafficEdges.length;

    // Throttled step ticker: update store ~5/sec (0.2s intervals) in mission mode
    if (isMission && missionPathLen > 0) {
      const newStep = Math.floor(elapsed / SECONDS_PER_STEP) % missionPathLen;
      const tick = Math.floor(elapsed / 0.2);
      if (tick !== lastStepUpdateRef.current) {
        lastStepUpdateRef.current = tick;
        setMissionStep(newStep);
      }
    }

    dotRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const edge = trafficEdges[i];
      if (!edge) return;
      let t: number;
      if (isMission && n > 0) {
        // Sequential: one "wave" cycles through all segments over period T.
        // Each segment occupies 1/n of the cycle. The wave front position in [0,1] is:
        const period = n / DOT_SPEED;                // seconds for one full sweep
        const waveFront = (elapsed % period) / period; // 0→1 over the cycle
        // This segment's window is [i/n, (i+1)/n]
        const segStart = i / n;
        const segEnd = (i + 1) / n;
        // Map waveFront into this segment's local t: 0 before window, 0→1 during, 1 after
        t = Math.max(0, Math.min(1, (waveFront - segStart) / (segEnd - segStart)));
      } else {
        // Non-mission: staggered wrapping (existing behavior)
        t = ((dotOffsets[i] + elapsed * DOT_SPEED) % 1 + 1) % 1;
      }
      edge.curve.getPointAt(t, _scratch);
      mesh.position.set(_scratch.x, _scratch.y + 0.06, _scratch.z);
    });
  });

  if (!showRoads && !showTraffic) return null;
  if (segments.length === 0) return null;

  return (
    <group>
      {/* Road lines: ambient (faint hints), focused (bright directional), or mission (bright periwinkle path) */}
      {showRoads && segments.map((s, i) => {
        let color: string;
        let opacity: number;
        let lineWidth: number;
        if (isMission) {
          color = "#7B8CDE";
          opacity = 0.9;
          lineWidth = 2.0;
        } else if (isFocused) {
          // Directional: outgoing (this file imports) = amber, incoming (imported by) = cyan
          color = s.from === selectedId ? "#F2A93B" : "#35D0E8";
          opacity = 0.85;
          lineWidth = 1.5;
        } else {
          color = "#9DB2FF";
          opacity = 0.28;
          lineWidth = 1.0;
        }
        return (
          <Line
            key={i}
            points={s.points}
            color={color}
            transparent
            opacity={opacity}
            lineWidth={lineWidth}
          />
        );
      })}

      {/* Traffic dots: only in focused mode along connected edges */}
      {showTraffic && trafficEdges.map((edge, i) => {
        const staticPt = edge.curve.getPointAt(dotOffsets[i]);
        return (
          <mesh
            key={`dot-${i}`}
            ref={(el) => {
              dotRefs.current[i] = el;
            }}
            position={[staticPt.x, staticPt.y + 0.06, staticPt.z]}
          >
            <sphereGeometry args={[0.07, 8, 8]} />
            <meshBasicMaterial color="#FFE6AE" transparent opacity={0.85} />
          </mesh>
        );
      })}
    </group>
  );
}
