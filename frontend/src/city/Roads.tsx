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

// Cap for animated traffic dots
const MAX_TRAFFIC_DOTS = 40;
const DOT_SPEED = 0.18; // units-per-second along t∈[0,1]
const Y_LIFT = 0.08; // slight lift off the field

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Roads({ graph, positions }: RoadsProps) {
  // Collect valid import edges (both endpoints known)
  const segments = useMemo(() => {
    return graph.edges
      .filter((e) => e.kind === "import")
      .map((e) => ({ from: e.from, to: e.to, weight: e.weight ?? 1 }))
      .filter((s) => positions.has(s.from) && positions.has(s.to))
      .map((s) => ({
        a: positions.get(s.from)!,
        b: positions.get(s.to)!,
        weight: s.weight,
      }));
  }, [graph, positions]);

  // Pick busiest edges (by weight) for traffic dots, capped at MAX_TRAFFIC_DOTS
  const trafficEdges = useMemo(() => {
    const sorted = [...segments].sort((x, y) => y.weight - x.weight);
    return sorted.slice(0, MAX_TRAFFIC_DOTS);
  }, [segments]);

  // Each dot has its own t offset so they're staggered across edges
  const dotOffsets = useMemo(
    () => trafficEdges.map((_, i) => i / Math.max(trafficEdges.length, 1)),
    [trafficEdges]
  );

  // Refs for dot meshes
  const dotRefs = useRef<(THREE.Mesh | null)[]>([]);

  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  useFrame(() => {
    if (reducedMotion) return;
    dotRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const edge = trafficEdges[i];
      if (!edge) return;
      // Advance t, wrapping [0,1]
      const t = ((dotOffsets[i] + (Date.now() / 1000) * DOT_SPEED) % 1 + 1) % 1;
      mesh.position.set(
        edge.a.x + (edge.b.x - edge.a.x) * t,
        Y_LIFT + 0.06,
        edge.a.z + (edge.b.z - edge.a.z) * t
      );
    });
  });

  if (segments.length === 0) return null;

  return (
    <group>
      {/* Road lines: one per import edge */}
      {segments.map((s, i) => (
        <Line
          key={i}
          points={[
            [s.a.x, Y_LIFT, s.a.z],
            [s.b.x, Y_LIFT, s.b.z],
          ]}
          color="#9DB2FF"
          transparent
          opacity={0.22}
          lineWidth={1}
        />
      ))}

      {/* Ambient traffic dots along busiest edges */}
      {trafficEdges.map((edge, i) => {
        // Static position (midpoint) when reduced motion; animated via useFrame otherwise
        const staticT = dotOffsets[i];
        const staticX = edge.a.x + (edge.b.x - edge.a.x) * staticT;
        const staticZ = edge.a.z + (edge.b.z - edge.a.z) * staticT;
        return (
          <mesh
            key={`dot-${i}`}
            ref={(el) => {
              dotRefs.current[i] = el;
            }}
            position={[staticX, Y_LIFT + 0.06, staticZ]}
          >
            <sphereGeometry args={[0.08, 6, 6]} />
            <meshBasicMaterial color="#FFE6AE" transparent opacity={0.55} />
          </mesh>
        );
      })}
    </group>
  );
}
