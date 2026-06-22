# Code City — Design Spec (v1)

**Date:** 2026-06-22
**Status:** Approved design, pre-implementation
**Author:** Dhruv (drooph0904) with Claude

---

## 1. Vision & differentiation

Code City turns a software repository into an explorable 3D city. But the city is the *interface*, not the point. The point is **behavior**: making it intuitive to see how a system works, where it hurts, and how data travels through it.

**The wedge — behavior, not structure.** Every existing repo visualizer answers *"where is this file and what imports it?"* — they render **structure** (a prettier file tree or dependency graph): GitHub's repo-visualizer (bubbles), Gource (commit history), Sourcetrail/Madge (dep graphs), and even the academic 3D-city tools CodeCity/CodeCharta (buildings sized by metrics). Code City instead answers questions structure tools can't:

- *What happens when a user logs in?* → **Mission Mode** lights the path and runs traffic down it.
- *What breaks if I touch this file?* → blast-radius highlight (future).
- *Where is technical debt accumulating?* → heat + the tallest "god building."
- *How does data travel through the RAG pipeline?* → watch it flow as traffic.

**The moat:** *"follow the data"* — a request travelling through the city as moving traffic — plus **semantic districts** (grouped by meaning, not folders). No mainstream tool does live data-flow-as-traffic.

**One-line positioning:** *"Other tools show you the map of a codebase. Code City shows you the live traffic — how the system behaves and where it hurts."*

---

## 2. Goal & non-goals

**Goal:** A **portfolio / demo showpiece** — one genuinely stunning, interactive Code City that lands the "follow the data" gasp moment on a few curated repos. Optimize for visual wow + the behavioral "aha," not for scale or enterprise hosting.

**Non-goals for v1 (explicitly deferred):**
- Live runtime traffic / OpenTelemetry (v1 traffic is static, from the call graph).
- Git time-machine / history playback.
- Multiplayer / shared sessions.
- Full heat-map data sources (test coverage, bug counts, open issues). *(Git churn IS in v1; the others are deferred.)*
- 100k-file / monorepo scale and the perf machinery it needs.
- Team/ownership mode.

These are real future phases, not part of the v1 build.

---

## 3. Core metaphor

| Code | City |
|---|---|
| Repository | City |
| Feature area (semantic) | District |
| File | Building |
| Class | Floor |
| Function | Room |
| Import | Road |
| Function call | Street / flow segment |
| Entry point (CLI command, API route, `__main__`) | **Portal / highway into the city** |
| Lines of code | Building height |
| #functions / #classes | Building width |
| Category / health | Building color |
| Call-graph hot path | Traffic density |
| Unused file (zero fan-in) | Derelict / abandoned building |
| Change frequency (git churn) | Heat |

---

## 4. Architecture

Two processes, clean split (evolves the recovered `repo-visualizer` prototype):

**① Analyzer + API (Python + tree-sitter).** Clones/reads a repo, parses it with tree-sitter, and emits one **City Graph JSON** (the source of truth). Served by **FastAPI** with:
- `POST /api/analyze {repo}` → City Graph (clones GitHub `owner/name` / URL, or reads a local path).
- `POST /api/llm/label` → server-side district naming (keeps the OpenAI key out of the browser).

**② Frontend (React + TypeScript + React Three Fiber).** Vite app. Fetches the City Graph via TanStack Query, builds the city in R3F, holds interaction state in Zustand. The browser only renders + lays out; all code intelligence lives in the analyzer.

**Layout is computed client-side** (deterministic, seeded): districts placed to minimize road crossings; buildings gridded within districts. Keeps the analyzer pure-data and lets us tune the look live.

---

## 5. The City Graph contract (the spine)

Both sides agree on this schema (TypeScript types ⇄ Python pydantic models):

```jsonc
{
  "repo": "owner/name", "generatedAt": "ISO-8601", "languages": ["python","typescript"],
  "nodes": [{
    "id": "app/rag/retriever.py::retrieve",
    "kind": "file | class | function",
    "name": "retrieve", "file": "app/rag/retriever.py", "package": "app/rag",
    "district": "rag",
    "loc": 24, "complexity": 4, "fanIn": 2, "fanOut": 3, "exports": 2,
    "category": "ai | infra | api | frontend | data | core",
    "health": 0-100, "trafficWeight": 0.0-1.0, "churn": 0.0-1.0, "dead": false,
    "code": "def retrieve(...): ...",
    "depth": "deep | structural"      // language-tier this node came from
  }],
  "edges": [{ "from": "...", "to": "...", "kind": "import | call", "weight": 1 }],
  "districts": [{ "id": "rag", "name": "RAG Pipeline", "category": "ai", "members": ["fileId"], "color": "#B388FF" }],
  "entryPoints": [{ "id": "POST /api/chat", "label": "POST /api/chat", "kind": "route | command | main", "node": "...::chat" }],
  "flows": [{ "id": "chat", "name": "Chat request", "entryPoint": "POST /api/chat", "path": ["nodeId", "..."] }],
  "stats": { "files": 49, "functions": 126, "edges": 171, "loc": 1702, "entryPoints": 11 }
}
```

