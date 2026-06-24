#!/usr/bin/env python3
"""Static-analysis preview: parse a Python repo into a city + call-tree.

Two passes: (1) index every class/method globally; (2) build function nodes,
resolving calls — including `var = Class(); var.method()` and `self.x = Class()`
delegation — so the call tree is accurate enough to walk like a pipeline.
Uses Jedi for cross-file type-inferred call resolution (with naive AST fallback).
Emits files (city), nodes (functions w/ code, libs, resolved ordered calls,
return expression), and entry points (with descriptions).
"""
import ast
import json
import subprocess
import sys
import textwrap
from pathlib import Path

try:
    import jedi
    _JEDI_AVAILABLE = True
except ImportError:
    _JEDI_AVAILABLE = False

ROUTE_HINTS = ("route", "get", "post", "put", "delete", "patch", "command",
               "websocket", "task", "callback")
NOTABLE_METHODS = {
    "create", "embeddings", "embed", "completions", "complete", "generate",
    "generate_content", "invoke", "predict", "encode", "similarity", "rerank",
    "transform", "fit", "fit_transform", "dot", "array", "dataframe", "read_csv",
    "loads", "load", "dumps", "dump", "get", "post", "put", "request",
    "run", "check_output", "iter_commits", "clone", "execute", "query",
}
TRANSFORM_RULES = [
    (("embed", "encode", "vectoriz"), "embeddings (vectors)"),
    (("chunk", "split"), "text chunks"),
    (("summar",), "summary text"),
    (("retriev", "search", "rank", "rerank"), "retrieved results"),
    (("score", "judge", "eval", "grade"), "scores"),
    (("parse", "load", "read"), "parsed data"),
    (("generat", "build", "create", "compose", "make", "render", "format", "tweet"), "generated output"),
    (("save", "write", "store", "persist"), "persisted"),
]


def leading_summary(source, tree):
    doc = ast.get_docstring(tree)
    if doc:
        return doc.strip().splitlines()[0][:160]
    block = []
    for ln in source.splitlines():
        s = ln.strip()
        if s.startswith("#"):
            text = s.lstrip("#").strip().strip("━—-= •").strip()
            if text and not set(text) <= {"━", "—", "-", "=", "•"}:
                block.append(text)
        elif s == "" and not block:
            continue
        else:
            break
    return block[0][:160] if block else ""


def complexity(node):
    score = 1
    for n in ast.walk(node):
        if isinstance(n, (ast.If, ast.For, ast.While, ast.ExceptHandler,
                          ast.With, ast.BoolOp, ast.IfExp, ast.comprehension)):
            score += 1
    return score


def call_names(node):
    out = set()
    for n in ast.walk(node):
        if isinstance(n, ast.Call):
            f = n.func
            if isinstance(f, ast.Name):
                out.add(f.id)
            elif isinstance(f, ast.Attribute):
                out.add(f.attr)
    return out


def annot(a):
    try:
        return ast.unparse(a) if a is not None else ""
    except Exception:
        return ""


def transform_label(name, returns, doc):
    if returns and returns not in ("None", "NoneType"):
        return returns
    low = name.lower()
    for keys, label in TRANSFORM_RULES:
        if any(k in low for k in keys):
            return label
    return doc[:60] if doc else "data"


def humanize(qual):
    name = qual.split(".")[-1].lstrip("_")
    out = []
    for i, ch in enumerate(name):
        if ch == "_":
            out.append(" ")
        elif ch.isupper() and i > 0 and name[i - 1].islower():
            out.append(" " + ch.lower())
        else:
            out.append(ch)
    return "".join(out).strip() or qual


def decorator_names(node):
    out = []
    for d in getattr(node, "decorator_list", []):
        for sub in ast.walk(d):
            if isinstance(sub, ast.Name):
                out.append(sub.id)
            elif isinstance(sub, ast.Attribute):
                out.append(sub.attr)
    return out


_HTTP_METHODS = {"get", "post", "put", "delete", "patch", "head", "options", "websocket"}


