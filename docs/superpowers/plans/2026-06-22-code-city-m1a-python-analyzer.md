# Code City — M1a: Python Analyzer → Real City Graph — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hardcoded `SAMPLE_CITY` with a real analyzer so `POST /api/analyze {repo}` parses an actual Python repository and returns a real City Graph — turning the 3-bar skeleton into a cityscape of real file-buildings.

**Architecture:** Reuse the *proven* `ast`-based analyzer from `~/development/repo-visualizer/analyze.py` (stdlib-only, already computes complexity, imports, calls, git churn, and entry-point detection) as a backend module. A new mapping layer converts its output to the City Graph contract, computing the fields it doesn't (fan-in, dead-code, category, health, normalized traffic/churn). The endpoint resolves a repo (GitHub `owner/name` clone or local path) and runs the analyzer. The city's **buildings are files** (`kind: "file"` nodes); classes/functions (floors/rooms) and semantic districts are later milestones — M1a assigns districts by package as a placeholder.

**Tech Stack:** Python 3.13, `ast` (stdlib), FastAPI, pydantic v2, pytest. Frontend: React + R3F (minor: repo input + grid layout). **No new backend dependencies.**

## Global Constraints

- **Reuse, don't rewrite:** the Python adapter is the recovered `analyze.py` (proven on samasocial/FastAPI/rich). It is stdlib-only (`ast, json, subprocess, sys, textwrap, pathlib`). Do not add dependencies.
- **Buildings are files:** `nodes` emitted by M1a are all `kind: "file"`. (Class/function nodes and the inspector's floors/rooms are M3; do not emit them yet.)
- **Districts are placeholders in M1a:** `node.district` = the file's package; `districts[]` = one per package. (Semantic districts via community detection + LLM naming are M2 — do NOT add them here.)
- **City Graph contract is locked (from M0)** — field names verbatim. Node: `id, kind, name, file, package, district, loc, complexity, fanIn, fanOut, exports, category, health, trafficWeight, churn, dead, code, depth`. Edge: `from, to, kind, weight`. District: `id, name, category, members, color`. EntryPoint: `id, label, kind, node`. Flow: `id, name, entryPoint, path`. Stats: `files, functions, edges, loc, entryPoints`. CityGraph: `repo, generatedAt, languages, nodes, edges, districts, entryPoints, flows, stats`.
- Enums: `kind` file|class|function (M1a emits only `file`); `category` ai|infra|api|frontend|data|core; `depth` deep|structural; edge `kind` import|call; entryPoint `kind` route|command|main.
- `category` color map: ai `#B388FF`, infra `#4D8DF0`, api `#F2A93B`, frontend `#35D0E8`, data `#3FD08A`, core `#8B93AD`.
- `flows: []` in M1a (Mission Mode is M3). `generatedAt`: an ISO-8601 `str` (e.g. `datetime.now(timezone.utc).isoformat()`).
- File filtering: skip `venv/.venv/site-packages/node_modules/__pycache__/build/dist` and dotted paths (the analyzer already does this); additionally exclude test files (`is_test`) from the rendered city by default.
- TDD; commit per task; commit messages end with a `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` line.

## File Structure

```
backend/app/analyzer/
  __init__.py
  python_ast.py        # ported verbatim from repo-visualizer/analyze.py (the proven analyzer)
  classify.py          # category(), health_score(), normalize helpers (NEW)
  to_city_graph.py     # map analyzer output -> CityGraph dict (NEW; the core of M1a)
  resolve.py           # resolve_repo(repo) -> (path, label): clone owner/name | local path (NEW)
backend/app/main.py    # MODIFY: /api/analyze runs the analyzer instead of returning SAMPLE_CITY
backend/tests/
  fixtures/mini_repo/  # tiny 3-file fixture repo (NEW)
  test_analyzer.py     # analyzer smoke + mapping + classify tests (NEW)
  test_analyze_api.py  # endpoint integration test on the fixture (NEW)
frontend/src/city/Scene.tsx   # MODIFY: grid layout instead of a single row
frontend/src/ui/RepoBar.tsx   # NEW: repo input that calls useCity.load(repo)
frontend/src/App.tsx          # MODIFY: render RepoBar; default-load a bundled repo
```

---

### Task 1: Port the proven analyzer + a fixture repo

**Files:**
- Create: `backend/app/analyzer/__init__.py` (empty), `backend/app/analyzer/python_ast.py` (ported), `backend/tests/fixtures/mini_repo/{api.py,db.py,main.py}`
- Test: `backend/tests/test_analyzer.py`

**Interfaces:**
- Produces: `analyzer.python_ast.analyze(repo: Path) -> dict` with keys `repo, files, nodes, import_edges, flow_edges, entry_points, stats` (the proven schema). `files[i]` has `id,name,path,package,loc,complexity,summary,churn,is_test,functions,classes`. `nodes[i]` has `id` (`"path::qualname"`), `name,file,package,loc,complexity,libs,out,is_entry,entry_kind,is_test,...`. `import_edges[i]`/`flow_edges[i]` are `{"source","target"}`. `entry_points` is a list of node-id strings.

- [ ] **Step 1: Copy the proven analyzer into the backend**

Run:
```bash
cp /Users/salescode/development/repo-visualizer/analyze.py /Users/salescode/development/code-city/backend/app/analyzer/python_ast.py
touch /Users/salescode/development/code-city/backend/app/analyzer/__init__.py
```
Then open `backend/app/analyzer/python_ast.py` and confirm it has no `__main__`-only side effects that break import (the CLI block at the bottom, if any, must be under `if __name__ == "__main__":`). If a top-level CLI block exists outside that guard, wrap it. Do not otherwise change the logic.

- [ ] **Step 2: Create the fixture repo**

Create `backend/tests/fixtures/mini_repo/db.py`:
```python
def connect():
    """Open the database connection."""
    return {"conn": True}


def query(sql):
    return [sql]
```

Create `backend/tests/fixtures/mini_repo/api.py`:
```python
from db import connect, query


def get_users():
    """Return all users."""
    connect()
    return query("SELECT * FROM users")
```

Create `backend/tests/fixtures/mini_repo/main.py`:
```python
from api import get_users


def main():
    print(get_users())


if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Write the failing smoke test**

Create `backend/tests/test_analyzer.py`:
```python
from pathlib import Path
from app.analyzer.python_ast import analyze

FIXTURE = Path(__file__).parent / "fixtures" / "mini_repo"


def test_analyze_mini_repo_shape():
    g = analyze(FIXTURE)
    assert set(g) >= {"repo", "files", "nodes", "import_edges", "flow_edges", "entry_points", "stats"}
    files = {f["path"] for f in g["files"]}
    assert {"api.py", "db.py", "main.py"} <= files
    # main() is an entry point (named main + under __main__ guard)
    assert any("main.py::main" in e for e in g["entry_points"])
    # api.py imports db.py -> an import edge exists
    assert any(e["source"].endswith("api.py") and e["target"].endswith("db.py") for e in g["import_edges"])
```

- [ ] **Step 4: Run the test to verify it fails, then passes**

Run: `cd backend && .venv/bin/pytest tests/test_analyzer.py::test_analyze_mini_repo_shape -v`
Expected first: FAIL (module missing) if Step 1 not done; after Steps 1–2: PASS. If the analyzer raises on import, fix the `__main__` guard (Step 1) only.

- [ ] **Step 5: Commit**

```bash
cd backend && git add app/analyzer/__init__.py app/analyzer/python_ast.py tests/fixtures/mini_repo tests/test_analyzer.py
git commit -m "feat(analyzer): port proven ast analyzer + fixture repo"
```

---

### Task 2: Classification + scoring heuristics

**Files:**
- Create: `backend/app/analyzer/classify.py`
- Test: add to `backend/tests/test_analyzer.py`

**Interfaces:**
- Consumes: a file record from Task 1 (`package`, `path`, and an aggregated `libs: set[str]` the mapper will pass).
- Produces: `category(path: str, package: str, libs: set[str]) -> str` (one of ai|infra|api|frontend|data|core); `health_score(complexity: int, churn: int, dead: bool) -> int` (0–100); `normalize(value: float, max_value: float) -> float` (0–1, safe on max=0). `CATEGORY_COLOR: dict[str,str]`.

- [ ] **Step 1: Write the failing tests**

Add to `backend/tests/test_analyzer.py`:
```python
from app.analyzer.classify import category, health_score, normalize, CATEGORY_COLOR


def test_category_ai_from_lib():
    assert category("rag/retriever.py", "rag", {"openai"}) == "ai"
    assert category("x/embedder.py", "x", set()) == "ai"  # name signal


def test_category_api_and_data_and_core():
    assert category("routers/chat.py", "routers", {"fastapi"}) == "api"
    assert category("db/repository.py", "db", {"sqlalchemy"}) == "data"
    assert category("util.py", "(root)", set()) == "core"


def test_health_score_bounds():
    assert health_score(0, 0, False) == 100
    assert 0 <= health_score(80, 50, True) <= 100
    assert health_score(80, 50, False) < health_score(2, 0, False)


def test_normalize_safe():
    assert normalize(5, 10) == 0.5
    assert normalize(5, 0) == 0.0
    assert CATEGORY_COLOR["ai"] == "#B388FF"
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_analyzer.py -k "category or health or normalize" -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement the heuristics**

Create `backend/app/analyzer/classify.py`:
```python
CATEGORY_COLOR = {
    "ai": "#B388FF", "infra": "#4D8DF0", "api": "#F2A93B",
    "frontend": "#35D0E8", "data": "#3FD08A", "core": "#8B93AD",
}

_AI_LIBS = {"openai", "anthropic", "langchain", "llama_index", "transformers",
            "sentence_transformers", "cohere", "chromadb", "qdrant_client", "pinecone", "faiss"}
_API_LIBS = {"fastapi", "flask", "starlette", "django", "aiohttp", "sanic"}
_DATA_LIBS = {"sqlalchemy", "psycopg2", "psycopg", "pymongo", "redis", "asyncpg", "sqlite3", "pandas", "numpy"}

_AI_WORDS = ("rag", "embed", "llm", "retriev", "rerank", "generat", "vector", "prompt", "agent")
_API_WORDS = ("api", "router", "route", "endpoint", "handler", "controller")
_FRONTEND_WORDS = ("frontend", "/ui", "ui/", "component", "view", "template", "render", ".tsx", ".jsx")
_DATA_WORDS = ("db", "model", "schema", "repository", "migration", "store", "dao", "orm")
_INFRA_WORDS = ("docker", "terraform", "k8s", "kube", "deploy", "ci", "infra", "config", "settings", "cli")


def _has(words, hay):
    return any(w in hay for w in words)


def category(path: str, package: str, libs: set) -> str:
    hay = f"{path} {package}".lower()
    libs = {l.lower() for l in libs}
    if libs & _AI_LIBS or _has(_AI_WORDS, hay):
        return "ai"
    if libs & _API_LIBS or _has(_API_WORDS, hay):
        return "api"
    if _has(_FRONTEND_WORDS, hay):
        return "frontend"
    if libs & _DATA_LIBS or _has(_DATA_WORDS, hay):
        return "data"
    if _has(_INFRA_WORDS, hay):
        return "infra"
    return "core"


def health_score(complexity: int, churn: int, dead: bool) -> int:
    score = 100 - min(60, int(complexity * 1.5)) - min(25, churn * 2)
    if dead:
        score -= 15
    return max(0, min(100, score))


def normalize(value: float, max_value: float) -> float:
    return (value / max_value) if max_value else 0.0
```

- [ ] **Step 4: Run to verify pass**

Run: `cd backend && .venv/bin/pytest tests/test_analyzer.py -k "category or health or normalize" -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd backend && git add app/analyzer/classify.py tests/test_analyzer.py
git commit -m "feat(analyzer): category + health + normalize heuristics"
```

---

### Task 3: Map analyzer output → City Graph

**Files:**
- Create: `backend/app/analyzer/to_city_graph.py`
- Test: add to `backend/tests/test_analyzer.py`

**Interfaces:**
- Consumes: Task 1's `analyze()` output dict; Task 2's `category/health_score/normalize/CATEGORY_COLOR`; the M0 `CityGraph` schema (`app.schema`).
- Produces: `to_city_graph(raw: dict, label: str, generated_at: str) -> dict` returning a dict that **validates as `CityGraph`** (call `CityGraph.model_validate` internally and return `.model_dump(by_alias=True)`). Nodes are file-buildings (`kind="file"`); edges are file→file imports (`kind="import"`); districts are per-package; entryPoints map the analyzer's entry node-ids to `{id,label,kind,node}` (node = the file id); `flows=[]`.

- [ ] **Step 1: Write the failing mapping test**

Add to `backend/tests/test_analyzer.py`:
```python
from app.analyzer.python_ast import analyze
from app.analyzer.to_city_graph import to_city_graph
from app.schema import CityGraph


def test_to_city_graph_validates_and_maps():
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)  # raises if contract is violated
    assert g["languages"] == ["python"]
    # one file-building per non-test file, all kind=file
    files = [n for n in g["nodes"] if n["kind"] == "file"]
    assert {n["file"] for n in files} >= {"api.py", "db.py", "main.py"}
    assert all(n["kind"] == "file" for n in g["nodes"])
    # api.py -> db.py import edge present, serialized with "from"
    assert any(e["from"].endswith("api.py") and e["to"].endswith("db.py") for e in g["edges"])
    # db.py has fanIn >= 1 (imported by api.py); main.py has fanIn 0
    by_id = {n["id"]: n for n in g["nodes"]}
    db = next(n for n in files if n["file"] == "db.py")
    assert db["fanIn"] >= 1
    # districts: one per package, each with a category color
    assert g["districts"]
    assert all(d["color"].startswith("#") for d in g["districts"])
    # main() entry point mapped onto its file
    assert any(ep["kind"] in ("main", "route", "command") for ep in g["entryPoints"])
    assert g["stats"]["files"] == len(files)
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_analyzer.py::test_to_city_graph_validates_and_maps -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement the mapper**

Create `backend/app/analyzer/to_city_graph.py`:
```python
"""Map the proven analyzer's output to the City Graph contract (file-building nodes)."""
from collections import defaultdict

from app.schema import CityGraph
from .classify import CATEGORY_COLOR, category, health_score, normalize


def _entry_kind(raw_kind: str) -> str:
    # analyzer kinds: "route/command", "main()", "__main__", "uncalled"
    if raw_kind and "route" in raw_kind:
        return "route"
    if raw_kind and "command" in raw_kind:
        return "command"
    return "main"


def to_city_graph(raw: dict, label: str, generated_at: str) -> dict:
    files = [f for f in raw["files"] if not f.get("is_test")]
    file_ids = {f["id"] for f in files}
    nodes_by_file = defaultdict(list)
    for n in raw["nodes"]:
        nodes_by_file[n["file"]].append(n)

    # import edges between kept files
    edges = []
    fan_in = defaultdict(int)
    fan_out = defaultdict(int)
    for e in raw["import_edges"]:
        s, t = e["source"], e["target"]
        if s in file_ids and t in file_ids and s != t:
            edges.append({"from": s, "to": t, "kind": "import", "weight": 1})
            fan_out[s] += 1
            fan_in[t] += 1

    # which files contain an entry point
    entry_node_ids = set(raw.get("entry_points", []))
    entry_files = {nid.split("::", 1)[0] for nid in entry_node_ids}

    # aggregate per-file libs + traffic (function fan-out) for category/weight
    libs_by_file = defaultdict(set)
    calls_by_file = defaultdict(int)
    for n in raw["nodes"]:
        libs_by_file[n["file"]].update(n.get("libs", []))
        calls_by_file[n["file"]] += len(n.get("out", []))
    max_traffic = max([fan_in[f["id"]] + fan_out[f["id"]] + calls_by_file[f["path"]] for f in files], default=0)
    max_churn = max([f.get("churn", 0) for f in files], default=0)

    nodes = []
    for f in files:
        fid = f["id"]
        path, pkg = f["path"], f.get("package", "(root)")
        cat = category(path, pkg, libs_by_file[path])
        fin, fout = fan_in[fid], fan_out[fid]
        dead = fin == 0 and fid not in entry_files
        funcs = nodes_by_file.get(path, [])
        nodes.append({
            "id": fid, "kind": "file", "name": f["name"], "file": path, "package": pkg,
            "district": pkg,
            "loc": f.get("loc", 0), "complexity": f.get("complexity", 0),
            "fanIn": fin, "fanOut": fout,
            "exports": len(funcs) + len(f.get("classes", [])),
            "category": cat,
            "health": health_score(f.get("complexity", 0), f.get("churn", 0), dead),
            "trafficWeight": round(normalize(fin + fout + calls_by_file[path], max_traffic), 3),
            "churn": round(normalize(f.get("churn", 0), max_churn), 3),
            "dead": dead,
            "code": (f.get("summary") or "")[:4000],
            "depth": "deep",
        })

    # districts: one per package; category = most common among its files
    pkg_files = defaultdict(list)
    for n in nodes:
        pkg_files[n["package"]].append(n)
    districts = []
    for pkg, members in sorted(pkg_files.items()):
        cats = [m["category"] for m in members]
        dom = max(set(cats), key=cats.count)
        districts.append({
            "id": pkg, "name": pkg, "category": dom,
            "members": [m["id"] for m in members], "color": CATEGORY_COLOR[dom],
        })

    # entry points -> reference the containing file building
    entry_points = []
    raw_by_id = {n["id"]: n for n in raw["nodes"]}
    for nid in sorted(entry_node_ids):
        f_id = nid.split("::", 1)[0]
        if f_id not in file_ids:
            continue
        n = raw_by_id.get(nid, {})
        entry_points.append({
            "id": nid, "label": n.get("name", nid.split("::")[-1]),
            "kind": _entry_kind(n.get("entry_kind", "")), "node": f_id,
        })

    graph = {
        "repo": label, "generatedAt": generated_at, "languages": ["python"],
        "nodes": nodes, "edges": edges, "districts": districts,
        "entryPoints": entry_points, "flows": [],
        "stats": {
            "files": len(nodes), "functions": len(raw["nodes"]),
            "edges": len(edges), "loc": sum(n["loc"] for n in nodes),
            "entryPoints": len(entry_points),
        },
    }
    return CityGraph.model_validate(graph).model_dump(by_alias=True)
```

- [ ] **Step 4: Run to verify pass**

Run: `cd backend && .venv/bin/pytest tests/test_analyzer.py::test_to_city_graph_validates_and_maps -v`
Expected: PASS. If `entry_kind` values from the analyzer differ from the assumed strings, adjust `_entry_kind` to map the actual values (read them from a failing assertion's output) — keep the output kind in {route,command,main}.

- [ ] **Step 5: Commit**

```bash
cd backend && git add app/analyzer/to_city_graph.py tests/test_analyzer.py
git commit -m "feat(analyzer): map analyzer output to City Graph (file buildings)"
```

---

### Task 4: Repo resolution + wire into /api/analyze

**Files:**
- Create: `backend/app/analyzer/resolve.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_analyze_api.py`

**Interfaces:**
- Consumes: Task 1 `analyze`, Task 3 `to_city_graph`.
- Produces: `resolve.resolve_repo(repo: str) -> tuple[Path, str]` — if `repo` is a local existing dir, returns `(Path, basename)`; if it looks remote (`owner/name`, a URL, or ends `.git`), shallow-clones to a temp dir and returns `(Path, repo)`; raises `ValueError` on bad input/clone failure. `main.analyze` endpoint now returns the real City Graph for the requested repo (using a UTC ISO timestamp).

- [ ] **Step 1: Write the resolver**

Create `backend/app/analyzer/resolve.py`:
```python
import os
import subprocess
import tempfile
from pathlib import Path


def resolve_repo(repo: str) -> tuple[Path, str]:
    repo = (repo or "").strip()
    if not repo:
        raise ValueError("empty repo")
    looks_remote = (
        repo.startswith(("http://", "https://", "git@"))
        or repo.endswith(".git")
        or (repo.count("/") == 1 and not os.path.exists(os.path.expanduser(repo)))
    )
    if looks_remote:
        url = repo if ("://" in repo or repo.startswith("git@")) else f"https://github.com/{repo}"
        tmp = tempfile.mkdtemp(prefix="cc_")
        r = subprocess.run(["git", "clone", "--depth", "1", url, tmp],
                           capture_output=True, text=True, timeout=180)
        if r.returncode != 0:
            raise ValueError(f"clone failed: {r.stderr.strip()[-200:]}")
        return Path(tmp), repo
    p = Path(os.path.expanduser(repo))
    if not p.is_dir():
        raise ValueError(f"not a directory or repo URL: {repo}")
    return p, p.name
```

- [ ] **Step 2: Write the failing endpoint test**

Create `backend/tests/test_analyze_api.py`:
```python
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)
FIXTURE = str(Path(__file__).parent / "fixtures" / "mini_repo")


