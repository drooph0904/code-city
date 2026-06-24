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


# ---------------------------------------------------------------------------
# Part 1: Route label extraction
# ---------------------------------------------------------------------------

def test_route_label_extracted_for_http_decorators():
    """Route-decorated functions get a 'route' field with METHOD /path."""
    raw = analyze(FIXTURE)
    by_id = {n["id"]: n for n in raw["nodes"]}
    # router.py defines @router.get("/users") with prefix="/api"
    list_users = next(
        (n for n in raw["nodes"] if "router.py" in n["id"] and "list_users" in n["id"]),
        None,
    )
    assert list_users is not None, "list_users node not found in raw nodes"
    assert list_users.get("route") == "GET /api/users", (
        f"Expected 'GET /api/users', got {list_users.get('route')!r}"
    )


def test_route_label_post_method():
    """POST route decorator produces correct label."""
    raw = analyze(FIXTURE)
    create_user = next(
        (n for n in raw["nodes"] if "router.py" in n["id"] and "create_user" in n["id"]),
        None,
    )
    assert create_user is not None
    assert create_user.get("route") == "POST /api/users"


def test_non_route_function_has_no_route_label():
    """Functions without route decorators have no route label (None or absent)."""
    raw = analyze(FIXTURE)
    get_users = next(
        (n for n in raw["nodes"] if "api.py" in n["id"] and "get_users" in n["id"]),
        None,
    )
    assert get_users is not None
    assert not get_users.get("route"), "non-route function should have no route label"


def test_entry_point_label_uses_route_string():
    """City graph entry point label for route entries uses 'METHOD /path' format."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    route_eps = [ep for ep in g["entryPoints"] if ep["kind"] == "route"]
    assert route_eps, "No route entry points found"
    labels = {ep["label"] for ep in route_eps}
    assert "GET /api/users" in labels or "POST /api/users" in labels, (
        f"Expected route label in entry points, got {labels}"
    )


def test_prefix_resolution_no_prefix():
    """Decorators on app (no prefix) use path as-is."""
    from app.analyzer.python_ast import _extract_route_label, _scan_router_prefixes
    import ast
    src = """
app = None

@app.post("/health")
def health():
    pass
"""
    tree = ast.parse(src)
    prefixes = _scan_router_prefixes(tree)
    fn = tree.body[1]  # health function
    label = _extract_route_label(fn, prefixes)
    assert label == "POST /health"


# ---------------------------------------------------------------------------
# Part 2: Flow tracing
# ---------------------------------------------------------------------------

def test_flows_exist_in_city_graph():
    """Flows are computed and non-empty for the mini_repo."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)  # ensure schema compliance
    assert g["flows"], "Expected at least one flow"


def test_flows_span_multiple_files():
    """At least one flow path traverses >= 2 distinct file ids."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    multi_file_flows = [f for f in g["flows"] if len(f["path"]) >= 2]
    assert multi_file_flows, (
        f"No multi-file flows found. Flows: {g['flows']}"
    )


def test_flow_main_traverses_api_and_db():
    """The main() flow path should include main.py → api.py → db.py (in that order)."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    # find the flow whose entry point is main()
    main_flow = next(
        (f for f in g["flows"] if "main.py" in f["entryPoint"]),
        None,
    )
    assert main_flow is not None, f"No main flow found. Flows: {g['flows']}"
    path = main_flow["path"]
    assert len(path) >= 2, f"main flow path too short: {path}"
    # main.py should be first
    assert any("main.py" in p for p in path), f"main.py not in path: {path}"
    # api.py and db.py should appear downstream
    assert any("api.py" in p for p in path), f"api.py not in path: {path}"
    assert any("db.py" in p for p in path), f"db.py not in path: {path}"
    # Ordering: main.py before api.py before db.py
    idxs = {name: next(i for i, p in enumerate(path) if name in p)
             for name in ("main.py", "api.py", "db.py")}
    assert idxs["main.py"] < idxs["api.py"] < idxs["db.py"], (
        f"Unexpected order: {path}"
    )