def _extract_route_label(fn_node, router_prefixes: dict) -> str | None:
    """Return 'METHOD /full/path' for a route-decorated function, or None.

    Handles patterns like:
      @app.post("/path")        → "POST /path"
      @router.get("/items")     → "GET /prefix/items"  (if router has a prefix)
      @app.route("/x")          → None (generic 'route', no HTTP method)
    Skips gracefully on dynamic/missing args.
    """
    for d in getattr(fn_node, "decorator_list", []):
        # We only handle Call decorators: @something(...)
        if not isinstance(d, ast.Call):
            continue
        func = d.func
        # Must be an attribute call: @obj.method(...)
        if not isinstance(func, ast.Attribute):
            continue
        method_name = func.attr.lower()
        if method_name not in _HTTP_METHODS:
            continue
        # Extract the path: first positional string-literal arg
        path = None
        if d.args:
            first = d.args[0]
            if isinstance(first, ast.Constant) and isinstance(first.value, str):
                path = first.value
        if path is None:
            # Try keyword arg 'path'
            for kw in d.keywords:
                if kw.arg == "path" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                    path = kw.value.value
                    break
        if path is None:
            continue  # can't extract path
        # Resolve router prefix
        obj = func.value
        var_name = obj.id if isinstance(obj, ast.Name) else None
        prefix = router_prefixes.get(var_name, "") if var_name else ""
        full_path = (prefix.rstrip("/") + "/" + path.lstrip("/")).rstrip("/") or "/"
        if path == "/" or not prefix:
            full_path = prefix.rstrip("/") + path if prefix else path
        return f"{method_name.upper()} {full_path}"
    return None


def _scan_router_prefixes(tree) -> dict:
    """Scan module-level assignments for APIRouter(prefix=...) and return var→prefix map."""
    prefixes = {}
    for node in tree.body:
        if not isinstance(node, ast.Assign):
            continue
        if not isinstance(node.value, ast.Call):
            continue
        call = node.value
        # Match: varname = APIRouter(...) or varname = FastAPI(...) etc.
        func = call.func
        fname = None
        if isinstance(func, ast.Name):
            fname = func.id
        elif isinstance(func, ast.Attribute):
            fname = func.attr
        if fname not in ("APIRouter", "Router", "Blueprint"):
            continue
        # Extract prefix keyword
        prefix = ""
        for kw in call.keywords:
            if kw.arg == "prefix" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                prefix = kw.value.value
                break
        for t in node.targets:
            if isinstance(t, ast.Name):
                prefixes[t.id] = prefix
    return prefixes


def is_main_guard(test):
    return (isinstance(test, ast.Compare) and isinstance(test.left, ast.Name)
            and test.left.id == "__name__")


def entry_kind(name, decos, in_main, has_route):
    if has_route:
        return "route/command"
    if name == "main":
        return "main()"
    if name in in_main:
        return "__main__"
    return None


def _collect_module_registries(tree, fromimp, defs_index, class_methods):
    """Scan top-level Assign/AnnAssign nodes for dict/list/tuple/set literals
    whose values are Name or Attribute references to in-repo defs.

    Returns:
        dict[str, list[str]]  — var_name -> [resolved_node_ids, ...]
    """
    registries = {}
    for node in tree.body:
        # Support both: _X = {...} and _X: SomeType = {...}
        if isinstance(node, ast.Assign):
            targets = node.targets
            value = node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            targets = [node.target] if node.target else []
            value = node.value
        else:
            continue

        # Collect candidate elements from dict values, or list/tuple/set elements
        elements = []
        if isinstance(value, ast.Dict):
            # Dict values can be class/function refs
            elements = [v for v in value.values if v is not None]
        elif isinstance(value, (ast.List, ast.Tuple, ast.Set)):
            elements = list(value.elts)
        else:
            continue

        # Resolve each element that is a Name or Attribute ref
        resolved_ids = []
        for elem in elements:
            rid = None
            if isinstance(elem, ast.Name):
                # Direct name: check fromimp then defs_index
                local_name = elem.id
                if local_name in fromimp:
                    # fromimp maps to "module.name" — try to resolve via defs_index by bare name
                    full_ref = fromimp[local_name]
                    bare = full_ref.split(".")[-1]
                    rid = defs_index.get(local_name) or defs_index.get(bare)
                else:
                    rid = defs_index.get(local_name)
            elif isinstance(elem, ast.Attribute):
                rid = defs_index.get(elem.attr)
            if rid is not None:
                resolved_ids.append(rid)

        if not resolved_ids:
            continue

        # Store by each target name
        for t in targets:
            if isinstance(t, ast.Name):
                registries[t.id] = resolved_ids
            elif isinstance(t, ast.Attribute) and isinstance(t.value, ast.Name):
                # e.g. self._HANDLERS = {...} at module level (unusual, but guard it)
                registries[t.attr] = resolved_ids

    return registries


