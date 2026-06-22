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
    assert "src" not in body["edges"][0]
    assert body["stats"]["files"] == 3
