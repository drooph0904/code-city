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
