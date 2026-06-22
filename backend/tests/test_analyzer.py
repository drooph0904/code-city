from pathlib import Path
from app.analyzer.python_ast import analyze

FIXTURE = Path(__file__).parent / "fixtures" / "mini_repo"


def test_analyze_mini_repo_shape():
    g = analyze(FIXTURE)
    assert set(g) >= {"repo", "files", "nodes", "import_edges", "flow_edges", "entry_points", "stats"}
    files = {f["path"] for f in g["files"]}
    assert {"api.py", "db.py", "main.py"} <= files
    # main() is an entry point (named main + under __main__ guard)
    assert any("main.py::main" in e for e in g["entry_points"])
    # api.py imports db.py -> an import edge exists
    assert any(e["source"].endswith("api.py") and e["target"].endswith("db.py") for e in g["import_edges"])
