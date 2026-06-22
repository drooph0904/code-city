# Code City — M0: Skeleton & Contract — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a running end-to-end skeleton — a FastAPI backend that returns a hardcoded **City Graph** conforming to the shared schema, and a React + React-Three-Fiber frontend that fetches it and renders the nodes as 3D boxes.

**Architecture:** Two processes. `backend/` is a FastAPI app exposing `GET /health` and `POST /api/analyze` (M0 ignores the requested repo and returns a fixed sample graph). `frontend/` is a Vite + React + TypeScript app that fetches the graph and renders it in an R3F `<Canvas>`. The **City Graph JSON** is the contract both sides share; the pydantic models (`backend/app/schema.py`) and the TypeScript types (`frontend/src/types/cityGraph.ts`) must stay field-for-field identical.

**Tech Stack:** Python 3.11+, FastAPI, pydantic v2, uvicorn, pytest. Node 20+, Vite, React 18, TypeScript (strict), three, @react-three/fiber, zustand, vitest.

## Global Constraints

- **Python** 3.11+ (this machine has 3.13). **Node** 20+.
- Backend deps: `fastapi`, `uvicorn[standard]`, `pydantic>=2`, and for tests `pytest`, `httpx` (FastAPI `TestClient` needs it).
- Frontend deps: `react`, `react-dom`, `three`, `@react-three/fiber`, `zustand`; dev: `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `@types/three`, `@types/react`, `@types/react-dom`.
- TypeScript runs in **strict** mode.
- **City Graph contract — field names are verbatim and identical across pydantic and TS.** Node fields: `id, kind, name, file, package, district, loc, complexity, fanIn, fanOut, exports, category, health, trafficWeight, churn, dead, code, depth`. Edge fields: `from, to, kind, weight`. District: `id, name, category, members, color`. EntryPoint: `id, label, kind, node`. Flow: `id, name, entryPoint, path`. Stats: `files, functions, edges, loc, entryPoints`. CityGraph: `repo, generatedAt, languages, nodes, edges, districts, entryPoints, flows, stats`.
- Enums — `kind`: `file|class|function`; `category`: `ai|infra|api|frontend|data|core`; `depth`: `deep|structural`; edge `kind`: `import|call`; entryPoint `kind`: `route|command|main`.
- TDD where logic is testable; manual render verification is acceptable only for the 3D `<Canvas>` itself. Commit after every task.

## File Structure

```
code-city/
  backend/
    requirements.txt          # pinned deps
    app/__init__.py
    app/schema.py             # pydantic City Graph models (the contract)
    app/sample.py             # SAMPLE_CITY: a fixed 3-node City Graph for M0
    app/main.py               # FastAPI app: /health, POST /api/analyze
    tests/__init__.py
    tests/test_schema.py      # SAMPLE_CITY validates against the schema
    tests/test_api.py         # TestClient: /health + /api/analyze contract
  frontend/
    package.json, vite.config.ts, tsconfig.json   # from `npm create vite`
    src/types/cityGraph.ts    # TS types mirroring schema.py
    src/api/client.ts         # analyzeRepo(repo): Promise<CityGraph>
    src/store/useCity.ts      # zustand store: graph, load(repo), selectedId
    src/city/Building.tsx     # one 3D box for a node
    src/city/Scene.tsx        # <Canvas> + lights + buildings from graph
    src/App.tsx, src/main.tsx
    src/test/client.test.ts   # parseCityGraph round-trips the sample
    src/test/store.test.ts    # store.load populates graph