def test_analyze_real_fixture_repo():
    r = client.post("/api/analyze", json={"repo": FIXTURE})
    assert r.status_code == 200
    g = r.json()
    assert g["languages"] == ["python"]
    files = {n["file"] for n in g["nodes"] if n["kind"] == "file"}
    assert {"api.py", "db.py", "main.py"} <= files
    assert any(e["from"].endswith("api.py") and e["to"].endswith("db.py") for e in g["edges"])
    assert g["stats"]["files"] >= 3


def test_analyze_bad_repo_returns_400():
    r = client.post("/api/analyze", json={"repo": "/no/such/path/xyz"})
    assert r.status_code == 400
```

- [ ] **Step 3: Run to verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_analyze_api.py -v`
Expected: FAIL — endpoint still returns the sample (no `languages` mismatch may pass partially; the bad-repo test fails since the sample ignores the repo and returns 200).

- [ ] **Step 4: Wire the endpoint**

Replace `backend/app/main.py` with:
```python
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .analyzer.python_ast import analyze
from .analyzer.resolve import resolve_repo
from .analyzer.to_city_graph import to_city_graph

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
def analyze_endpoint(req: AnalyzeRequest):
    try:
        path, label = resolve_repo(req.repo)
        raw = analyze(path)
        graph = to_city_graph(raw, label, datetime.now(timezone.utc).isoformat())
        return JSONResponse(graph)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
```
Then delete the now-unused `backend/app/sample.py` and its import; update `backend/tests/test_api.py` — its `test_analyze_returns_valid_citygraph` referenced the old sample. Replace that test's body to point at the fixture instead:
```python
def test_analyze_returns_valid_citygraph():
    from pathlib import Path
    fixture = str(Path(__file__).parent / "fixtures" / "mini_repo")
    r = client.post("/api/analyze", json={"repo": fixture})
    assert r.status_code == 200
    body = r.json()
    assert "src" not in (body["edges"][0] if body["edges"] else {})
    assert body["stats"]["files"] >= 3
```
(Keep the `test_health` test unchanged.)