def _dotted_parts(func):
    parts, cur = [], func
    while isinstance(cur, ast.Attribute):
        parts.append(cur.attr)
        cur = cur.value
    if isinstance(cur, ast.Name):
        parts.append(cur.id)
    parts.reverse()
    return parts


def external_calls(node, alias, fromimp):
    found = []
    for n in ast.walk(node):
        if not isinstance(n, ast.Call):
            continue
        f = n.func
        if isinstance(f, ast.Name):
            if f.id in fromimp:
                found.append(fromimp[f.id] + "()")
        elif isinstance(f, ast.Attribute):
            parts = _dotted_parts(f)
            if len(parts) < 2:
                continue
            root, method = parts[0], parts[-1]
            if root in alias:
                found.append(alias[root] + "." + ".".join(parts[1:]) + "()")
            elif method.lower() in NOTABLE_METHODS:
                found.append(".".join(parts) + "()")
    seen, out = set(), []
    for c in found:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out[:6]


def return_expr(node):
    best, bl = "", -1
    for n in ast.walk(node):
        if isinstance(n, ast.Return) and n.value is not None and getattr(n, "lineno", 0) > bl:
            bl = n.lineno
            try:
                best = ast.unparse(n.value)
            except Exception:
                best = ""
    return best[:80]


def _ctor_class(call, fromimp, class_methods):
    f = call.func
    cname = f.id if isinstance(f, ast.Name) else (f.attr if isinstance(f, ast.Attribute) else None)
    if not cname:
        return None
    if cname in fromimp:
        cname = fromimp[cname].split(".")[-1]
    return cname if cname in class_methods else None


def _base_key(expr):
    if isinstance(expr, ast.Name):
        return expr.id
    if isinstance(expr, ast.Attribute) and isinstance(expr.value, ast.Name) and expr.value.id == "self":
        return "self." + expr.attr
    return None


def local_var_types(node, fromimp, class_methods):
    lv = {}
    for n in ast.walk(node):
        if isinstance(n, ast.Assign) and isinstance(n.value, ast.Call):
            cls = _ctor_class(n.value, fromimp, class_methods)
            if not cls:
                continue
            for t in n.targets:
                if isinstance(t, ast.Name):
                    lv[t.id] = cls
                elif isinstance(t, ast.Attribute) and isinstance(t.value, ast.Name) and t.value.id == "self":
                    lv["self." + t.attr] = cls
    return lv


_DEFERRED_ATTRS = {
    "add_task", "submit", "create_task", "run_in_executor", "apply_async",
    "delay", "add_job", "enqueue", "spawn", "ensure_future", "call_soon",
    "add_done_callback",
}

_DEFERRED_KWARGS = {"target", "func"}


def _resolve_func_ref(f, lv, class_methods, defs_index):
    """Resolve an ast.Name or ast.Attribute function reference to an internal id."""
    if isinstance(f, ast.Name):
        return defs_index.get(f.id)
    if isinstance(f, ast.Attribute):
        bk = _base_key(f.value)
        if bk and bk in lv:
            tid = class_methods.get(lv[bk], {}).get(f.attr)
            if tid is not None:
                return tid
        return defs_index.get(f.attr)
    return None