def test_flow_path_contains_only_non_test_files():
    """Flow paths must only include non-test file ids."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    test_file_ids = {f["id"] for f in raw["files"] if f.get("is_test")}
    for flow in g["flows"]:
        for fid in flow["path"]:
            assert fid not in test_file_ids, (
                f"Test file {fid!r} found in flow path for {flow['name']!r}"
            )


# ---------------------------------------------------------------------------
# Part 3: Flow descriptions and steps (M3)
# ---------------------------------------------------------------------------

def test_flows_have_description_and_steps():
    """Every flow must have a description string and non-empty steps list."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    assert g["flows"], "Expected at least one flow"
    for flow in g["flows"]:
        assert "description" in flow, f"Flow {flow['name']!r} missing 'description'"
        assert "steps" in flow, f"Flow {flow['name']!r} missing 'steps'"
        assert isinstance(flow["description"], str)
        assert isinstance(flow["steps"], list)


def test_flow_steps_aligned_with_path():
    """steps must be 1:1 aligned with path (same length, same file ids in order)."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    for flow in g["flows"]:
        path = flow["path"]
        steps = flow["steps"]
        assert len(steps) == len(path), (
            f"Flow {flow['name']!r}: len(steps)={len(steps)} != len(path)={len(path)}"
        )
        for i, (step, fid) in enumerate(zip(steps, path)):
            assert step["file"] == fid, (
                f"Flow {flow['name']!r} step[{i}].file={step['file']!r} "
                f"does not match path[{i}]={fid!r}"
            )


def test_flow_first_step_label_is_entry_label():
    """The first step of each flow uses the flow's entry route/function label."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    for flow in g["flows"]:
        assert flow["steps"], f"Flow {flow['name']!r} has no steps"
        first_step = flow["steps"][0]
        assert first_step["label"] == flow["name"], (
            f"Flow {flow['name']!r}: first step label {first_step['label']!r} "
            f"does not match flow name {flow['name']!r}"
        )


def test_flow_steps_have_label_and_desc_fields():
    """Every step must have non-empty 'file', 'label', and a 'desc' field."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    for flow in g["flows"]:
        for i, step in enumerate(flow["steps"]):
            assert step.get("file"), f"Flow {flow['name']!r} step[{i}] missing file"
            assert step.get("label"), f"Flow {flow['name']!r} step[{i}] missing label"
            assert "desc" in step, f"Flow {flow['name']!r} step[{i}] missing desc key"


def test_main_flow_steps_pipeline():
    """The main() flow steps should include labels for each file in the pipeline."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    main_flow = next(
        (f for f in g["flows"] if "main.py" in f["entryPoint"]),
        None,
    )
    assert main_flow is not None, "No main flow found"
    labels = [s["label"] for s in main_flow["steps"]]
    # First step uses flow's name (the entry label, e.g. "main")
    assert labels[0] == main_flow["name"]
    # All steps have a label
    assert all(labels), f"Some steps have empty labels: {labels}"


# ---------------------------------------------------------------------------
# Part 4: Deferred call detection (M1a)
# ---------------------------------------------------------------------------

def test_deferred_call_captured_in_call_graph():
    """bg.add_task(process, 5) in scheduler.py::handle must produce a call edge to worker.py::process."""
    raw = analyze(FIXTURE)
    by_id = {n["id"]: n for n in raw["nodes"]}

    handle_node = by_id.get("scheduler.py::handle")
    assert handle_node is not None, "scheduler.py::handle node not found"

    process_id = "worker.py::process"
    ordered = handle_node.get("ordered_call_ids", [])
    assert process_id in ordered, (
        f"Expected worker.py::process in ordered_call_ids of handle, got: {ordered}"
    )

    # Also verify via flow_edges
    flow_edges = {(e["source"], e["target"]) for e in raw.get("flow_edges", [])}
    assert ("scheduler.py::handle", process_id) in flow_edges, (
        f"Expected flow_edge scheduler.py::handle -> {process_id}, "
        f"got edges from handle: {[t for s, t in flow_edges if s == 'scheduler.py::handle']}"
    )