- [ ] **Step 5: Run the full backend suite**

Run: `cd backend && .venv/bin/pytest -v`
Expected: PASS (analyzer, mapping, endpoint, health; the old sample-specific assertions are gone).

- [ ] **Step 6: Commit**

```bash
cd backend && git add app/analyzer/resolve.py app/main.py tests/test_analyze_api.py tests/test_api.py
git rm app/sample.py
git commit -m "feat(api): /api/analyze runs the real analyzer on a resolved repo"
```

---

### Task 5: Frontend — repo input + grid layout

**Files:**
- Create: `frontend/src/ui/RepoBar.tsx`
- Modify: `frontend/src/city/Scene.tsx`, `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `useCity` (`load`, `loading`, `graph`).
- Produces: `<RepoBar/>` — a text input (default value a local repo path) + "Analyze" button that calls `useCity.load(value)`. `<Scene/>` lays buildings on a **grid** (not a row), only rendering `kind==="file"` nodes, sized by `loc`. `App` renders `<RepoBar/>` over the canvas and loads a default repo on mount.

- [ ] **Step 1: Grid layout + file filter in Scene**

Replace `frontend/src/city/Scene.tsx` with:
```tsx
import { Canvas } from "@react-three/fiber";
import { useCity } from "../store/useCity";
import { Building } from "./Building";