def _registry_call_targets(call, module_registries, class_methods, defs_index):
    """If *call* is a registry-dispatch call (REGISTRY[key]() or REGISTRY[key].method()),
    return all possible target node ids. Returns [] if not a registry-dispatch call.

    Patterns handled:
      REGISTRY[x]()             -> all registered class/func ids
      REGISTRY[x].method()      -> for each registered class, resolve .method
      REGISTRY[x].method(...)() -> same (chained)
    """
    f = call.func
    # Pattern A: REGISTRY[x]()
    if isinstance(f, ast.Subscript) and isinstance(f.value, ast.Name):
        reg_name = f.value.id
        if reg_name in module_registries:
            targets = []
            seen = set()
            for rid in module_registries[reg_name]:
                if rid not in seen:
                    seen.add(rid)
                    targets.append(rid)
                # If this is a class id (bare class name in class_methods), also add
                # its constructor and all methods so the class is reachable via flow.
                class_part = rid.split("::")[-1]  # e.g. "PdfParser" or "process"
                if "." not in class_part and class_part in class_methods:
                    for method_id in class_methods[class_part].values():
                        if method_id not in seen:
                            seen.add(method_id)
                            targets.append(method_id)
            return targets

    # Pattern B: REGISTRY[x].method()
    if isinstance(f, ast.Attribute):
        obj = f.value
        method_name = f.attr
        if isinstance(obj, ast.Subscript) and isinstance(obj.value, ast.Name):
            reg_name = obj.value.id
            if reg_name in module_registries:
                targets = []
                for rid in module_registries[reg_name]:
                    # rid may be "file.py::ClassName" or "file.py::func"
                    # Try to resolve .method on each registered class
                    class_part = rid.split("::")[-1]  # e.g. "ClassName" or "ClassName.method"
                    base_class = class_part.split(".")[0]
                    method_id = class_methods.get(base_class, {}).get(method_name)
                    if method_id:
                        targets.append(method_id)
                    else:
                        # fall back to defs_index by method name
                        mid = defs_index.get(method_name)
                        if mid:
                            targets.append(mid)
                # De-dupe while preserving order
                seen = set()
                out = []
                for t in targets:
                    if t not in seen:
                        seen.add(t)
                        out.append(t)
                return out

    return []


def ordered_resolved(node, lv, class_methods, defs_index, self_id, module_registries=None):
    """Naive AST-based call resolver. Used as per-call fallback when Jedi is unavailable or errors."""
    if module_registries is None:
        module_registries = {}
    calls = []
    for n in ast.walk(node):
        if isinstance(n, ast.Call):
            calls.append((getattr(n, "lineno", 0), getattr(n, "col_offset", 0), n))
    calls.sort(key=lambda x: (x[0], x[1]))
    ids = []

    def _append(tid):
        if tid and tid != self_id and (not ids or ids[-1] != tid):
            ids.append(tid)

    for _, _, call in calls:
        f = call.func

        # --- registry-dispatch resolution (subscript on known registry) ---
        reg_targets = _registry_call_targets(call, module_registries, class_methods, defs_index)
        for rt in reg_targets:
            _append(rt)
        if reg_targets:
            # Skip further resolution for this call — it's a registry dispatch
            # (still process deferred/kwarg patterns below though, they apply to different calls)
            continue

        # --- existing direct-call resolution ---
        tid = _resolve_func_ref(f, lv, class_methods, defs_index)
        if tid and tid != self_id and (not ids or ids[-1] != tid):
            ids.append(tid)

        # --- deferred/scheduler call: inspect positional args for func references ---
        is_deferred = False
        if isinstance(f, ast.Attribute) and f.attr in _DEFERRED_ATTRS:
            is_deferred = True
        elif isinstance(f, ast.Name) and f.id in _DEFERRED_ATTRS:
            is_deferred = True

        if is_deferred:
            for arg in call.args:
                if isinstance(arg, (ast.Name, ast.Attribute)):
                    atid = _resolve_func_ref(arg, lv, class_methods, defs_index)
                    if atid and atid != self_id and (not ids or ids[-1] != atid):
                        ids.append(atid)

        # --- target=/func= kwargs for threading.Thread, Process, partial, etc. ---
        for kw in call.keywords:
            if kw.arg in _DEFERRED_KWARGS:
                kv = kw.value
                if isinstance(kv, (ast.Name, ast.Attribute)):
                    ktid = _resolve_func_ref(kv, lv, class_methods, defs_index)
                    if ktid and ktid != self_id and (not ids or ids[-1] != ktid):
                        ids.append(ktid)
    return ids


