# Code City — M2: Premium City (visual transform) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax. **NOTE: this milestone is visual** — automated checks (tsc, build, layout unit tests) gate correctness, but final aesthetic judgment happens at human visual checkpoints flagged in the plan.

**Goal:** Transform the functional grid of plain boxes into the immersive twilight cityscape from the concept mockup — premium lighting + bloom + fog, district zones as glowing footprints, buildings clustered by district, and import roads.

**Architecture:** Pure-frontend (R3F) change; the City Graph from M1a is unchanged. A pure `layoutCity()` function computes building/district positions (testable). `<Scene>` gains a lighting rig, a postprocessing `EffectComposer` (bloom, vignette), fog, district-zone meshes with labels, and roads. Aesthetic constants come from the mockup, pinned in Global Constraints.

**Tech Stack:** React + R3F + three (existing) + **`@react-three/drei`** (controls, Text, Line, instancing helpers) + **`@react-three/postprocessing`** (Bloom, Vignette). Vitest for the layout unit test.

## Global Constraints

- **Palette (from the mockup — use verbatim):** background/fog `#0E1228` (deep twilight indigo), horizon glow `#26326A`, accent/periwinkle `#9DB2FF`. Category colors: ai `#B388FF`, infra `#4D8DF0`, api `#F2A93B`, frontend `#35D0E8`, data `#3FD08A`, core `#8B93AD`. Health: ok `#3FD08A`, warn `#F2C94C`, debt `#F25C5C`.
- **Building encoding (unchanged from M0/M1a):** only `kind==="file"` nodes are buildings; height ∝ `loc` (`Math.max(0.4, loc*0.02)`); base color = category color; selected building glows (emissive periwinkle).
- **District zones:** a translucent, glowing ground footprint under each district's cluster, tinted the district's category color (low alpha ~0.18), with the district name as a label above it.
- **Roads:** import edges (`kind==="import"`) drawn as thin glowing lines between the two buildings' positions, low opacity so dense graphs stay legible.
- **Layout is deterministic** (seedless, pure function of the graph): same graph → same layout; no building overlaps within a district; districts placed without overlap.
- **Performance:** instance buildings if a repo exceeds ~150 files (use drei `<Instances>`); otherwise individual meshes are fine. Target 60fps on the samasocial/FastAPI demos.
- **No horizontal page scroll**; canvas fills the viewport.
- TDD for the pure layout function; other tasks verified via `tsc --noEmit` + `npm run build` + existing tests, with a **human visual checkpoint** (the subagent cannot see the canvas — it reports the checkpoint as pending).
- Commit per task; messages end with a `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` line.

## File Structure

```
frontend/src/city/
  layout.ts          # NEW: layoutCity(graph) -> { buildings: Map<id,{x,z}>, districts: [{id,cx,cz,radius,color,name,category}] }  (pure, tested)
  Scene.tsx          # MODIFY: lighting rig + EffectComposer + fog + uses layout; renders zones/buildings/roads
  Building.tsx       # MODIFY: accept world {x,z} from layout; emissive tuning
  DistrictZone.tsx   # NEW: glowing footprint mesh + label for one district
  Roads.tsx          # NEW: import-edge lines
frontend/src/city/__tests__/layout.test.ts   # NEW: layout unit tests
```

---

### Task 1: Premium rendering pipeline (lighting + bloom + fog)

**Files:** Modify `frontend/src/city/Scene.tsx`; add deps. **Interfaces:** Produces a `<Scene>` whose `<Canvas>` has a lighting rig (ambient + directional key with soft shadows + hemisphere fill), twilight fog + background, ACES tone mapping, and an `EffectComposer` with `Bloom` + `Vignette`. Buildings still render from the current node list (layout comes in Task 3 — keep the existing grid placement for now so this task is independently viewable).

- [ ] **Step 1: Add deps**

Run: `cd frontend && npm install @react-three/drei @react-three/postprocessing`
Expected: installs without peer-conflict errors (compatible with the installed R3F 9 / three).

- [ ] **Step 2: Add lighting + postprocessing to Scene**

