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
