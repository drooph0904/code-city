import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { CityGraph } from "../types/cityGraph";
import { useCity } from "../store/useCity";

type Pos = { x: number; z: number };

interface RoadsProps {
  graph: CityGraph;
  positions: Map<string, Pos>;
  showRoads?: boolean;
  showTraffic?: boolean;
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
const ARC_LIFT = 0.4;        // extra Y for curve midpoint control

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Build a pre-sampled segment from two positions
function makeSegment(from: string, to: string, score: number, a: Pos, b: Pos) {
  const midX = (a.x + b.x) / 2;
  const midY = Y_LIFT + ARC_LIFT;
  const midZ = (a.z + b.z) / 2;
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(a.x, Y_LIFT, a.z),
    new THREE.Vector3(midX, midY, midZ),
    new THREE.Vector3(b.x, Y_LIFT, b.z),
  );
  return { from, to, score, curve, points: curve.getPoints(12) };
}

export function Roads({ graph, positions, showRoads = true, showTraffic = true }: RoadsProps) {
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

  // Which segments are visible (and which mode)
  const isFocused = selectedId !== null && focusedSegments !== null;
  const segments = isFocused ? focusedSegments! : ambientSegments;

  // Traffic dots: only in focused mode, on the visible edges
  const trafficEdges = useMemo(() => {
    if (!isFocused) return [];
    return segments.slice(0, MAX_TRAFFIC_DOTS);
  }, [isFocused, segments]);

  // Each dot has its own t offset so they're staggered across edges
  const dotOffsets = useMemo(
    () => trafficEdges.map((_, i) => i / Math.max(trafficEdges.length, 1)),
    [trafficEdges],
  );

  // Refs for dot meshes
  const dotRefs = useRef<(THREE.Mesh | null)[]>([]);

  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    dotRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const edge = trafficEdges[i];
      if (!edge) return;
      // Advance t, wrapping [0,1]
      const t = ((dotOffsets[i] + clock.getElapsedTime() * DOT_SPEED) % 1 + 1) % 1;
      edge.curve.getPointAt(t, _scratch);
      mesh.position.set(_scratch.x, _scratch.y + 0.06, _scratch.z);
    });
  });

  if (!showRoads && !showTraffic) return null;
  if (segments.length === 0) return null;

  return (
    <group>
      {/* Road lines: ambient (faint hints) or focused (bright, only connected edges) */}
      {showRoads && segments.map((s, i) => (
        <Line
          key={i}
          points={s.points}
          color="#9DB2FF"
          transparent
          opacity={isFocused ? 0.9 : 0.28}
          lineWidth={isFocused ? 1.5 : 1.0}
        />
      ))}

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
