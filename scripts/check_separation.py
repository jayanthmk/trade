"""Separation check (CI + local): ND, AZ, IC and MC share no code or data; only `core/` is shared.

Fails (exit 1) when
  1. a Python file in `<broker>-live/` names another broker's folder in code (imports, sys.path, file paths; docstrings and comments are ignored),
  2. a file in `core/` imports a module that only exists inside a broker's scripts folder, or names any `<broker>-live` folder in code,
  3. the page's `WORKSPACES` registry entry (js/02-workspaces.js) of one broker reads another broker's `<broker>-live/` files.
Run: python scripts/check_separation.py [--root DIR]
"""
import ast
import re
import sys
from pathlib import Path

BROKERS = ["nd", "az", "ic", "mc"]
# (file, other broker): deliberate, documented exceptions
ALLOW = {
    ("nd-live/scripts/guardrails.py", "az"): "guardrail X1 config: names the other folder so it can verify nothing was imported from it",
    ("az-live/scripts/guardrails.py", "nd"): "guardrail X1 config: names the other folder so it can verify nothing was imported from it",
}


def code_strings(tree):
    """String constants that are not docstrings."""
    docs = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.body \
                and isinstance(n.body[0], ast.Expr) and isinstance(getattr(n.body[0], "value", None), ast.Constant):
            docs.add(id(n.body[0].value))
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docs:
            yield n.lineno, n.value


def imports(tree):
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                yield n.lineno, a.name
        elif isinstance(n, ast.ImportFrom) and n.level == 0:
            yield n.lineno, n.module or ""


def py_files(d: Path):
    for p in sorted(d.rglob("*.py")):
        if not {"__pycache__", "cache", "data"} & set(p.relative_to(d).parts[:-1]):
            yield p


def main(root: Path):
    errs = []
    for b in BROKERS:
        d = root / f"{b}-live"
        if not d.is_dir():
            continue
        for p in py_files(d):
            rel = p.relative_to(root).as_posix()
            tree = ast.parse(p.read_text(), rel)
            for ln, s in code_strings(tree):
                for o in BROKERS:
                    if o != b and re.search(rf"\b{o}-live\b", s) and (rel, o) not in ALLOW:
                        errs.append(f"{rel}:{ln} names {o}-live in code ({s[:60]!r})")
            for ln, m in imports(tree):
                for o in BROKERS:
                    if o != b and m.split(".")[0] in (f"{o}_live", f"{o}-live"):
                        errs.append(f"{rel}:{ln} imports {m}")
    local = {p.stem for b in BROKERS if (root / f"{b}-live/scripts").is_dir() for p in (root / f"{b}-live/scripts").glob("*.py")}
    core = root / "core"
    core_names = {p.stem for p in core.glob("*.py")} if core.is_dir() else set()
    for p in sorted(core.glob("*.py")) if core.is_dir() else []:
        rel = p.relative_to(root).as_posix()
        tree = ast.parse(p.read_text(), rel)
        for ln, m in imports(tree):
            top = m.split(".")[0]
            if top in local and top not in core_names:
                errs.append(f"{rel}:{ln} imports broker-only module {top!r}: pass it in from the broker wrapper instead")
        for ln, s in code_strings(tree):
            if re.search(r"\b(nd|az|ic|mc)-live\b", s):
                errs.append(f"{rel}:{ln} names a broker folder in code ({s[:60]!r})")
    page = next((f for f in sorted((root / "js").glob("*.js")) if "const WORKSPACES = {" in f.read_text()), root / "index.html")
    if page.is_file():
        h = page.read_text()
        i = h.find("const WORKSPACES = {")
        j = h.find("\n};", i) if i >= 0 else -1
        if i >= 0 and j > i:
            block = h[i:j]
            cur = None
            for n, line in enumerate(block.splitlines(), h[:i].count("\n") + 1):
                m = re.match(r"\s{2}([a-z]{2}):\s*\{\s*id:", line)
                if m:
                    cur = m.group(1)
                if cur:
                    for o in BROKERS:
                        if o != cur and f"{o}-live/" in line:
                            errs.append(f"{page.relative_to(root).as_posix()}:{n} WORKSPACES.{cur} reads {o}-live/")
    if errs:
        print("SEPARATION FAILED:")
        for e in errs:
            print("  ", e)
        return 1
    print("separation ok: no cross-broker imports or paths in broker code, core/ imports no broker code, page registry entries read only their own folder")
    return 0


if __name__ == "__main__":
    r = Path(sys.argv[sys.argv.index("--root") + 1]) if "--root" in sys.argv else Path(__file__).resolve().parent.parent
    sys.exit(main(r))
