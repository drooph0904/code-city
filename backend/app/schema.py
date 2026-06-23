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
    members: list[str] = Field(default_factory=list)
    color: str


class EntryPoint(BaseModel):
    id: str
    label: str
    kind: Literal["route", "command", "main"]
    node: str


class FlowStep(BaseModel):
    file: str        # file id of this step
    label: str       # function/route name for this step
    desc: str = ""   # one-line "what this step does"


class Flow(BaseModel):
    id: str
    name: str
    entryPoint: str
    path: list[str]            # KEEP: file ids used by frontend for roads
    description: str = ""      # what this endpoint/route does overall
    steps: list[FlowStep] = [] # per-step descriptions, aligned to path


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