def test_deferred_target_kwarg_captured():
    """threading.Thread(target=fn) pattern: target= kwarg must resolve to an internal function."""
    import ast
    from app.analyzer.python_ast import ordered_resolved

    src = """
def worker():
    pass

def launch():
    import threading
    threading.Thread(target=worker)
"""
    tree = ast.parse(src)
    # Build a minimal defs_index
    defs_index = {"worker": "mymodule.py::worker", "launch": "mymodule.py::launch"}
    launch_fn = next(n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == "launch")
    ids = ordered_resolved(launch_fn, {}, {}, defs_index, "mymodule.py::launch")
    assert "mymodule.py::worker" in ids, (
        f"Expected worker resolved via target= kwarg, got: {ids}"
    )


# ---------------------------------------------------------------------------
# Part 5: Jedi cross-file type-inferred call resolution (M1c)
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Part 6: Registry-pattern dispatch resolution (M1c registry)
# ---------------------------------------------------------------------------

def test_registry_dispatch_resolves_to_registered_targets():
    """dispatch() in registry_demo.py calls _HANDLERS[kind]().
    The analyzer must resolve this to worker.py::process via the registry."""
    raw = analyze(FIXTURE)
    by_id = {n["id"]: n for n in raw["nodes"]}

    dispatch_node = by_id.get("registry_demo.py::dispatch")
    assert dispatch_node is not None, "registry_demo.py::dispatch node not found"

    process_id = "worker.py::process"
    ordered = dispatch_node.get("ordered_call_ids", [])
    assert process_id in ordered, (
        f"Expected worker.py::process in ordered_call_ids of dispatch (registry resolution), "
        f"got: {ordered}"
    )

    # Verify via flow_edges too
    flow_edges = {(e["source"], e["target"]) for e in raw.get("flow_edges", [])}
    assert ("registry_demo.py::dispatch", process_id) in flow_edges, (
        f"Expected flow_edge registry_demo.py::dispatch -> {process_id}, "
        f"edges from dispatch: {[t for s, t in flow_edges if s == 'registry_demo.py::dispatch']}"
    )


def test_registry_collect_unit():
    """Unit test: _collect_module_registries detects dict literals with in-repo refs."""
    import ast
    from app.analyzer.python_ast import _collect_module_registries

    src = """
from worker import process
_HANDLERS = {"a": process, "b": process}

def dispatch(kind):
    return _HANDLERS[kind]()
"""
    tree = ast.parse(src)
    fromimp = {"process": "worker.process"}
    defs_index = {"process": "worker.py::process"}
    class_methods = {}
    registries = _collect_module_registries(tree, fromimp, defs_index, class_methods)
    assert "_HANDLERS" in registries, f"Registry not detected: {registries}"
    assert "worker.py::process" in registries["_HANDLERS"], (
        f"Expected worker.py::process in _HANDLERS registry, got: {registries['_HANDLERS']}"
    )


def test_registry_dispatch_unit_ordered_resolved():
    """Unit test: ordered_resolved resolves REGISTRY[key]() to registered targets."""
    import ast
    from app.analyzer.python_ast import ordered_resolved

    src = """
_HANDLERS = {"a": process}

def dispatch(kind):
    return _HANDLERS[kind]()
"""
    tree = ast.parse(src)
    dispatch_fn = next(n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == "dispatch")
    defs_index = {"process": "mymod.py::process"}
    module_registries = {"_HANDLERS": ["mymod.py::process"]}
    ids = ordered_resolved(dispatch_fn, {}, {}, defs_index, "mymod.py::dispatch",
                           module_registries=module_registries)
    assert "mymod.py::process" in ids, (
        f"Expected mymod.py::process resolved via registry dispatch, got: {ids}"
    )




