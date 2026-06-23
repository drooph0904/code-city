import subprocess
import threading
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

# --- analysis cache -------------------------------------------------------
# Analysis (Jedi-based) takes a few seconds, so without a cache every page
# reload / concurrent request re-runs it and the runs thrash the CPU (the
# "stuck analyzing" pile-up). Cache by (resolved path + git HEAD); a per-key
# lock dedupes concurrent identical requests so the work happens exactly once.
_cache: dict[str, dict] = {}
_cache_guard = threading.Lock()
_key_locks: dict[str, threading.Lock] = {}


def _version(path) -> str:
    """Cheap content stamp so the cache invalidates when the repo changes."""
    try:
        r = subprocess.run(
            ["git", "-C", str(path), "rev-parse", "HEAD"],
            capture_output=True, text=True, timeout=5,
        )
        if r.returncode == 0:
            return r.stdout.strip()
    except Exception:
        pass
    return "nogit"


def _key_lock(key: str) -> threading.Lock:
    with _cache_guard:
        lock = _key_locks.get(key)
        if lock is None:
            lock = _key_locks[key] = threading.Lock()
        return lock


def _analyze_cached(path, label: str) -> dict:
    key = f"{path}@{_version(path)}"
    with _cache_guard:
        if key in _cache:
            return _cache[key]
    # Serialize identical requests: first computes, the rest wait then hit cache.
    with _key_lock(key):
        with _cache_guard:
            if key in _cache:
                return _cache[key]
        raw = analyze(path)
        graph = to_city_graph(raw, label, datetime.now(timezone.utc).isoformat())
        with _cache_guard:
            _cache[key] = graph
        return graph


class AnalyzeRequest(BaseModel):
    repo: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/analyze")
def analyze_endpoint(req: AnalyzeRequest):
    try:
        path, label = resolve_repo(req.repo)
        graph = _analyze_cached(path, label)
        return JSONResponse(graph)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