---

## 6. Analyzer design (tree-sitter)

Replaces the prototype's Python-`ast` core with **tree-sitter** (Python backend via `py-tree-sitter` + bundled grammars), structured as **per-language adapters** behind one interface so adding a language is incremental.

**Language tiers:**
- **Deep — Python + TypeScript/JavaScript:** files→buildings, classes→floors, functions→rooms, imports→roads, calls→flow edges, entry-point detection, metrics. Enables full Mission Mode.
- **Structural — any other tree-sitter language** (Go, Rust, Java, C#, …): buildings + floors/rooms + file-level import roads. Lighter call-graph/data-flow. A repo in any language still renders a real city.

**Source focus (firm requirement, learned from testing on FastAPI/Flask):** by default **ignore tests, docs, examples, vendored deps, build output, and virtualenvs** — they inflate and clutter the city (FastAPI's 1,129 files are mostly `docs_src/` snippets). Provide a toggle to include them. Smart root/package detection (`src/<pkg>`, top-level package dir).

**Derived data:**
- **Metrics:** complexity, fanIn/fanOut (from edges), composite `health`, `trafficWeight` (call-graph hot paths).
- **Dead-code detection:** nodes with zero fan-in that aren't entry points (and aren't public exports) are flagged `dead` → rendered as derelict buildings. Answers *"find dead code."*
- **Git churn:** commits-per-file over a window (`git log --numstat`) → `churn` (0–1), powering the churn-heat overlay and answering *"where is debt accumulating / what's growing fastest."* Also the foundation for the future Time Machine.
- **Category tagging:** classify each file via imports + names — e.g. `openai`/`langchain` → `ai`; `fastapi`/`flask`/route decorators → `api`; `docker`/`terraform`/yaml → `infra`; React/JSX → `frontend`; ORM/db → `data`.
- **Districts:** Louvain community detection on the import+call graph → structural clusters; then a single cached **LLM-naming pass** (OpenAI) labels each cluster ("Authentication", "RAG Pipeline") and reassigns obvious cross-folder members by meaning.
- **Entry points & flows:** detect CLI commands (click/typer/argparse), API routes (FastAPI/Flask/Express decorators), and `__main__` guards. Each becomes a **portal** and seeds a **flow** (a traced call path) for Mission Mode.

---

## 7. Frontend design

**Module boundaries** (each single-purpose, testable):
- `api/` — fetch + City Graph types (generated from the shared schema)
- `store/` — Zustand: selection, camera target, zoom level, active district, mode toggles, current flow
- `city/` — R3F scene components: `<City> <District> <Building> <Roads> <Traffic> <Portals> <Lighting> <PostFX>`
- `layout/` — pure placement functions (district packing, building grids, road routing)
- `interaction/` — camera controller, zoom-level manager, search-fly-to, Mission Mode controller
- `ui/` — shadcn panels: left (search/layers/filters), right (inspector), bottom dock (route/flow chips + Mission toggle), breadcrumb, legend

**3D experience:** full immersive **free-camera fly-through** from v1 (the manifesto's "2D-first" note was considered and overridden). Premium lighting, bloom, soft shadows, fog, day/night, atmospheric depth — via `@react-three/drei` + `@react-three/postprocessing`. Buildings instanced for performance.

**Zoom levels (Google-Maps-style, smooth camera, no reloads):**
- **L1 City** — all districts
- **L2 District** — fly into a district, see its buildings
- **L3 Building** — fly to a building
- **L4 Floors/Rooms** — inspector shows classes (floors) → functions (rooms)
- **L5 Code** — source peek
A breadcrumb (`City › District › file.py`) navigates back up.

**Mission Mode (the gasp moment):** pick a route/flow → the city darkens, the flow's **portal flares**, the path illuminates, and **static traffic** (call-graph-weighted) streams along it while the inspector walks the stops. Demonstrated on samasocial's real `POST /api/chat` pipeline: `chat → condense_query → retrieve → embed → rerank → generate → cite → save`.

**Roads & coupling:** roads connect the actual files that import/call each other (**building→building**), thickness ∝ number of imports, so coupling is visible at a glance. Selecting a building highlights its own in/out roads. At the zoomed-out city level, dense building roads may bundle into district-level "highways" for legibility (a level-of-detail optimization); zooming into a district reveals the individual building roads. Entry-point portals connect to the **exact file** that handles the route/command, not the district.

**Other v1 features:** building inspector (metrics, in/out deps, floors/rooms, code peek); **tech-debt toggle** (recolor by health/complexity — the tallest "god building" turns red); **dead-code → derelict buildings** (zero-fan-in files render cracked/abandoned); **churn-heat overlay** (recolor by change frequency); search-fly-to; ambient traffic so the city feels alive.

---

## 8. Visual system

- **Ground:** deep twilight indigo (`#0E1228`) with an atmospheric fog gradient to the horizon — a city at dusk, not a flat dark dashboard.
- **Category colors (functional):** AI `#B388FF` · API `#F2A93B` · Frontend `#35D0E8` · Data `#3FD08A` · Infra `#4D8DF0` · Core `#8B93AD`.
- **Health:** ok `#3FD08A` · warning `#F2C94C` · debt `#F25C5C`.
- **Chrome:** quiet glass HUD panels with a periwinkle-moonlight accent (`#9DB2FF`) — Apple Maps / Arc / Linear influence. The city carries the color; the UI stays calm.
- **Type:** geometric sans for UI; **monospace** for all data, file names, and code (subject-true to "code").

Reference mockup (concept, mocked data, CSS/Canvas — not the real R3F build): the Code City artifact iterated during design.

---

## 9. Tech stack

**Frontend:** React · TypeScript · Vite · React Three Fiber · three.js · @react-three/drei · @react-three/postprocessing · Zustand · TanStack Query · Tailwind CSS · shadcn/ui · Framer Motion.
**Backend / analyzer:** Python · FastAPI · tree-sitter (`py-tree-sitter` + grammar bundle) · networkx (Louvain community detection) · OpenAI (district naming).

---

## 10. Milestones

- **M0 · Skeleton & contract** — Vite + React + TS + R3F scaffold; City Graph schema (TS types ⇄ pydantic); FastAPI `/api/analyze`; render a hardcoded 3-box city end-to-end.
- **M1 · Tree-sitter analyzer** — Python adapter (port prototype logic) + TS/JS adapter + structural fallback; ignore tests/docs/examples; metrics + categories → emit City Graph. Verified on samasocial, a JS/TS repo, and FastAPI (scoped).
- **M2 · City + navigation** — layout (community-detection districts + LLM naming + building placement + import roads); R3F render (encodings, instancing, bloom, soft shadows, fog, day/night); 5-level zoom + breadcrumb; search-fly-to.
- **M3 · Mission Mode + inspector + debt** — entry-point detection → portals + flows; darken-and-illuminate + static traffic; building inspector (floors/rooms/code); tech-debt toggle.
- **M4 · Polish & demos** — shadcn/Framer panel polish; perf pass (LOD/instancing, target 60fps); curated demo presets; empty/error states.

---

## 11. Testing strategy

- **Analyzer:** per-adapter unit tests (fixture snippet → expected nodes/edges); golden City-Graph snapshots for samasocial + FastAPI; assert tests/docs are excluded by default; assert dead-code/orphan detection on a fixture; assert churn is read from git history.
- **Layout:** pure functions → deterministic tests (same repo → same layout; no building overlaps; correct district assignment).
- **Frontend:** component tests (inspector, panels); Zustand state-transition tests for zoom / search / Mission Mode.
- **E2E + perf:** load repo → city renders → click building → inspector → Mission flow lights up; FPS check on the large repo (target 60fps).

---

## 12. Demo targets

- **samasocial-learning-assistant** (Python, RAG web service) — the hero: shows the RAG district + API highways + the real `POST /api/chat` data flow.
- **A large public repo** (Python and/or JS/TS) for breadth/scale — e.g. FastAPI scoped to its package.
- Any-tech-stack repos render via the structural tier.

---

## 13. Future phases (post-v1)

Runtime traffic (OpenTelemetry) → git time-machine → full heat-map data (coverage/bugs/issues) → blast-radius "what breaks if" → AI copilot (natural-language navigation) → team/ownership mode → multiplayer → 100k-file scale.

---

## 14. Risks & open questions

- **Cross-language call resolution** is the hardest analyzer piece; deep tier is intentionally limited to Python + TS/JS to keep it tractable.
- **District quality** depends on community detection + LLM naming; needs tuning on real repos (fallback to folder-based grouping if a cluster is incoherent).
- **Performance** of the immersive 3D on larger repos — instancing + LOD in M4; if a repo is huge, cap visible detail and surface a notice rather than silently truncating.
- **LLM dependency** for district names — cache aggressively; degrade to heuristic names if the key is absent.