```

---

### Task 1: Backend scaffold + City Graph pydantic schema

**Files:**
- Create: `backend/requirements.txt`, `backend/app/__init__.py`, `backend/app/schema.py`, `backend/tests/__init__.py`
- Test: `backend/tests/test_schema.py`

**Interfaces:**
- Produces: pydantic models `Node, Edge, District, EntryPoint, Flow, Stats, CityGraph` in `backend/app/schema.py`. `Edge` exposes the JSON key `from` via a field aliased `src` (Python keyword) with `populate_by_name=True`. `CityGraph.model_validate(dict)` parses a graph; `.model_dump(by_alias=True)` serializes with `from`.

- [ ] **Step 1: Create the dependency file**

Create `backend/requirements.txt`:
```
fastapi>=0.110
uvicorn[standard]>=0.29
pydantic>=2.6
pytest>=8
httpx>=0.27
```

- [ ] **Step 2: Install backend deps into a venv**

Run:
```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```
Expected: installs without error; `.venv/bin/pytest --version` prints a version.

- [ ] **Step 3: Create the package marker**

Create empty `backend/app/__init__.py` and empty `backend/tests/__init__.py`.

- [ ] **Step 4: Write the failing schema test**

Create `backend/tests/test_schema.py`:
```python
from app.schema import CityGraph, Edge


def test_citygraph_parses_minimal():
    data = {
        "repo": "demo/repo", "generatedAt": "2026-06-22T00:00:00Z", "languages": ["python"],
        "nodes": [{
            "id": "a.py", "kind": "file", "name": "a.py", "file": "a.py", "package": "(root)",
            "district": "core", "loc": 10, "category": "core",
        }],
        "edges": [{"from": "a.py", "to": "b.py", "kind": "import"}],
        "districts": [{"id": "core", "name": "Core", "category": "core", "members": ["a.py"], "color": "#8B93AD"}],
        "entryPoints": [], "flows": [],
        "stats": {"files": 1, "functions": 0, "edges": 1, "loc": 10, "entryPoints": 0},
    }
    g = CityGraph.model_validate(data)
    assert g.nodes[0].loc == 10
    assert g.edges[0].src == "a.py"            # 'from' read via alias
    assert g.model_dump(by_alias=True)["edges"][0]["from"] == "a.py"


def test_edge_round_trips_from_key():
    e = Edge(**{"from": "x", "to": "y", "kind": "call"})
    assert e.model_dump(by_alias=True) == {"from": "x", "to": "y", "kind": "call", "weight": 1}
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `cd backend && .venv/bin/pytest tests/test_schema.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.schema'`.

- [ ] **Step 6: Write the schema**

Create `backend/app/schema.py`:
```python
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

Category = Literal["ai", "infra", "api", "frontend", "data", "core"]


class Node(BaseModel):
    id: str
    kind: Literal["file", "class", "function"]
    name: str
    file: str
    package: str
    district: str
    loc: int
    complexity: int = 0
    fanIn: int = 0
    fanOut: int = 0
    exports: int = 0
    category: Category
    health: int = 100
    trafficWeight: float = 0.0
    churn: float = 0.0
    dead: bool = False
    code: str = ""
    depth: Literal["deep", "structural"] = "deep"


class Edge(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    src: str = Field(alias="from")
    to: str
    kind: Literal["import", "call"]
    weight: int = 1


class District(BaseModel):
    id: str
    name: str
    category: Category
    members: list[str] = []
    color: str


class EntryPoint(BaseModel):
    id: str
    label: str
    kind: Literal["route", "command", "main"]
    node: str


class Flow(BaseModel):
    id: str
    name: str
    entryPoint: str
    path: list[str]


class Stats(BaseModel):
    files: int
    functions: int
    edges: int
    loc: int
    entryPoints: int


class CityGraph(BaseModel):
    repo: str
    generatedAt: str
    languages: list[str]
    nodes: list[Node]
    edges: list[Edge]
    districts: list[District]
    entryPoints: list[EntryPoint]
    flows: list[Flow]
    stats: Stats
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `cd backend && .venv/bin/pytest tests/test_schema.py -v`
Expected: PASS (2 passed).

- [ ] **Step 8: Commit**

```bash
cd backend && git add requirements.txt app/__init__.py app/schema.py tests/__init__.py tests/test_schema.py
git commit -m "feat(backend): City Graph pydantic schema"
```

---

### Task 2: Sample city + FastAPI endpoints

**Files:**
- Create: `backend/app/sample.py`, `backend/app/main.py`
- Test: `backend/tests/test_api.py`

**Interfaces:**
- Consumes: `CityGraph` and the models from Task 1.
- Produces: `SAMPLE_CITY: CityGraph` in `sample.py`. FastAPI `app` in `main.py` with `GET /health` → `{"status": "ok"}` and `POST /api/analyze` (body `{"repo": str}`, ignored in M0) → the `SAMPLE_CITY` as JSON (serialized with `by_alias=True` so edges use `from`). CORS allows all origins.

- [ ] **Step 1: Write the sample city**

Create `backend/app/sample.py`:
```python
from .schema import CityGraph