export default function Scene() {
  const graph = useCity((s) => s.graph);
  const files = (graph?.nodes ?? []).filter((n) => n.kind === "file");
  const cols = Math.max(1, Math.ceil(Math.sqrt(files.length)));
  const spacing = 1.8;
  return (
    <Canvas camera={{ position: [cols * 1.6, cols * 1.4, cols * 2], fov: 50 }} style={{ background: "#0E1228" }}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[10, 20, 10]} intensity={1.2} />
      {files.map((n, i) => {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const x = (col - (cols - 1) / 2) * spacing;
        const z = (row - Math.floor(files.length / cols) / 2) * spacing;
        return <Building key={n.id} node={n} x={x} z={z} />;
      })}
    </Canvas>
  );
}
```

- [ ] **Step 2: Building accepts a z coordinate**

In `frontend/src/city/Building.tsx`, change the component signature and mesh position to take `z` (defaulting to 0):
```tsx
export function Building({ node, x, z = 0 }: { node: CityNode; x: number; z?: number }) {
```
and update the mesh position line to:
```tsx
    <mesh
      position={[x, height / 2, z]}
      onClick={(e) => { e.stopPropagation(); select(node.id); }}
    >
```
(Leave the rest of `Building.tsx` unchanged.)

- [ ] **Step 3: RepoBar component**

Create `frontend/src/ui/RepoBar.tsx`:
```tsx
import { useState } from "react";
import { useCity } from "../store/useCity";

export function RepoBar({ defaultRepo }: { defaultRepo: string }) {
  const [value, setValue] = useState(defaultRepo);
  const load = useCity((s) => s.load);
  const loading = useCity((s) => s.loading);
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); load(value.trim()); }}
      style={{ position: "absolute", top: 16, left: 16, display: "flex", gap: 8, zIndex: 10 }}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="owner/name or /local/path"
        style={{ width: 360, padding: "8px 12px", borderRadius: 8, border: "1px solid #2a335c",
                 background: "rgba(10,14,30,.8)", color: "#E7EBF8", fontFamily: "monospace", fontSize: 13 }}
      />
      <button type="submit" disabled={loading}
        style={{ padding: "8px 14px", borderRadius: 8, border: 0, fontWeight: 600,
                 background: "#9DB2FF", color: "#0E1228", cursor: "pointer" }}>
        {loading ? "Analyzing…" : "Analyze"}
      </button>
    </form>
  );
}
```

- [ ] **Step 4: Wire App**

Replace `frontend/src/App.tsx` with:
```tsx
import { useEffect } from "react";
import Scene from "./city/Scene";
import { RepoBar } from "./ui/RepoBar";
import { useCity } from "./store/useCity";

