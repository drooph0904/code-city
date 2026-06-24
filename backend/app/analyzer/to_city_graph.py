"""Map the proven analyzer's output to the City Graph contract (file-building nodes)."""
from collections import defaultdict

from app.schema import CityGraph
from .classify import CATEGORY_COLOR, category, health_score, normalize

# ---------------------------------------------------------------------------
# Role-based district mapping (artifact spec)
# ---------------------------------------------------------------------------
_DISTRICT_RULES: list[tuple[str, str, str, str]] = [
    # (district_id,  display_name,  theme_category, token_test)
    # token_test is matched against `path + " " + pkg` (lowercased)
    ("entrypoint",  "Entrypoint",   "frontend", ""),          # handled by is_entry_main flag
    ("api",         "API Gateway",  "api",      ""),          # handled by cat=="api"
    ("rag",         "RAG Pipeline", "ai",       ""),          # handled by cat=="ai"
    ("ingestion",   "Ingestion",    "data",     ""),          # handled below
    ("evaluation",  "Evaluation",   "core",     ""),          # handled below
    ("datacore",    "Data & Core",  "infra",    ""),          # catch-all (legacy; replaced by folder-fallback)
]

_INGEST_TOKENS = ("ingest", "chunk", "pdf", "loader", "parse", "extract")
_EVAL_TOKENS   = ("eval", "metric", "benchmark")

# ---------------------------------------------------------------------------
# Folder-fallback district helpers
# ---------------------------------------------------------------------------
# Path segments that are too generic to use as a district name.
_SKIP_SEGMENTS = frozenset({
    "app", "src", "backend", "lib", "frontend", "packages", "pkg",
    "__init__", "__pycache__", ".",
})

# Known pretty-name overrides (folder segment → display name).
# "domain" → "Models" aligns with DDD; "settings" → "Core"; others stay literal Title Case.
_FOLDER_PRETTY: dict[str, str] = {
    "db":           "DB",
    "api":          "API",
    "repositories": "Repositories",
    "repository":   "Repository",
    "schemas":      "Schemas",
    "schema":       "Schemas",
    "domain":       "Models",
    "dependencies": "Dependencies",
    "dependency":   "Dependencies",
    "settings":     "Core",
    "errors":       "Errors",
    "error":        "Errors",
    "queries":      "Queries",
    "query":        "Queries",
    "models":       "Models",
    "model":        "Models",
    "services":     "Services",
    "service":      "Services",
    "resources":    "Resources",
    "resource":     "Resources",
    "migrations":   "Migrations",
    "migration":    "Migrations",
    "utils":        "Utils",
    "util":         "Utils",
    "helpers":      "Helpers",
    "helper":       "Helpers",
    "core":         "Core",
    "config":       "Config",
    "tests":        "Tests",
}

# Palette for folder-fallback districts (cycled deterministically by sorted id).
_FOLDER_PALETTE = [
    "#B388FF",  # violet
    "#F2A93B",  # amber
    "#35D0E8",  # cyan
    "#3FD08A",  # green
    "#4D8DF0",  # blue
    "#8B93AD",  # slate
]

# Role district ids — these keep their fixed semantic colors.
_ROLE_DISTRICT_IDS = frozenset({"entrypoint", "api", "rag", "ingestion", "evaluation", "frontend_zone"})


def _folder_district(path: str, cat: str) -> tuple[str, str, str]:
    """Derive (district_id, display_name, theme_category) from the file's immediate
    parent folder when no semantic role matched.

    Walk the path segments from right to left, skipping non-meaningful ones, and
    use the first meaningful segment as the district key.  Falls back to ("core",
    "Core", cat) when every segment is non-meaningful (e.g. a root-level file).
    """
    # Split on both / and \\ for safety; drop the filename itself.
    parts = path.replace("\\", "/").split("/")
    # Remove the filename (last element).
    parts = parts[:-1]
    # Walk from right to left to find the nearest meaningful segment.
    folder_id = "core"
    for seg in reversed(parts):
        seg_lower = seg.lower()
        if seg_lower and seg_lower not in _SKIP_SEGMENTS:
            folder_id = seg_lower
            break
    pretty = _FOLDER_PRETTY.get(folder_id, folder_id.replace("_", " ").title())
    return (folder_id, pretty, cat)