SAMPLE_CITY = CityGraph.model_validate({
    "repo": "demo/sample", "generatedAt": "2026-06-22T00:00:00Z", "languages": ["python"],
    "nodes": [
        {"id": "api/server.py", "kind": "file", "name": "server.py", "file": "api/server.py",
         "package": "api", "district": "api", "loc": 220, "fanOut": 2, "category": "api"},
        {"id": "core/db.py", "kind": "file", "name": "db.py", "file": "core/db.py",
         "package": "core", "district": "data", "loc": 90, "fanIn": 1, "category": "data"},
        {"id": "core/utils.py", "kind": "file", "name": "utils.py", "file": "core/utils.py",
         "package": "core", "district": "core", "loc": 40, "fanIn": 1, "category": "core"},
    ],
    "edges": [
        {"from": "api/server.py", "to": "core/db.py", "kind": "import"},
        {"from": "api/server.py", "to": "core/utils.py", "kind": "import"},
    ],
    "districts": [
        {"id": "api", "name": "API", "category": "api", "members": ["api/server.py"], "color": "#F2A93B"},
        {"id": "data", "name": "Data", "category": "data", "members": ["core/db.py"], "color": "#3FD08A"},
        {"id": "core", "name": "Core", "category": "core", "members": ["core/utils.py"], "color": "#8B93AD"},
    ],
    "entryPoints": [],
    "flows": [],
    "stats": {"files": 3, "functions": 0, "edges": 2, "loc": 350, "entryPoints": 0},
})
```

- [ ] **Step 2: Write the failing API test**

Create `backend/tests/test_api.py`:
```python
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_analyze_returns_valid_citygraph():
    r = client.post("/api/analyze", json={"repo": "anything/here"})
    assert r.status_code == 200
    body = r.json()
    assert body["repo"] == "demo/sample"
    assert len(body["nodes"]) == 3
    assert body["edges"][0]["from"] == "api/server.py"   # alias survives serialization
    assert body["stats"]["files"] == 3
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd backend && .venv/bin/pytest tests/test_api.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.main'`.

- [ ] **Step 4: Write the FastAPI app**

Create `backend/app/main.py`:
```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .sample import SAMPLE_CITY

app = FastAPI(title="Code City")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    repo: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/analyze")
def analyze(_: AnalyzeRequest):
    # M0: ignore the repo, return the fixed sample. M1 replaces this with the analyzer.
    return JSONResponse(SAMPLE_CITY.model_dump(by_alias=True))
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd backend && .venv/bin/pytest -v`
Expected: PASS (all tests in both files).

- [ ] **Step 6: Manually verify the server runs**

Run: `cd backend && .venv/bin/uvicorn app.main:app --port 8000 &` then `curl -s localhost:8000/health`
Expected: `{"status":"ok"}`. Stop the server with `kill %1`.

- [ ] **Step 7: Commit**

```bash
cd backend && git add app/sample.py app/main.py tests/test_api.py
git commit -m "feat(backend): /health and /api/analyze returning sample City Graph"
```

---

### Task 3: Frontend scaffold + TS types + API client

