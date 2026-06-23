from pathlib import Path
from app.analyzer.python_ast import analyze
from app.analyzer.classify import category, health_score, normalize, CATEGORY_COLOR
from app.analyzer.to_city_graph import to_city_graph
from app.schema import CityGraph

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


def test_to_city_graph_validates_and_maps():
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)  # raises if contract is violated
    assert g["languages"] == ["python"]
    # one file-building per non-test file, all kind=file
    files = [n for n in g["nodes"] if n["kind"] == "file"]
    assert {n["file"] for n in files} >= {"api.py", "db.py", "main.py"}
    assert all(n["kind"] == "file" for n in g["nodes"])
    # api.py -> db.py import edge present, serialized with "from"
    assert any(e["from"].endswith("api.py") and e["to"].endswith("db.py") for e in g["edges"])
    # db.py has fanIn >= 1 (imported by api.py); main.py has fanIn 0
    by_id = {n["id"]: n for n in g["nodes"]}
    db = next(n for n in files if n["file"] == "db.py")
    assert db["fanIn"] >= 1
    # districts: role-based (artifact spec); each has a non-empty name and themed #color
    assert g["districts"]
    assert all(d["color"].startswith("#") for d in g["districts"])
    assert all(d["name"] for d in g["districts"])
    # referential integrity: every node.district points to a valid district id
    district_ids = {d["id"] for d in g["districts"]}
    assert all(n["district"] in district_ids for n in g["nodes"])
    # main.py must map to "Entrypoint" district
    main_node = next((n for n in g["nodes"] if n["file"] == "main.py"), None)
    assert main_node is not None and main_node["district"] == "entrypoint"
    # main() entry point mapped onto its file
    assert any(ep["kind"] in ("main", "route", "command") for ep in g["entryPoints"])
    assert g["stats"]["files"] == len(files)


def test_init_not_dead_and_exports_excludes_methods():
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    by_file = {n["file"]: n for n in g["nodes"] if n["kind"] == "file"}
    # package markers are not dead code
    assert by_file["__init__.py"]["dead"] is False
    # models.py: 1 class with 2 methods, 0 top-level funcs -> exports counts the class only
    assert by_file["models.py"]["exports"] == 1


def test_uncalled_is_not_entry_point_and_is_dead():
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    helpers = next(n for n in g["nodes"] if n["file"] == "helpers.py")
    assert helpers["dead"] is True
    assert all("helpers.py" not in ep["node"] for ep in g["entryPoints"])
    assert any(ep["kind"] == "main" for ep in g["entryPoints"])  # real main() still present