const DEFAULT_REPO = "/Users/salescode/development/samasocial-learning-assistant";

export default function App() {
  const load = useCity((s) => s.load);
  const error = useCity((s) => s.error);
  const stats = useCity((s) => s.graph?.stats);
  useEffect(() => { load(DEFAULT_REPO); }, [load]);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Scene />
      <RepoBar defaultRepo={DEFAULT_REPO} />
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
```

- [ ] **Step 5: Verify (typecheck + build + existing tests; visual is the human's)**

Run:
```bash
cd frontend && npx tsc --noEmit && npm run build && npm test
```
Expected: tsc clean, build succeeds, the existing client + store tests pass (5/5). The implementer cannot see the canvas — report that visual verification (a grid of category-colored buildings for the default repo) is pending the human.

- [ ] **Step 6: Commit**

```bash
cd frontend && git add src/city/Scene.tsx src/city/Building.tsx src/ui/RepoBar.tsx src/App.tsx
git commit -m "feat(frontend): repo input + grid layout for real city graphs"
```

---

## Definition of Done (M1a)

- `cd backend && .venv/bin/pytest` → all pass (analyzer, classify, mapping, endpoint).
- `POST /api/analyze {"repo":"<local python repo>"}` returns a real City Graph (file-building nodes, import edges, package districts, entry points) that validates against the contract.
- Frontend: typing a repo (or the default) renders a **grid of category-colored buildings** with a stats readout; clicking selects/glows.
- No new backend dependencies; the proven analyzer is reused unchanged except an import-safety guard.

## Self-Review

- **Spec coverage (M1a scope):** ✅ real Python analyzer wired to `/api/analyze`; ✅ file-building nodes + import roads + package districts + entry points + metrics (fanIn/out, category, health, churn, dead, traffic); ✅ tests/docs/venv excluded; ✅ frontend renders a real repo. Deferred by design: TS/JS (M1b), structural fallback (M1c), semantic districts + premium layout/lighting/zoom (M2), class/function floors-rooms + Mission Mode (M3).
- **Placeholder scan:** none — every code step has complete content; Task 1 ports a real existing file (not a placeholder) and names exactly what to change.
- **Type/contract consistency:** `to_city_graph` validates via `CityGraph.model_validate` and dumps `by_alias=True` (edges serialize `from`); node fields match the M0 contract verbatim; `entryPoints[].kind` constrained to route|command|main; `flows=[]`; `languages=["python"]`. Frontend `Building` `z` prop is optional (backward-compatible with any existing call) and `Scene` passes it.
- **Known risk to watch in review:** the analyzer's exact `entry_kind` string values — `_entry_kind` maps them; Task 3 Step 4 says to adjust if the real values differ. Flagged, not hidden.