**Files:**
- Create (via scaffolder): `frontend/` (package.json, vite.config.ts, tsconfig.json, etc.)
- Create: `frontend/src/types/cityGraph.ts`, `frontend/src/api/client.ts`
- Test: `frontend/src/test/client.test.ts`

**Interfaces:**
- Produces: TS types in `cityGraph.ts` — `CityGraph, CityNode, CityEdge, District, EntryPoint, Flow, Stats` and the unions `Category, NodeKind, Depth`. `CityEdge` uses `from` and `to` (string). `client.ts` exports `analyzeRepo(repo: string): Promise<CityGraph>` (POSTs to `${API_BASE}/api/analyze`) and `parseCityGraph(json: unknown): CityGraph` (identity cast with a shape check on `repo`/`nodes`).

- [ ] **Step 1: Scaffold the Vite React-TS app**

Run:
```bash
cd code-city && npm create vite@latest frontend -- --template react-ts
cd frontend && npm install
npm install three @react-three/fiber zustand
npm install -D vitest @types/three
```
Expected: `frontend/` created; installs succeed; `npx vitest --version` prints a version.

- [ ] **Step 2: Add the test script and jsdom-free vitest config**

Modify `frontend/package.json` — add to `"scripts"`: `"test": "vitest run"`.
Modify `frontend/vite.config.ts` to:
```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: { environment: "node" },
});
```
(If TS complains about `test`, add `/// <reference types="vitest" />` as the first line.)

- [ ] **Step 3: Write the TS contract types**

Create `frontend/src/types/cityGraph.ts`:
```ts
export type Category = "ai" | "infra" | "api" | "frontend" | "data" | "core";
export type NodeKind = "file" | "class" | "function";
export type Depth = "deep" | "structural";

export interface CityNode {
  id: string; kind: NodeKind; name: string; file: string; package: string; district: string;
  loc: number; complexity: number; fanIn: number; fanOut: number; exports: number;
  category: Category; health: number; trafficWeight: number; churn: number; dead: boolean;
  code: string; depth: Depth;
}
export interface CityEdge { from: string; to: string; kind: "import" | "call"; weight: number; }
export interface District { id: string; name: string; category: Category; members: string[]; color: string; }
export interface EntryPoint { id: string; label: string; kind: "route" | "command" | "main"; node: string; }
export interface Flow { id: string; name: string; entryPoint: string; path: string[]; }
export interface Stats { files: number; functions: number; edges: number; loc: number; entryPoints: number; }
export interface CityGraph {
  repo: string; generatedAt: string; languages: string[];
  nodes: CityNode[]; edges: CityEdge[]; districts: District[];
  entryPoints: EntryPoint[]; flows: Flow[]; stats: Stats;
}
```

- [ ] **Step 4: Write the failing client test**

Create `frontend/src/test/client.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { parseCityGraph } from "../api/client";

describe("parseCityGraph", () => {
  it("accepts a well-formed graph", () => {
    const g = parseCityGraph({
      repo: "demo/sample", generatedAt: "x", languages: ["python"],
      nodes: [], edges: [], districts: [], entryPoints: [], flows: [],
      stats: { files: 0, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
    });
    expect(g.repo).toBe("demo/sample");
  });

  it("rejects a non-graph", () => {
    expect(() => parseCityGraph({ foo: 1 })).toThrow();
  });
});
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `cd frontend && npx vitest run src/test/client.test.ts`
Expected: FAIL — cannot resolve `../api/client`.

- [ ] **Step 6: Write the client**

Create `frontend/src/api/client.ts`:
```ts
import type { CityGraph } from "../types/cityGraph";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000";

export function parseCityGraph(json: unknown): CityGraph {
  if (
    typeof json !== "object" || json === null ||
    typeof (json as Record<string, unknown>).repo !== "string" ||
    !Array.isArray((json as Record<string, unknown>).nodes)
  ) {
    throw new Error("Not a City Graph: missing repo/nodes");
  }
  return json as CityGraph;
}

