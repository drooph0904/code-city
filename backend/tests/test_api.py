from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_analyze_returns_valid_citygraph():
    from pathlib import Path
    fixture = str(Path(__file__).parent / "fixtures" / "mini_repo")
    r = client.post("/api/analyze", json={"repo": fixture})
    assert r.status_code == 200
    body = r.json()
    assert "src" not in (body["edges"][0] if body["edges"] else {})
    assert body["stats"]["files"] >= 3
