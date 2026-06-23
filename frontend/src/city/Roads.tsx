import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { CityGraph } from "../types/cityGraph";

type Pos = { x: number; z: number };

interface RoadsProps {
  graph: CityGraph;
  positions: Map<string, Pos>;
}

const _scratch = new THREE.Vector3(); // reusable scratch — avoids per-frame allocation

const MAX_ROADS = 40;        // cap visible road lines
const MAX_TRAFFIC_DOTS = 22; // cap animated dots
const DOT_SPEED = 0.18;      // units/sec along t∈[0,1]
const Y_LIFT = 0.08;         // road arc start/end height
const ARC_LIFT = 0.4;        // extra Y for curve midpoint control

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Roads({ graph, positions }: RoadsProps) {
  // Collect valid import edges (both endpoints known), sorted by weight desc, capped at MAX_ROADS
  const segments = useMemo(() => {
    return graph.edges
      .filter((e) => e.kind === "import")
      .map((e) => ({ from: e.from, to: e.to, weight: e.weight ?? 1 }))
      .filter((s) => positions.has(s.from) && positions.has(s.to))
      .map((s) => {
        const a = positions.get(s.from)!;
        const b = positions.get(s.to)!;
        const midX = (a.x + b.x) / 2;
        const midY = Y_LIFT + ARC_LIFT;
        const midZ = (a.z + b.z) / 2;
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(a.x, Y_LIFT, a.z),
          new THREE.Vector3(midX, midY, midZ),
          new THREE.Vector3(b.x, Y_LIFT, b.z)
        );
        // Pre-sample the arc once (memoized) so render doesn't re-allocate the points array.
        return { weight: s.weight, curve, points: curve.getPoints(12) };
      })
      .sort((x, y) => y.weight - x.weight)
      .slice(0, MAX_ROADS);
  }, [graph, positions]);

  // Pick busiest edges (by weight) for traffic dots, capped at MAX_TRAFFIC_DOTS
  // (trafficEdges slices from already-capped road list)
  const trafficEdges = useMemo(() => {
    return segments.slice(0, MAX_TRAFFIC_DOTS);
  }, [segments]);

  // Each dot has its own t offset so they're staggered across edges
  const dotOffsets = useMemo(
    () => trafficEdges.map((_, i) => i / Math.max(trafficEdges.length, 1)),
    [trafficEdges]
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
      {/* Road lines: one per import edge (top MAX_ROADS by weight, curved arcs) */}
      {segments.map((s, i) => (
        <Line
          key={i}
          points={s.points}
          color="#9DB2FF"
          transparent
          opacity={0.12}
          lineWidth={1}
        />
      ))}

      {/* Ambient traffic dots along busiest edges */}
      {trafficEdges.map((edge, i) => {
        // Static position on curve when reduced motion; animated via useFrame otherwise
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
            <meshBasicMaterial color="#FFE6AE" transparent opacity={0.7} />
          </mesh>
        );
      })}
    </group>
  );
}
