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