def _jedi_query_pos(func_node):
    """Return (line, col) to query for the called name in a Call's func AST node.

    - ast.Attribute (obj.method) → query at the attribute name end position
    - ast.Name (bare function) → query at name start
    - ast.Call (chained calls, e.g. factory()(args)) → recurse on inner func
    """
    if isinstance(func_node, ast.Attribute):
        # end_lineno/end_col_offset point past the last char of the attr name;
        # back up 1 col to land on the last char of the identifier.
        return (getattr(func_node, "end_lineno", func_node.lineno),
                max(0, getattr(func_node, "end_col_offset", func_node.col_offset) - 1))
    if isinstance(func_node, ast.Name):
        return (func_node.lineno, func_node.col_offset)
    if isinstance(func_node, ast.Call):
        return _jedi_query_pos(func_node.func)
    # Subscript, lambda, etc. — no useful position
    return None


def _is_in_repo(path_obj, repo_root):
    """True if path_obj is inside repo_root and NOT inside a venv/site-packages."""
    try:
        rel = path_obj.relative_to(repo_root)
        parts = rel.parts
        return not any(p in (".venv", "venv", "site-packages", "typeshed", "__pypackages__")
                       or p.startswith("python3") for p in parts)
    except ValueError:
        return False


def jedi_resolved(file_abs, rel, func_ast_node, script, by_loc, repo_root,
                  self_id, lv, class_methods, defs_index, module_registries=None):
    """Resolve ordered call ids for *func_ast_node* using Jedi goto().

    For each ast.Call in the function body (in source order):
      1. Compute the query position from the call's func node.
      2. Call script.goto(line, col, follow_imports=True).
      3. Filter to definitions whose module_path is inside repo_root (not venv).
      4. Look up by_loc[(rel_def, d.line)] → node_id.
      5. Fall back to naive ordered_resolved for that call on Jedi error.

    Deferred-call positional args and target=/func= kwargs are also resolved
    (by querying their positions via Jedi, with naive fallback).
    """
    if module_registries is None:
        module_registries = {}
    calls = []
    for n in ast.walk(func_ast_node):
        if isinstance(n, ast.Call):
            calls.append((getattr(n, "lineno", 0), getattr(n, "col_offset", 0), n))
    calls.sort(key=lambda x: (x[0], x[1]))

    ids = []

    def _append(tid):
        if tid and tid != self_id and (not ids or ids[-1] != tid):
            ids.append(tid)

    def _jedi_lookup(line, col):
        """Query Jedi goto at (line, col) and return first in-repo node_id or None."""
        try:
            defs = script.goto(line, col + 1, follow_imports=True)
            for d in defs:
                if d.module_path is None:
                    continue
                mp = Path(d.module_path)
                if not _is_in_repo(mp, repo_root):
                    continue
                try:
                    rel_def = mp.relative_to(repo_root).as_posix()
                except ValueError:
                    continue
                nid = by_loc.get((rel_def, d.line))
                if nid:
                    return nid
        except Exception:
            pass
        return None

    def _naive_call_tid(call_node):
        """Single-call naive resolve (for fallback)."""
        return _resolve_func_ref(call_node.func, lv, class_methods, defs_index)

    for _, _, call in calls:
        f = call.func

        # --- registry-dispatch resolution (subscript on known registry) ---
        reg_targets = _registry_call_targets(call, module_registries, class_methods, defs_index)
        if reg_targets:
            for rt in reg_targets:
                _append(rt)
            # Skip Jedi/naive for this call — it's a registry dispatch (Jedi can't cross it anyway)
            continue

        pos = _jedi_query_pos(f)
        if pos is not None:
            nid = _jedi_lookup(pos[0], pos[1])
            if nid:
                _append(nid)
            else:
                # Jedi returned nothing or no in-repo hit — fall back to naive for this call
                _append(_naive_call_tid(call))
        else:
            _append(_naive_call_tid(call))

        # --- deferred/scheduler call: inspect positional args for func references ---
        is_deferred = False
        if isinstance(f, ast.Attribute) and f.attr in _DEFERRED_ATTRS:
            is_deferred = True
        elif isinstance(f, ast.Name) and f.id in _DEFERRED_ATTRS:
            is_deferred = True

        if is_deferred:
            for arg in call.args:
                if isinstance(arg, (ast.Name, ast.Attribute)):
                    apos = _jedi_query_pos(arg) if isinstance(arg, ast.Attribute) else (
                        (arg.lineno, arg.col_offset) if isinstance(arg, ast.Name) else None)
                    if apos:
                        anid = _jedi_lookup(apos[0], apos[1])
                        if anid:
                            _append(anid)
                        else:
                            _append(_resolve_func_ref(arg, lv, class_methods, defs_index))
                    else:
                        _append(_resolve_func_ref(arg, lv, class_methods, defs_index))

        # --- target=/func= kwargs for threading.Thread, Process, partial, etc. ---
        for kw in call.keywords:
            if kw.arg in _DEFERRED_KWARGS:
                kv = kw.value
                if isinstance(kv, (ast.Name, ast.Attribute)):
                    kpos = (kv.lineno, kv.col_offset)
                    knid = _jedi_lookup(kpos[0], kpos[1])
                    if knid:
                        _append(knid)
                    else:
                        _append(_resolve_func_ref(kv, lv, class_methods, defs_index))

    return ids