export async function analyzeRepo(repo: string): Promise<CityGraph> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo }),
  });
  if (!res.ok) throw new Error(`analyze failed: HTTP ${res.status}`);
  return parseCityGraph(await res.json());
}
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `cd frontend && npx vitest run src/test/client.test.ts`
Expected: PASS (2 passed).

- [ ] **Step 8: Commit**

```bash
cd frontend && git add package.json package-lock.json vite.config.ts src/types/cityGraph.ts src/api/client.ts src/test/client.test.ts
git commit -m "feat(frontend): scaffold + City Graph types + analyze client"
```

---

### Task 4: Zustand store

**Files:**
- Create: `frontend/src/store/useCity.ts`
- Test: `frontend/src/test/store.test.ts`

**Interfaces:**
- Consumes: `analyzeRepo` from Task 3, `CityGraph` type.
- Produces: `useCity` zustand hook with state `{ graph: CityGraph | null; loading: boolean; error: string | null; selectedId: string | null }` and actions `load(repo: string): Promise<void>` and `select(id: string | null): void`. `load` sets `loading`, calls `analyzeRepo`, stores `graph`, clears `loading`; on throw stores `error`.

- [ ] **Step 1: Write the failing store test**

Create `frontend/src/test/store.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../api/client", () => ({
  analyzeRepo: vi.fn(async () => ({
    repo: "demo/sample", generatedAt: "x", languages: ["python"],
    nodes: [], edges: [], districts: [], entryPoints: [], flows: [],
    stats: { files: 0, functions: 0, edges: 0, loc: 0, entryPoints: 0 },
  })),
}));

import { useCity } from "../store/useCity";

beforeEach(() => useCity.setState({ graph: null, loading: false, error: null, selectedId: null }));

describe("useCity", () => {
  it("load() populates the graph", async () => {
    await useCity.getState().load("demo/sample");
    const s = useCity.getState();
    expect(s.graph?.repo).toBe("demo/sample");
    expect(s.loading).toBe(false);
  });

  it("select() sets selectedId", () => {
    useCity.getState().select("api/server.py");
    expect(useCity.getState().selectedId).toBe("api/server.py");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npx vitest run src/test/store.test.ts`
Expected: FAIL — cannot resolve `../store/useCity`.

- [ ] **Step 3: Write the store**

Create `frontend/src/store/useCity.ts`:
```ts
import { create } from "zustand";
import type { CityGraph } from "../types/cityGraph";
import { analyzeRepo } from "../api/client";

interface CityState {
  graph: CityGraph | null;
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  load: (repo: string) => Promise<void>;
  select: (id: string | null) => void;
}

export const useCity = create<CityState>((set) => ({
  graph: null,
  loading: false,
  error: null,
  selectedId: null,
  load: async (repo) => {
    set({ loading: true, error: null });
    try {
      const graph = await analyzeRepo(repo);
      set({ graph, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },
  select: (id) => set({ selectedId: id }),
}));
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd frontend && npx vitest run src/test/store.test.ts`
Expected: PASS (2 passed).

- [ ] **Step 5: Commit**

```bash
cd frontend && git add src/store/useCity.ts src/test/store.test.ts
git commit -m "feat(frontend): zustand city store with load/select"
```

---

### Task 5: R3F scene renders nodes as boxes (end-to-end)

**Files:**
- Create: `frontend/src/city/Building.tsx`, `frontend/src/city/Scene.tsx`
- Modify: `frontend/src/App.tsx`, `frontend/src/main.tsx`

**Interfaces:**
- Consumes: `useCity` store, `CityNode` type.
- Produces: `<Scene />` (default export) renders an R3F `<Canvas>` with lighting, `OrbitControls`-free default camera, and one `<Building node={n} />` per `graph.nodes`, laid out on a row by index. `<Building>` renders a `<mesh>` box whose height scales with `node.loc` and color is a fixed per-category map. This task's verification is a **manual render check** (3D canvas isn't unit-tested).

