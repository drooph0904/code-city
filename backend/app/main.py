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