def test_jedi_resolves_cross_file_typed_method_calls():
    """typed_service.py::build_widget calls w.build() / w.render() on a Widget instance.

    Jedi follows the type of 'w' (Widget from models.py) and resolves each
    method call to the correct cross-file node id — something naive name-matching
    could only do by coincidence (names are unique here but Jedi also handles
    shadowing, return-type inference, etc.).
    """
    raw = analyze(FIXTURE)
    by_id = {n["id"]: n for n in raw["nodes"]}

    service_node = by_id.get("typed_service.py::build_widget")
    assert service_node is not None, "typed_service.py::build_widget not found in nodes"

    ordered = service_node.get("ordered_call_ids", [])
    # Jedi should resolve Widget() -> models.py::Widget (constructor)
    assert "models.py::Widget" in ordered, (
        f"Expected models.py::Widget (ctor) in ordered_call_ids, got: {ordered}"
    )
    # Jedi should resolve w.build() -> models.py::Widget.build (type-inferred cross-file)
    assert "models.py::Widget.build" in ordered, (
        f"Expected models.py::Widget.build in ordered_call_ids, got: {ordered}"
    )
    # Jedi should resolve w.render() -> models.py::Widget.render
    assert "models.py::Widget.render" in ordered, (
        f"Expected models.py::Widget.render in ordered_call_ids, got: {ordered}"
    )
    # Jedi should resolve connect() -> db.py::connect (cross-file import)
    assert "db.py::connect" in ordered, (
        f"Expected db.py::connect in ordered_call_ids, got: {ordered}"
    )
    # Order: Widget ctor, then build, then render, then connect
    idx = {v: ordered.index(v) for v in ordered}
    assert idx["models.py::Widget"] < idx["models.py::Widget.build"] < idx["models.py::Widget.render"], (
        f"Call order unexpected: {ordered}"
    )

    # Also verify flow_edges include the method calls
    flow_pairs = {(e["source"], e["target"]) for e in raw.get("flow_edges", [])}
    assert ("typed_service.py::build_widget", "models.py::Widget.build") in flow_pairs, (
        f"flow_edge typed_service.py::build_widget -> models.py::Widget.build missing"
    )
    assert ("typed_service.py::build_widget", "models.py::Widget.render") in flow_pairs, (
        f"flow_edge typed_service.py::build_widget -> models.py::Widget.render missing"
    )


# ---------------------------------------------------------------------------
# Part 7: Folder-fallback district (M1c folder-districts)
# ---------------------------------------------------------------------------

def test_folder_district_unit_repositories():
    """_folder_district('repositories/user_repo.py', 'core') -> ('repositories', 'Repositories', 'core')."""
    from app.analyzer.to_city_graph import _folder_district
    did, dname, dcat = _folder_district("repositories/user_repo.py", "core")
    assert did == "repositories", f"Expected 'repositories', got {did!r}"
    assert dname == "Repositories", f"Expected 'Repositories', got {dname!r}"


def test_folder_district_unit_root_fallback():
    """A root-level file with no meaningful parent → ('core', 'Core', cat)."""
    from app.analyzer.to_city_graph import _folder_district
    did, dname, dcat = _folder_district("util.py", "infra")
    assert did == "core", f"Expected 'core', got {did!r}"
    assert dname == "Core", f"Expected 'Core', got {dname!r}"


def test_folder_district_skips_app_segment():
    """'app/repositories/user_repo.py' should resolve to 'repositories', not 'app'."""
    from app.analyzer.to_city_graph import _folder_district
    did, dname, _ = _folder_district("app/repositories/user_repo.py", "data")
    assert did == "repositories", f"Expected 'repositories', got {did!r}"


def test_role_district_returns_repositories_not_datacore():
    """A file with no AI/API/ingest/eval keywords in repositories/ folder must NOT land in 'datacore'."""
    from app.analyzer.to_city_graph import _role_district
    did, dname, _ = _role_district("backend/app/db/repositories/articles.py", "db", "data", False)
    assert did != "datacore", "Expected folder-fallback district, got 'datacore'"
    assert did == "repositories", f"Expected 'repositories', got {did!r}"
    assert dname == "Repositories", f"Expected 'Repositories', got {dname!r}"


