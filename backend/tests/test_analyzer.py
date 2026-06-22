from pathlib import Path
from app.analyzer.python_ast import analyze
from app.analyzer.classify import category, health_score, normalize, CATEGORY_COLOR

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


def test_category_ai_from_lib():
    assert category("rag/retriever.py", "rag", {"openai"}) == "ai"
    assert category("x/embedder.py", "x", set()) == "ai"  # name signal


def test_category_api_and_data_and_core():
    assert category("routers/chat.py", "routers", {"fastapi"}) == "api"
    assert category("db/repository.py", "db", {"sqlalchemy"}) == "data"
    assert category("util.py", "(root)", set()) == "core"


def test_health_score_bounds():
    assert health_score(0, 0, False) == 100
    assert 0 <= health_score(80, 50, True) <= 100
    assert health_score(80, 50, False) < health_score(2, 0, False)


def test_normalize_safe():
    assert normalize(5, 10) == 0.5
    assert normalize(5, 0) == 0.0
    assert CATEGORY_COLOR["ai"] == "#B388FF"


def test_category_no_substring_false_positives():
    # "generat" removed: a generic generator is not AI
    assert category("report_generator.py", "reports", set()) == "core"
    # bare "ci" removed: pricing must not be classified infra
    assert category("billing/pricing.py", "billing", set()) == "core"
