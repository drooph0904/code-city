from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import app.main as main_mod
from app.main import app

client = TestClient(app)
FIXTURE = str(Path(__file__).parent / "fixtures" / "mini_repo")


def setup_function():
    # clear the module-level cache between tests
    main_mod._cache.clear()
    main_mod._key_locks.clear()


def test_repeated_requests_analyze_once():
    real_analyze = main_mod.analyze
    calls = {"n": 0}

    def counting_analyze(path):
        calls["n"] += 1
        return real_analyze(path)

    with patch.object(main_mod, "analyze", counting_analyze):
        r1 = client.post("/api/analyze", json={"repo": FIXTURE})
        r2 = client.post("/api/analyze", json={"repo": FIXTURE})
        r3 = client.post("/api/analyze", json={"repo": FIXTURE})

    assert r1.status_code == r2.status_code == r3.status_code == 200
    assert r1.json() == r2.json() == r3.json()        # identical result
    assert calls["n"] == 1                             # analyzed only once


def test_bad_repo_still_400_and_not_cached():
    r = client.post("/api/analyze", json={"repo": "/no/such/path/xyz"})
    assert r.status_code == 400
    assert not main_mod._cache  # errors are not cached