- [ ] **Step 1: Write the Building component**

Create `frontend/src/city/Building.tsx`:
```tsx
import type { CityNode } from "../types/cityGraph";
import { useCity } from "../store/useCity";

const CATEGORY_COLOR: Record<string, string> = {
  ai: "#B388FF", infra: "#4D8DF0", api: "#F2A93B",
  frontend: "#35D0E8", data: "#3FD08A", core: "#8B93AD",
};

export function Building({ node, x }: { node: CityNode; x: number }) {
  const select = useCity((s) => s.select);
  const selected = useCity((s) => s.selectedId === node.id);
  const height = Math.max(0.4, node.loc * 0.02);
  return (
    <mesh
      position={[x, height / 2, 0]}
      onClick={(e) => { e.stopPropagation(); select(node.id); }}
    >
      <boxGeometry args={[1, height, 1]} />
      <meshStandardMaterial
        color={CATEGORY_COLOR[node.category] ?? "#8B93AD"}
        emissive={selected ? "#C7D2FF" : "#000000"}
        emissiveIntensity={selected ? 0.6 : 0}
      />
    </mesh>
  );
}
```

- [ ] **Step 2: Write the Scene component**

Create `frontend/src/city/Scene.tsx`:
```tsx
import { Canvas } from "@react-three/fiber";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const nodes = graph?.nodes ?? [];
  return (
    <Canvas camera={{ position: [4, 4, 8], fov: 50 }} style={{ background: "#0E1228" }}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={1.2} />
      {nodes.map((n, i) => (
        <Building key={n.id} node={n} x={i * 1.6 - (nodes.length - 1) * 0.8} />
      ))}
    </Canvas>
  );
}
```

- [ ] **Step 3: Wire App to load on mount**

Replace `frontend/src/App.tsx` with:
```tsx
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
```

- [ ] **Step 4: Ensure main.tsx renders App without default styles fighting the canvas**

Replace `frontend/src/main.tsx` with:
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```
Delete `frontend/src/App.css` and `frontend/src/index.css` imports if present (remove the `import "./index.css"` / `import "./App.css"` lines wherever they appear).

- [ ] **Step 5: Run both servers and verify the render manually**

Run (two terminals):
```bash
cd backend && .venv/bin/uvicorn app.main:app --port 8000
cd frontend && npm run dev
```
Open the printed Vite URL (e.g. http://localhost:5173).
Expected: a dark canvas with **three boxes** of different heights/colors (amber, green, grey). Clicking a box makes it glow. No console errors.

- [ ] **Step 6: Run the full frontend test suite**

Run: `cd frontend && npm test`
Expected: PASS (client + store tests).

- [ ] **Step 7: Commit**

```bash
cd frontend && git add src/city/Building.tsx src/city/Scene.tsx src/App.tsx src/main.tsx
git commit -m "feat(frontend): R3F scene renders City Graph nodes as boxes"
```

---

## Definition of Done (M0)

- `cd backend && .venv/bin/pytest` → all pass.
- `cd frontend && npm test` → all pass.
- Both servers run; the browser shows 3 colored boxes from the backend's sample graph; clicking selects (glows).
- The City Graph schema (pydantic) and TS types are field-identical (the contract is locked for M1 to fill with a real analyzer).

## Self-Review

- **Spec coverage (M0 scope):** ✅ City Graph contract (schema.py + cityGraph.ts), ✅ FastAPI `/api/analyze`, ✅ React+R3F render, ✅ hardcoded 3-box city end-to-end. (Analyzer, layout, districts, zoom, Mission Mode, etc. are M1–M4, by design.)
- **Placeholder scan:** none — every step has full code/commands.
- **Type consistency:** `Edge` JSON key `from` ↔ pydantic alias `src` ↔ TS `from` verified in tests; field names match the Global Constraints list across `schema.py`, `sample.py`, `cityGraph.ts`, store, and components; category color keys match the `Category` union.