def git_churn(repo):
    churn = {}
    try:
        out = subprocess.run(
            ["git", "-C", str(repo), "log", "--since=90.days", "--name-only", "--pretty=format:"],
            capture_output=True, text=True, timeout=20).stdout
        for line in out.splitlines():
            line = line.strip()
            if line.endswith(".py"):
                churn[line] = churn.get(line, 0) + 1
    except Exception:
        pass
    return churn


def analyze(repo):
    import time
    _t0 = time.time()

    repo = repo.resolve()
    churn = git_churn(repo)
    py_files = [p for p in repo.rglob("*.py")
                if not any(part in ("venv", ".venv", "site-packages", "node_modules",
                                    "__pycache__", "build", "dist")
                           or part.startswith(".") for part in p.relative_to(repo).parts)]
    parsed = []
    # Also store abs path alongside each entry for Jedi
    parsed_paths = []
    for path in sorted(py_files):
        rel = path.relative_to(repo).as_posix()
        try:
            src = path.read_text(encoding="utf-8")
            tree = ast.parse(src)
        except Exception:
            continue
        pkg = str(Path(rel).parent) if str(Path(rel).parent) != "." else "(root)"
        parsed.append((rel, src, tree, pkg, "test" in rel.lower()))
        parsed_paths.append(path)

    # PASS 1 — global indexes
    defs_index, class_methods, class_self = {}, {}, {}
    for rel, src, tree, pkg, is_test in parsed:
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                defs_index[node.name] = f"{rel}::{node.name}"
            elif isinstance(node, ast.ClassDef):
                defs_index[node.name] = f"{rel}::{node.name}"
                m = {}
                for mm in node.body:
                    if isinstance(mm, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        mid = f"{rel}::{node.name}.{mm.name}"
                        defs_index[mm.name] = mid
                        m[mm.name] = mid
                class_methods[node.name] = m
    for rel, src, tree, pkg, is_test in parsed:
        fi = {}
        for nd in ast.walk(tree):
            if isinstance(nd, ast.ImportFrom) and nd.module:
                for a in nd.names:
                    fi[a.asname or a.name] = f"{nd.module}.{a.name}"
        for node in tree.body:
            if isinstance(node, ast.ClassDef):
                sa = {}
                for mm in node.body:
                    if isinstance(mm, (ast.FunctionDef, ast.AsyncFunctionDef)) and mm.name == "__init__":
                        for n in ast.walk(mm):
                            if isinstance(n, ast.Assign) and isinstance(n.value, ast.Call):
                                cls = _ctor_class(n.value, fi, class_methods)
                                if not cls:
                                    continue
                                for t in n.targets:
                                    if isinstance(t, ast.Attribute) and isinstance(t.value, ast.Name) and t.value.id == "self":
                                        sa["self." + t.attr] = cls
                class_self[node.name] = sa

    # Build by_loc: (rel_path_posix, lineno) -> node_id for every function/method
    # This maps Jedi definition locations back to our internal node ids.
    by_loc = {}
    for rel, src, tree, pkg, is_test in parsed:
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                by_loc[(rel, node.lineno)] = f"{rel}::{node.name}"
            elif isinstance(node, ast.ClassDef):
                for mm in node.body:
                    if isinstance(mm, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        by_loc[(rel, mm.lineno)] = f"{rel}::{node.name}.{mm.name}"

    # Build Jedi project + per-file Script cache (one project, one script per file)
    jedi_scripts = {}  # abs_path -> jedi.Script
    _jedi_proj = None
    if _JEDI_AVAILABLE:
        try:
            _jedi_proj = jedi.Project(str(repo))
            for path, (rel, src, tree, pkg, is_test) in zip(parsed_paths, parsed):
                try:
                    jedi_scripts[str(path)] = jedi.Script(
                        code=src, path=str(path), project=_jedi_proj)
                except Exception:
                    pass
        except Exception:
            _jedi_proj = None

    # PASS 2 — build nodes
    file_records, nodes = [], []
    for (rel, src, tree, pkg, is_test), path in zip(parsed, parsed_paths):
        alias, fromimp = {}, {}
        for nd in ast.walk(tree):
            if isinstance(nd, ast.Import):
                for a in nd.names:
                    alias[a.asname or a.name.split(".")[0]] = a.name
            elif isinstance(nd, ast.ImportFrom) and nd.module:
                for a in nd.names:
                    fromimp[a.asname or a.name] = f"{nd.module}.{a.name}"
        in_main = set()
        for node in tree.body:
            if isinstance(node, ast.If) and is_main_guard(node.test):
                in_main |= call_names(node)
        router_prefixes = _scan_router_prefixes(tree)
        # Collect module-level registries (dict/list/set literals with in-repo refs)
        _module_registries = _collect_module_registries(tree, fromimp, defs_index, class_methods)
        loc = len([l for l in src.splitlines() if l.strip()])
        funcs, classes, imports = [], [], set()
        _script = jedi_scripts.get(str(path))

        def make_fn(node, qual, owner=None):
            decos = decorator_names(node)
            has_route = any(any(h in d.lower() for h in ROUTE_HINTS) for d in decos)
            fid = f"{rel}::{qual}"
            ek = entry_kind(node.name, decos, in_main, has_route)
            ds = ast.get_docstring(node)
            doc1 = ds.strip().splitlines()[0][:80] if ds else ""
            full_doc = ds.strip()[:240] if ds else ""
            returns = annot(node.returns)
            params = [a.arg + (": " + annot(a.annotation) if a.annotation else "")
                      for a in node.args.args if a.arg not in ("self", "cls")]
            try:
                code = textwrap.dedent(
                    "\n".join(src.splitlines()[node.lineno - 1:(node.end_lineno or node.lineno)]))
                if len(code) > 4000:
                    code = code[:4000] + "\n# … (truncated)"
            except Exception:
                code = ""
            lv = local_var_types(node, fromimp, class_methods)
            if owner and owner in class_self:
                lv = {**class_self[owner], **lv}
            route_label = _extract_route_label(node, router_prefixes) if has_route else None
            # Use Jedi resolver when available, fall back to naive per-call
            if _script is not None:
                call_ids = jedi_resolved(
                    str(path), rel, node, _script, by_loc, repo,
                    fid, lv, class_methods, defs_index,
                    module_registries=_module_registries)
            else:
                call_ids = ordered_resolved(node, lv, class_methods, defs_index, fid,
                                            module_registries=_module_registries)
            rec = {"id": fid, "name": qual, "file": rel, "package": pkg, "code": code,
                   "line": node.lineno, "is_test": is_test,
                   "loc": (node.end_lineno or node.lineno) - node.lineno + 1,
                   "complexity": complexity(node), "returns": returns, "params": params,
                   "doc": doc1, "full_doc": full_doc,
                   "transform": transform_label(node.name, returns, doc1),
                   "ret_expr": return_expr(node),
                   "ordered_call_ids": call_ids,
                   "libs": external_calls(node, alias, fromimp), "entry_kind": ek,
                   "route": route_label}
            return rec

        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                rec = make_fn(node, node.name)
                funcs.append({k: rec[k] for k in ("id", "name", "line", "loc", "complexity")})
                nodes.append(rec)
            elif isinstance(node, ast.ClassDef):
                methods = []
                for m in node.body:
                    if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        rec = make_fn(m, f"{node.name}.{m.name}", node.name)
                        methods.append({k: rec[k] for k in ("id", "name", "line", "loc", "complexity")})
                        nodes.append(rec)
                classes.append({"id": f"{rel}::{node.name}", "name": node.name,
                                "line": node.lineno, "methods": methods})
        for nd in ast.walk(tree):
            if isinstance(nd, ast.ImportFrom) and nd.module:
                imports.add(nd.module.split(".")[-1])
            elif isinstance(nd, ast.Import):
                for a in nd.names:
                    imports.add(a.name.split(".")[-1])
        fcx = sum(f["complexity"] for f in funcs) + sum(
            m["complexity"] for c in classes for m in c["methods"]) or 1
        file_records.append({"id": rel, "name": Path(rel).name, "package": pkg, "path": rel,
                             "loc": loc, "complexity": fcx, "summary": leading_summary(src, tree),
                             "churn": churn.get(rel, 0), "is_test": is_test,
                             "functions": funcs, "classes": classes, "_imports": sorted(imports)})

    stems = {Path(f["path"]).stem: f["id"] for f in file_records}
    import_edges = []
    for f in file_records:
        for imp in f.pop("_imports"):
            if imp in stems and stems[imp] != f["id"]:
                import_edges.append({"source": f["id"], "target": stems[imp]})

    indeg = {n["id"]: 0 for n in nodes}
    # Build a map from class-node-id (e.g. "rel.py::ClassName") to its method node ids,
    # so that when a call targets a class (constructor call), we can redirect to its methods.
    _class_node_to_methods = {}
    for n in nodes:
        # method ids look like "rel.py::ClassName.method_name"
        if "::" in n["id"]:
            qual = n["id"].split("::", 1)[1]  # e.g. "ClassName.method_name"
            if "." in qual:
                rel_part = n["id"].split("::")[0]
                class_name = qual.split(".")[0]
                class_node_id = f"{rel_part}::{class_name}"
                _class_node_to_methods.setdefault(class_node_id, []).append(n["id"])

    flow_edges = []
    for n in nodes:
        for tgt in n["ordered_call_ids"]:
            if tgt in indeg:
                flow_edges.append({"source": n["id"], "target": tgt})
                indeg[tgt] += 1
            elif tgt in _class_node_to_methods:
                # tgt is a class id (constructor call) — add edges to all its methods
                for method_id in _class_node_to_methods[tgt]:
                    if method_id in indeg:
                        flow_edges.append({"source": n["id"], "target": method_id})
                        indeg[method_id] += 1
        n["out"] = sorted(set(n["ordered_call_ids"]))

    repo_mods = set(stems) | {p for f in file_records for p in Path(f["path"]).parts[:-1]}
    for n in nodes:
        n["libs"] = [c for c in n["libs"]
                     if c.split(".")[0] == "self" or c.split(".")[0] not in repo_mods]
        prim = n["libs"][0] if n["libs"] else ""
        n["desc"] = n.get("doc") or (humanize(n["name"]) + (f" — calls {prim}" if prim else ""))
        n["entry_desc"] = n.get("full_doc") or n["desc"]

    for n in nodes:
        if n["entry_kind"] is None and indeg[n["id"]] == 0 and not n["is_test"] and "." not in n["name"]:
            n["entry_kind"] = "uncalled"
        n["is_entry"] = n["entry_kind"] is not None

    _elapsed = time.time() - _t0
    return {
        "repo": repo.name, "files": file_records, "nodes": nodes,
        "import_edges": import_edges, "flow_edges": flow_edges,
        "entry_points": [n["id"] for n in nodes if n["is_entry"] and not n["is_test"]],
        "stats": {"files": len(file_records), "functions": len(nodes),
                  "edges": len(flow_edges), "loc": sum(f["loc"] for f in file_records),
                  "entries": sum(1 for n in nodes if n["is_entry"] and not n["is_test"]),
                  "analyze_seconds": round(_elapsed, 2)},
    }


if __name__ == "__main__":
    target = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    g = analyze(target)
    (Path(__file__).parent / "graph.json").write_text(json.dumps(g, indent=2))
    print(f"{g['stats']['files']} files, {g['stats']['functions']} fns, "
          f"{g['stats']['entries']} entry points, {g['stats']['edges']} edges")
