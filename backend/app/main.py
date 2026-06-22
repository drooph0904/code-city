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
