import os
import subprocess
import tempfile
from pathlib import Path


def resolve_repo(repo: str) -> tuple[Path, str]:
    repo = (repo or "").strip()
    if not repo:
        raise ValueError("empty repo")
    looks_remote = (
        repo.startswith(("http://", "https://", "git@"))
        or repo.endswith(".git")
        or (repo.count("/") == 1 and not os.path.exists(os.path.expanduser(repo)))
    )
    if looks_remote:
        url = repo if ("://" in repo or repo.startswith("git@")) else f"https://github.com/{repo}"
        tmp = tempfile.mkdtemp(prefix="cc_")
        r = subprocess.run(["git", "clone", "--depth", "1", url, tmp],
                           capture_output=True, text=True, timeout=180)
        if r.returncode != 0:
            raise ValueError(f"clone failed: {r.stderr.strip()[-200:]}")
        return Path(tmp), repo
    p = Path(os.path.expanduser(repo))
    if not p.is_dir():
        raise ValueError(f"not a directory or repo URL: {repo}")
    return p, p.name