def _role_district(path: str, pkg: str, cat: str, is_entry_main: bool) -> tuple[str, str, str]:
    """Return (district_id, display_name, theme_category) for a file.

    Precedence (first match wins):
      1. Entrypoint  — is_entry_main is True
      2. API Gateway — file category is "api"
      3. RAG Pipeline — file category is "ai"
      4. Ingestion   — path/pkg contains ingest/chunk/pdf/loader/parse/extract tokens
      5. Evaluation  — path/pkg contains eval/metric/benchmark tokens
      6. frontend cat → "Frontend" district (frontend category catch-all)
      7. Folder-fallback — derive district from the file's immediate parent folder
    """
    hay = f"{path} {pkg}".lower()
    if is_entry_main:
        return ("entrypoint", "Entrypoint", "frontend")
    if cat == "api":
        return ("api", "API Gateway", "api")
    if cat == "ai":
        return ("rag", "RAG Pipeline", "ai")
    if any(t in hay for t in _INGEST_TOKENS):
        return ("ingestion", "Ingestion", "data")
    if any(t in hay for t in _EVAL_TOKENS):
        return ("evaluation", "Evaluation", "core")
    if cat == "frontend":
        return ("frontend_zone", "Frontend", "frontend")
    # Step 7: folder-fallback instead of a single "Data & Core" blob
    return _folder_district(path, cat)


def _entry_kind(raw_kind: str):
    if raw_kind and "route" in raw_kind:
        return "route"
    if raw_kind and "command" in raw_kind:
        return "command"
    if raw_kind in ("main()", "__main__"):
        return "main"
    return None


_FLOW_MAX_FILES = 12  # cap distinct-file path length after dedup
_FLOW_MAX_NODES = 60  # BFS exploration budget (function-node visits)


def _humanize(name: str) -> str:
    """Convert snake_case function name to a readable description."""
    return name.replace("_", " ").strip()


def _node_desc(n: dict) -> str:
    """Get the best one-line description for a function node, trimmed to 160 chars."""
    desc = (n.get("desc") or n.get("transform") or _humanize(n.get("name", ""))).strip()
    return desc[:160]


def _compute_flows(entry_points: list, raw_by_id: dict, file_ids: set) -> list:
    """BFS-trace call graph from each entry point to produce an ordered file path.

    For each entry point:
      - Walk ordered_call_ids transitively (BFS, cap at _FLOW_MAX_NODES function-node visits).
        visited_nodes is keyed by function node-id to prevent infinite loops.
      - Map each visited function node → its file id (split on first '::').
      - Keep only file_ids in the non-test set.
      - Prepend the entry point's own file as the first hop.
      - FULL dedup: record files in first-visit order; skip any file already seen
        (seen_files set). This eliminates all repeats (not just consecutive),
        so deeper pipeline stages fill the remaining slots.
      - Cap to _FLOW_MAX_FILES DISTINCT files after dedup.
      - Emit a Flow only if the path spans >= 2 distinct files.
      - Populate description (entry node's entry_desc/desc) and steps (per-file
        representative function node info, aligned 1:1 with path).
    """
    flows = []
    for ep in entry_points:
        ep_id = ep["id"]
        ep_label = ep["label"]
        ep_file = ep["node"]  # file id of the entry point

        # BFS — visited_nodes prevents revisiting function nodes (no infinite loops)
        visited_nodes: set[str] = set()
        queue = [ep_id]
        # ordered_files: distinct files in first-visit order (full dedup)
        ordered_files: list[str] = []
        seen_files: set[str] = set()
        # Track first function node seen per file for step labels/descs
        first_node_for_file: dict[str, dict] = {}

        # Add entry file first
        ep_node = raw_by_id.get(ep_id)
        if ep_file in file_ids:
            ordered_files.append(ep_file)
            seen_files.add(ep_file)
            if ep_node is not None:
                first_node_for_file[ep_file] = ep_node

        node_count = 0
        while queue and node_count < _FLOW_MAX_NODES:
            nid = queue.pop(0)
            if nid in visited_nodes:
                continue
            visited_nodes.add(nid)
            node_count += 1
            n = raw_by_id.get(nid)
            if n is None:
                continue
            for callee_id in n.get("ordered_call_ids", []):
                if callee_id in visited_nodes:
                    continue
                # Map to file
                callee_file = callee_id.split("::", 1)[0]
                if callee_file in file_ids and callee_file not in seen_files:
                    # First visit to this file — record it
                    ordered_files.append(callee_file)
                    seen_files.add(callee_file)
                    callee_node = raw_by_id.get(callee_id)
                    if callee_node is not None:
                        first_node_for_file[callee_file] = callee_node
                # Only traverse INTO non-test files — test doubles (resolved via
                # Jedi) must not act as transit hops or consume the node budget.
                if callee_file in file_ids:
                    queue.append(callee_id)

        # Cap to _FLOW_MAX_FILES distinct files
        ordered_files = ordered_files[:_FLOW_MAX_FILES]

        if len(ordered_files) >= 2:
            # Build description from entry node
            entry_n = ep_node or {}
            raw_desc = (entry_n.get("entry_desc") or entry_n.get("desc") or "").strip()
            description = raw_desc[:200]

            # Build steps aligned 1:1 with path
            steps = []
            for i, fid in enumerate(ordered_files):
                node = first_node_for_file.get(fid, {})
                if i == 0:
                    step_label = ep_label
                else:
                    step_label = node.get("name") or fid.rsplit("/", 1)[-1]
                step_desc = _node_desc(node) if node else ""
                steps.append({
                    "file": fid,
                    "label": step_label,
                    "desc": step_desc,
                })

            flows.append({
                "id": ep_id,
                "name": ep_label,
                "entryPoint": ep_id,
                "path": ordered_files,
                "description": description,
                "steps": steps,
            })
    return flows