def test_to_city_graph_repositories_district():
    """End-to-end: repositories/user_repo.py must appear in a 'repositories' district."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    district_ids = {d["id"] for d in g["districts"]}
    assert "repositories" in district_ids, (
        f"Expected 'repositories' district in districts, got: {district_ids}"
    )
    # Referential integrity still holds
    node_districts = {n["district"] for n in g["nodes"]}
    assert node_districts <= district_ids, (
        f"Nodes reference unknown districts: {node_districts - district_ids}"
    )
    # No 'datacore' district — folder-fallback replaced it
    assert "datacore" not in district_ids, (
        "Legacy 'datacore' district still present — folder-fallback didn't fire"
    )
    # Folder-fallback districts have non-empty colors starting with #
    folder_districts = [d for d in g["districts"] if d["id"] not in
                        {"entrypoint", "api", "rag", "ingestion", "evaluation", "frontend_zone"}]
    assert all(d["color"].startswith("#") for d in folder_districts), (
        "All folder-fallback districts must have a hex color"
    )


# ---------------------------------------------------------------------------
# Part 8: Folder-district post-process — merge, fold, role-exempt (M1c cleanup)
# ---------------------------------------------------------------------------

def test_no_duplicate_district_display_names():
    """No two districts may share the same display name after post-processing.

    The mini_repo has 'domain/' (Models) and 'model/' (Models) — they must
    be merged into a single district.
    """
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    names = [d["name"] for d in g["districts"]]
    duplicates = [n for n in set(names) if names.count(n) > 1]
    assert not duplicates, (
        f"Duplicate district display names after post-processing: {duplicates}. "
        f"Districts: {[(d['id'], d['name']) for d in g['districts']]}"
    )


def test_same_display_name_districts_merged():
    """Folder districts 'domain' and 'model' both map to 'Models' and must be merged.

    After merge, there should be exactly one district named 'Models', holding
    files from both domain/ and model/ sub-folders.
    """
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    models_districts = [d for d in g["districts"] if d["name"] == "Models"]
    assert len(models_districts) == 1, (
        f"Expected exactly 1 'Models' district after merge, got {len(models_districts)}: "
        f"{models_districts}"
    )
    # The merged district must hold files from both original folders
    merged = models_districts[0]
    node_files = {n["file"] for n in g["nodes"] if n["district"] == merged["id"]}
    has_domain = any("domain/" in f for f in node_files)
    has_model = any("model/" in f for f in node_files)
    assert has_domain and has_model, (
        f"Merged 'Models' district must contain files from both domain/ and model/. "
        f"Files: {sorted(node_files)}"
    )


def test_tiny_folder_district_folded_into_core():
    """A folder-fallback district with < 3 files must be merged into 'core'.

    mini_repo/tiny_util/ has exactly 1 file — it should NOT appear as its own
    district; its node should land in the 'core' district.
    """
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    district_ids = {d["id"] for d in g["districts"]}
    assert "tiny_util" not in district_ids, (
        "tiny_util has < 3 files and must be folded into core, but it appears as its own district"
    )
    assert "core" in district_ids, "core district must exist after folding tiny_util"
    tiny_node = next(
        (n for n in g["nodes"] if "tiny_util" in n["file"]),
        None,
    )
    assert tiny_node is not None, "tiny_util/helper_extra.py node not found"
    assert tiny_node["district"] == "core", (
        f"tiny_util node must be in 'core' district after folding, got {tiny_node['district']!r}"
    )


def test_role_district_with_few_files_not_folded():
    """A role district with < 3 files must NOT be folded into core.

    mini_repo has exactly 1 Entrypoint file (main.py). It must remain its own
    district — the fold rule applies only to folder-fallback districts.
    """
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    ep_districts = [d for d in g["districts"] if d["id"] == "entrypoint"]
    assert len(ep_districts) == 1, (
        f"Entrypoint role district must survive even with < 3 files; "
        f"districts: {[d['id'] for d in g['districts']]}"
    )
    assert ep_districts[0]["name"] == "Entrypoint"
    # Entrypoint node must still reference the entrypoint district
    ep_nodes = [n for n in g["nodes"] if n["district"] == "entrypoint"]
    assert ep_nodes, "No nodes assigned to Entrypoint district"


def test_referential_integrity_after_merge_fold():
    """Every node.district must point to an existing district id after merge/fold."""
    raw = analyze(FIXTURE)
    g = to_city_graph(raw, "demo/mini", "2026-06-22T00:00:00Z")
    CityGraph.model_validate(g)
    district_ids = {d["id"] for d in g["districts"]}
    violations = [
        (n["id"], n["district"])
        for n in g["nodes"]
        if n["district"] not in district_ids
    ]
    assert not violations, (
        f"Nodes with invalid district references after merge/fold: {violations}"
    )
