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
}

const _scratch = new THREE.Vector3(); // reusable scratch — avoids per-frame allocation

// Default (nothing selected) — show top ~20 strongest roads at a readable opacity; no traffic dots
const MAX_AMBIENT_ROADS = 20;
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
function makeSegment(from: string, to: string, weight: number, a: Pos, b: Pos) {
  const midX = (a.x + b.x) / 2;
  const midY = Y_LIFT + ARC_LIFT;
  const midZ = (a.z + b.z) / 2;
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(a.x, Y_LIFT, a.z),
    new THREE.Vector3(midX, midY, midZ),
    new THREE.Vector3(b.x, Y_LIFT, b.z),
  );
  return { from, to, weight, curve, points: curve.getPoints(12) };
}

export function Roads({ graph, positions }: RoadsProps) {
  const selectedId = useCity((s) => s.selectedId);

  // All valid import edges, sorted by weight descending
  const allSegments = useMemo(() => {
    return graph.edges
      .filter((e) => e.kind === "import")
      .map((e) => ({ from: e.from, to: e.to, weight: e.weight ?? 1 }))
      .filter((s) => positions.has(s.from) && positions.has(s.to))
      .map((s) => makeSegment(s.from, s.to, s.weight, positions.get(s.from)!, positions.get(s.to)!))
      .sort((x, y) => y.weight - x.weight);
  }, [graph, positions]);

  // Focused segments: only edges touching selectedId
  const focusedSegments = useMemo(() => {
    if (!selectedId) return null;
    return allSegments.filter((s) => s.from === selectedId || s.to === selectedId);
  }, [allSegments, selectedId]);

  // Ambient segments: top N strongest by weight, shown when nothing is selected
  const ambientSegments = useMemo(() => {
    return allSegments.slice(0, MAX_AMBIENT_ROADS);
  }, [allSegments]);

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

  if (segments.length === 0) return null;

  return (
    <group>
      {/* Road lines: ambient (faint hints) or focused (bright, only connected edges) */}
      {segments.map((s, i) => (
        <Line
          key={i}
          points={s.points}
          color="#9DB2FF"
          transparent
          opacity={isFocused ? 0.8 : 0.18}
          lineWidth={isFocused ? 1.5 : 0.8}
        />
      ))}

      {/* Traffic dots: only in focused mode along connected edges */}
      {trafficEdges.map((edge, i) => {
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