def to_city_graph(raw: dict, label: str, generated_at: str) -> dict:
    files = [f for f in raw["files"] if not f.get("is_test")]
    file_ids = {f["id"] for f in files}
    nodes_by_file = defaultdict(list)
    for n in raw["nodes"]:
        nodes_by_file[n["file"]].append(n)

    # import edges between kept files
    edges = []
    fan_in = defaultdict(int)
    fan_out = defaultdict(int)
    for e in raw["import_edges"]:
        s, t = e["source"], e["target"]
        if s in file_ids and t in file_ids and s != t:
            edges.append({"from": s, "to": t, "kind": "import", "weight": 1})
            fan_out[s] += 1
            fan_in[t] += 1

    # build real entry points first (skip "uncalled" and other non-real entry kinds)
    raw_by_id = {n["id"]: n for n in raw["nodes"]}
    entry_node_ids = set(raw.get("entry_points", []))
    entry_points = []
    for nid in sorted(entry_node_ids):
        f_id = nid.split("::", 1)[0]
        if f_id not in file_ids:
            continue
        n = raw_by_id.get(nid, {})
        kind = _entry_kind(n.get("entry_kind", ""))
        if kind is None:
            continue
        # For route entries use route label (e.g. "POST /api/chat") if available
        if kind == "route" and n.get("route"):
            label = n["route"]
        else:
            label = n.get("name", nid.split("::")[-1])
        entry_points.append({
            "id": nid, "label": label,
            "kind": kind, "node": f_id,
        })

    # derive entry_files from real entries only (so "uncalled" files don't flip dead→live)
    entry_files = {ep["node"] for ep in entry_points}

    # aggregate per-file libs + traffic (function fan-out) for category/weight
    libs_by_file = defaultdict(set)
    calls_by_file = defaultdict(int)
    for n in raw["nodes"]:
        libs_by_file[n["file"]].update(n.get("libs", []))
        calls_by_file[n["file"]] += len(n.get("out", []))
    max_traffic = max(
        [fan_in[f["id"]] + fan_out[f["id"]] + calls_by_file[f["path"]] for f in files],
        default=0,
    )
    max_churn = max([f.get("churn", 0) for f in files], default=0)

    # Collect entry_node_ids to determine is_entry_main per file
    main_entry_files: set[str] = set()
    for nid in entry_node_ids:
        f_id = nid.split("::", 1)[0]
        n = raw_by_id.get(nid, {})
        if _entry_kind(n.get("entry_kind", "")) == "main":
            main_entry_files.add(f_id)

    nodes = []
    for f in files:
        fid = f["id"]
        path, pkg = f["path"], f.get("package", "(root)")
        cat = category(path, pkg, libs_by_file[path])
        fin, fout = fan_in[fid], fan_out[fid]
        basename = path.rsplit("/", 1)[-1]
        dead = fin == 0 and fid not in entry_files and basename not in ("__init__.py", "__main__.py")
        is_entry_main = fid in main_entry_files or basename == "main.py"
        district_id, _district_name, _theme_cat = _role_district(path, pkg, cat, is_entry_main)
        nodes.append({
            "id": fid, "kind": "file", "name": f["name"], "file": path, "package": pkg,
            "district": district_id,
            "loc": f.get("loc", 0), "complexity": f.get("complexity", 0),
            "fanIn": fin, "fanOut": fout,
            "exports": len(f.get("functions", [])) + len(f.get("classes", [])),
            "category": cat,
            "health": health_score(f.get("complexity", 0), f.get("churn", 0), dead),
            "trafficWeight": round(normalize(fin + fout + calls_by_file[path], max_traffic), 3),
            "churn": round(normalize(f.get("churn", 0), max_churn), 3),
            "dead": dead,
            "code": (f.get("summary") or "")[:4000],
            "depth": "deep",
        })

    # districts: role-based (artifact spec) — fixed themed color per district_id;
    # folder-fallback districts get a deterministic cycling palette color.
    district_info: dict[str, tuple[str, str]] = {}  # id -> (name, theme_category)
    district_members: dict[str, list[str]] = defaultdict(list)
    for n in nodes:
        did = n["district"]
        # Recompute the district name/category from the function (guaranteed consistent)
        path, pkg = n["file"], n["package"]
        cat = n["category"]
        is_entry_main = did == "entrypoint"
        _, dname, dcat = _role_district(path, pkg, cat, is_entry_main)
        district_info[did] = (dname, dcat)
        district_members[did].append(n["id"])

    # ---------------------------------------------------------------------------
    # POST-PROCESS: merge/fold folder-fallback districts only.
    # Role districts are untouched throughout.
    # ---------------------------------------------------------------------------

    # Step 1: Merge folder districts that share the same display name.
    # For each group of folder districts with the same display name, pick a
    # canonical id (most files; tie → alphabetical) and re-home the others.
    folder_ids = [did for did in district_members if did not in _ROLE_DISTRICT_IDS]
    # Build display-name → list of folder district ids
    name_to_folder_ids: dict[str, list[str]] = defaultdict(list)
    for did in folder_ids:
        dname, _ = district_info[did]
        name_to_folder_ids[dname].append(did)

    # Build redirect map: non-canonical id → canonical id
    redirect: dict[str, str] = {}
    for dname, dids in name_to_folder_ids.items():
        if len(dids) <= 1:
            continue
        # Canonical = most members; tie-break alphabetically (smallest id)
        canonical = sorted(dids, key=lambda d: (-len(district_members[d]), d))[0]
        for did in dids:
            if did != canonical:
                redirect[did] = canonical
                # Merge members into canonical
                district_members[canonical].extend(district_members[did])
                del district_members[did]
                del district_info[did]

    # Step 2: Fold folder districts with < 3 files into "core".
    # Ensure a "core" district info exists (may not yet if the repo has no core/ folder).
    CORE_ID = "core"
    CORE_NAME = "Core"
    for did in list(district_members.keys()):
        if did in _ROLE_DISTRICT_IDS:
            continue
        if len(district_members[did]) < 3:
            if did == CORE_ID:
                continue  # already core — fine as-is (tiny core stays core)
            redirect[did] = CORE_ID
            if CORE_ID not in district_info:
                # Use the category of the absorbed district as seed
                district_info[CORE_ID] = (CORE_NAME, district_info[did][1])
            # Use "core" category for Core district display name consistency
            district_info[CORE_ID] = (CORE_NAME, district_info[CORE_ID][1])
            district_members[CORE_ID].extend(district_members[did])
            del district_members[did]
            del district_info[did]

    # Apply redirect to all node district fields
    node_id_set = {n["id"] for n in nodes}
    for n in nodes:
        target = redirect.get(n["district"])
        if target is not None:
            n["district"] = target

    # Step 3: Re-assign distinct palette colors to final folder-fallback districts.
    folder_district_ids = sorted(
        did for did in district_members if did not in _ROLE_DISTRICT_IDS
    )
    folder_color_map = {
        did: _FOLDER_PALETTE[i % len(_FOLDER_PALETTE)]
        for i, did in enumerate(folder_district_ids)
    }

    districts = []
    for did in sorted(district_members.keys()):
        dname, dcat = district_info[did]
        if did in _ROLE_DISTRICT_IDS:
            color = CATEGORY_COLOR[dcat]
        else:
            color = folder_color_map[did]
        districts.append({
            "id": did, "name": dname, "category": dcat,
            "members": district_members[did], "color": color,
        })

    # ---------------------------------------------------------------------------
    # Compute flows: for each entry point, BFS-trace ordered_call_ids to get
    # the sequence of file-ids the request flows through.
    # ---------------------------------------------------------------------------
    flows = _compute_flows(entry_points, raw_by_id, file_ids)

    graph = {
        "repo": label, "generatedAt": generated_at, "languages": ["python"],
        "nodes": nodes, "edges": edges, "districts": districts,
        "entryPoints": entry_points, "flows": flows,
        "stats": {
            "files": len(nodes), "functions": len([n for n in raw["nodes"] if n["file"] in file_ids]),
            "edges": len(edges), "loc": sum(n["loc"] for n in nodes),
            "entryPoints": len(entry_points),
        },
    }
    return CityGraph.model_validate(graph).model_dump(by_alias=True)