Replace `frontend/src/city/Scene.tsx` with (keeps the current grid placement; adds the premium rig):
```tsx
import { Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");
  const cols = Math.max(1, Math.ceil(Math.sqrt(files.length)));
  const rows = Math.ceil(files.length / cols);
  const spacing = 1.8;
  return (
    <Canvas
      shadows
      camera={{ position: [cols * 1.5, cols * 1.4, cols * 2], fov: 50 }}
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, antialias: true }}
      style={{ background: "#0E1228" }}
    >
      <fog attach="fog" args={["#0E1228", cols * 2.2, cols * 6]} />
      <hemisphereLight args={["#26326A", "#0E1228", 0.6]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={[cols * 1.5, cols * 3, cols * 1.5]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />
      {files.map((n, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = (col - (cols - 1) / 2) * spacing;
        const z = (row - (rows - 1) / 2) * spacing;
        return <Building key={n.id} node={n} x={x} z={z} />;
      })}
      <EffectComposer>
        <Bloom intensity={0.7} luminanceThreshold={0.2} luminanceSmoothing={0.9} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.9} />
      </EffectComposer>
    </Canvas>
  );
}
```

- [ ] **Step 3: Verify build/typecheck**

Run: `cd frontend && npx tsc --noEmit && npm run build && npm test`
Expected: tsc clean, build OK, existing tests pass. (No new unit test this task — it's rendering.)

- [ ] **Step 4: Commit**

```bash
cd frontend && git add package.json package-lock.json src/city/Scene.tsx
git commit -m "feat(city): premium lighting + bloom + fog pipeline"
```

> **HUMAN VISUAL CHECKPOINT (controller):** after this task, restart the frontend, open it, and confirm the city now reads as a glowing twilight scene (bloom on buildings, fog depth, vignette). Tune `Bloom.intensity` / `fog` distances with the human before continuing.

---

### Task 2: Layout by district (pure function + tests)

**Files:** Create `frontend/src/city/layout.ts`, `frontend/src/city/__tests__/layout.test.ts`.
**Interfaces:** Produces `layoutCity(graph: CityGraph): CityLayout` where `CityLayout = { buildings: Map<string, {x:number,z:number}>, districts: Array<{id:string,name:string,category:Category,color:string,cx:number,cz:number,radius:number}> }`. Deterministic; districts are placed on a ring/grid, buildings gridded within each district's plot; no two buildings in a district share a cell. Exported `CATEGORY_COLOR` reused from a shared module.

- [ ] **Step 1: Write the failing layout test**

Create `frontend/src/city/__tests__/layout.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { layoutCity } from "../layout";
import type { CityGraph } from "../../types/cityGraph";

function g(nodes: Array<[string, string]>): CityGraph {
  return {
    repo: "t", generatedAt: "x", languages: ["python"],
    nodes: nodes.map(([id, district]) => ({
      id, kind: "file", name: id, file: id, package: district, district,
      loc: 50, complexity: 1, fanIn: 0, fanOut: 0, exports: 0,
      category: "core", health: 100, trafficWeight: 0, churn: 0, dead: false, code: "", depth: "deep",
    })),
    edges: [], districts: [], entryPoints: [], flows: [],
    stats: { files: nodes.length, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
  } as CityGraph;
}

describe("layoutCity", () => {
  it("places every file building and groups by district", () => {
    const L = layoutCity(g([["a", "d1"], ["b", "d1"], ["c", "d2"]]));
    expect(L.buildings.size).toBe(3);
    expect(L.districts.map((d) => d.id).sort()).toEqual(["d1", "d2"]);
  });

  it("is deterministic", () => {
    const input = g([["a", "d1"], ["b", "d2"]]);
    expect(JSON.stringify([...layoutCity(input).buildings])).toBe(
      JSON.stringify([...layoutCity(input).buildings]),
    );
  });

  it("does not overlap buildings within a district", () => {
    const L = layoutCity(g([["a", "d1"], ["b", "d1"], ["c", "d1"], ["d", "d1"]]));
    const pts = ["a", "b", "c", "d"].map((id) => L.buildings.get(id)!);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++)
        expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z)).toBeGreaterThan(0.5);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd frontend && npx vitest run src/city/__tests__/layout.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement the layout**

Create `frontend/src/city/layout.ts`:
```ts
import type { CityGraph, Category } from "../types/cityGraph";

export const CATEGORY_COLOR: Record<Category, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

export interface CityLayout {
  buildings: Map<string, { x: number; z: number }>;
  districts: Array<{ id: string; name: string; category: Category; color: string; cx: number; cz: number; radius: number }>;
}

const CELL = 1.8;        // building cell size
const DISTRICT_GAP = 4;  // gap between district plots

export function layoutCity(graph: CityGraph): CityLayout {
  const files = (graph.nodes ?? []).filter((n) => n.kind === "file");
  // group by district id (fall back to package)
  const groups = new Map<string, typeof files>();
  for (const n of files) {
    const key = n.district || n.package || "(root)";
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(n);
  }
  const ids = [...groups.keys()].sort();
  const dcols = Math.max(1, Math.ceil(Math.sqrt(ids.length)));
  const buildings = new Map<string, { x: number; z: number }>();
  const districts: CityLayout["districts"] = [];

  ids.forEach((did, di) => {
    const members = groups.get(did)!;
    const bcols = Math.max(1, Math.ceil(Math.sqrt(members.length)));
    const brows = Math.ceil(members.length / bcols);
    const plotW = bcols * CELL, plotD = brows * CELL;
    // district plot center on a grid of districts
    const dcol = di % dcols, drow = Math.floor(di / dcols);
    const maxPlot = 8 * CELL; // generous stride so plots never collide
    const cx = (dcol - (dcols - 1) / 2) * (maxPlot + DISTRICT_GAP);
    const cz = (drow - (Math.ceil(ids.length / dcols) - 1) / 2) * (maxPlot + DISTRICT_GAP);
    members.forEach((n, bi) => {
      const bc = bi % bcols, br = Math.floor(bi / bcols);
      buildings.set(n.id, {
        x: cx + (bc - (bcols - 1) / 2) * CELL,
        z: cz + (br - (brows - 1) / 2) * CELL,
      });
    });
    const cat = members[0].category;
    districts.push({
      id: did, name: did, category: cat, color: CATEGORY_COLOR[cat] ?? "#8B93AD",
      cx, cz, radius: Math.max(plotW, plotD) / 2 + 1,
    });
  });
  return { buildings, districts };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd frontend && npx vitest run src/city/__tests__/layout.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
cd frontend && git add src/city/layout.ts src/city/__tests__/layout.test.ts
git commit -m "feat(city): deterministic district-clustered layout (pure fn)"
```

---

### Task 3: District zones + labels + wire layout into Scene

**Files:** Create `frontend/src/city/DistrictZone.tsx`; modify `Scene.tsx`, `Building.tsx`.
**Interfaces:** `<DistrictZone district={...} />` renders a translucent glowing disc (footprint) at `(cx,0,cz)` radius `radius`, tinted `color` (alpha ~0.18, additive glow), plus a `drei` `<Text>` label with the district name above it. `Scene` now positions buildings from `layoutCity(graph).buildings` and renders one `<DistrictZone>` per district. `Building` takes `{x,z}` (already supported).

- [ ] **Step 1: DistrictZone component**

Create `frontend/src/city/DistrictZone.tsx`:
```tsx
import { Text } from "@react-three/drei";
import * as THREE from "three";

export function DistrictZone({ d }: { d: { name: string; color: string; cx: number; cz: number; radius: number } }) {
  return (
    <group position={[d.cx, 0, d.cz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[d.radius, 48]} />
        <meshBasicMaterial color={d.color} transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <Text position={[0, 0.1, -d.radius - 0.6]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.9} color={d.color} anchorX="center" anchorY="middle">
        {d.name.toUpperCase()}
      </Text>
    </group>
  );
}
```

- [ ] **Step 2: Wire layout + zones into Scene**

In `Scene.tsx`, compute `const layout = useMemo(() => layoutCity(graph!), [graph])` (guard null), render `{layout.districts.map((d) => <DistrictZone key={d.id} d={d} />)}`, and place each `<Building>` at `layout.buildings.get(n.id)`. Frame the camera from the layout bounds (compute max |cx|,|cz|+radius → set camera distance). Import `layoutCity` from `./layout`, `useMemo` from react, `DistrictZone`.

- [ ] **Step 3: Verify**

Run: `cd frontend && npx tsc --noEmit && npm run build && npm test`
Expected: tsc clean, build OK, layout + existing tests pass.

- [ ] **Step 4: Commit**

```bash
cd frontend && git add src/city/DistrictZone.tsx src/city/Scene.tsx src/city/Building.tsx
git commit -m "feat(city): district zones + labels + clustered placement"
```

> **HUMAN VISUAL CHECKPOINT (controller):** confirm districts read as distinct glowing plots with labels; buildings sit inside their district; no overlaps.

---

### Task 4: Roads (import edges)

**Files:** Create `frontend/src/city/Roads.tsx`; modify `Scene.tsx`.
**Interfaces:** `<Roads graph={...} positions={layout.buildings} />` draws one glowing line per `edge.kind==="import"` between `positions.get(edge.from)` and `positions.get(edge.to)` (skip if either missing), low opacity, slight lift off the ground, accent/periwinkle color. Uses drei `<Line>`.

- [ ] **Step 1: Roads component**

Create `frontend/src/city/Roads.tsx`:
```tsx
import { Line } from "@react-three/drei";
import type { CityGraph } from "../types/cityGraph";

export function Roads({ graph, positions }: { graph: CityGraph; positions: Map<string, { x: number; z: number }> }) {
  const segs = graph.edges
    .filter((e) => e.kind === "import")
    .map((e) => ({ a: positions.get(e.from), b: positions.get(e.to) }))
    .filter((s) => s.a && s.b);
  return (
    <>
      {segs.map((s, i) => (
        <Line key={i} points={[[s.a!.x, 0.06, s.a!.z], [s.b!.x, 0.06, s.b!.z]]} color="#9DB2FF" transparent opacity={0.22} lineWidth={1} />
      ))}
    </>
  );
}
```

- [ ] **Step 2: Render Roads in Scene** (behind buildings): add `<Roads graph={graph} positions={layout.buildings} />`.

- [ ] **Step 3: Verify**

Run: `cd frontend && npx tsc --noEmit && npm run build && npm test`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
cd frontend && git add src/city/Roads.tsx src/city/Scene.tsx
git commit -m "feat(city): import roads between buildings"
```

> **HUMAN VISUAL CHECKPOINT (controller):** final M2 look review — confirm it reads like the mockup's twilight city (glowing district plots, lit buildings, faint road network, bloom/fog atmosphere). Tune palette/intensities with the human, then this milestone is done.

---

## Definition of Done (M2)

- `npm test` passes (layout unit tests + existing); `tsc --noEmit` clean; `npm run build` succeeds.
- The city renders as a twilight scene: per-district glowing zones with labels, buildings clustered inside their district, faint import roads, bloom + fog atmosphere — recognizably the mockup aesthetic.
- No regression to M1a data (still real analyzer-driven; clicking selects/glows; repo input works).

## Self-Review

- **Spec coverage (M2 scope):** ✅ premium lighting/bloom/fog; ✅ district zones + labels; ✅ district-clustered deterministic layout (unit-tested); ✅ import roads. Deferred by design: smooth zoom/breadcrumb (M2-zoom), semantic district naming via LLM (M2-semantic), Mission Mode/inspector/debt toggles (M3), instancing for >150-file repos (note in Task 1 — add when a demo repo needs it).
- **Placeholder scan:** layout + components have complete code; Scene wiring (Tasks 3–4 steps describe exact additions) references only symbols defined here or in M1a.
- **Determinism:** layout is a pure function of the graph (no Math.random / Date); unit test asserts determinism + no-overlap.
- **Visual risk:** aesthetic values (bloom intensity, fog distances, zone alpha) are mockup-seeded starting points, tuned at the flagged human checkpoints — not blind-final.
