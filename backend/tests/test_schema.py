import pytest
from pydantic import ValidationError
from app.schema import CityGraph, Edge, Node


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


# --- Negative / rejection tests ---

_VALID_NODE = {
    "id": "a.py", "kind": "file", "name": "a.py", "file": "a.py",
    "package": "(root)", "district": "core", "loc": 10, "category": "core",
}


def test_node_invalid_kind_raises():
    bad = {**_VALID_NODE, "kind": "module"}
    with pytest.raises(ValidationError):
        Node.model_validate(bad)


def test_node_missing_id_raises():
    bad = {k: v for k, v in _VALID_NODE.items() if k != "id"}
    with pytest.raises(ValidationError):
        Node.model_validate(bad)


def test_node_missing_category_raises():
    bad = {k: v for k, v in _VALID_NODE.items() if k != "category"}
    with pytest.raises(ValidationError):
        Node.model_validate(bad)


def test_edge_missing_from_raises():
    with pytest.raises(ValidationError):
        Edge.model_validate({"to": "b.py", "kind": "import"})


def test_edge_missing_to_raises():
    with pytest.raises(ValidationError):
        Edge.model_validate({"from": "a.py", "kind": "import"})


def test_edge_default_weight():
    e = Edge(**{"from": "a.py", "to": "b.py", "kind": "import"})
    assert e.weight == 1
