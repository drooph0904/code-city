"""Map the proven analyzer's output to the City Graph contract (file-building nodes)."""
from collections import defaultdict

from app.schema import CityGraph
from .classify import CATEGORY_COLOR, category, health_score, normalize


def _entry_kind(raw_kind: str):
    if raw_kind and "route" in raw_kind:
        return "route"
    if raw_kind and "command" in raw_kind:
        return "command"
    if raw_kind in ("main()", "__main__"):
        return "main"
    return None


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
        entry_points.append({
            "id": nid, "label": n.get("name", nid.split("::")[-1]),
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

    nodes = []
    for f in files:
        fid = f["id"]
        path, pkg = f["path"], f.get("package", "(root)")
        cat = category(path, pkg, libs_by_file[path])
        fin, fout = fan_in[fid], fan_out[fid]
        basename = path.rsplit("/", 1)[-1]
        dead = fin == 0 and fid not in entry_files and basename not in ("__init__.py", "__main__.py")
        funcs = nodes_by_file.get(path, [])
        nodes.append({
            "id": fid, "kind": "file", "name": f["name"], "file": path, "package": pkg,
            "district": pkg,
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

    # districts: one per package; category = most common among its files
    pkg_files = defaultdict(list)
    for n in nodes:
        pkg_files[n["package"]].append(n)
    districts = []
    for pkg, members in sorted(pkg_files.items()):
        cats = [m["category"] for m in members]
        dom = max(set(cats), key=cats.count)
        districts.append({
            "id": pkg, "name": pkg, "category": dom,
            "members": [m["id"] for m in members], "color": CATEGORY_COLOR[dom],
        })

    graph = {
        "repo": label, "generatedAt": generated_at, "languages": ["python"],
        "nodes": nodes, "edges": edges, "districts": districts,
        "entryPoints": entry_points, "flows": [],
        "stats": {
            "files": len(nodes), "functions": len([n for n in raw["nodes"] if n["file"] in file_ids]),
            "edges": len(edges), "loc": sum(n["loc"] for n in nodes),
            "entryPoints": len(entry_points),
        },
    }
    return CityGraph.model_validate(graph).model_dump(by_alias=True)
