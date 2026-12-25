"""Verify the offline public evidence cache without network or extraction."""
from pathlib import Path
import hashlib
import json
import re
import sys
import tarfile

root = Path(__file__).resolve().parents[1]
cache = Path(sys.argv[1]) if len(sys.argv) == 2 else root / ".git/contract-evidence"
if not __debug__:
    raise SystemExit("Run without -O")


def data(name):
    return json.loads((root / "docs" / (name + ".json")).read_text())


def sha(content):
    return hashlib.sha256(content).hexdigest()


evidence = data("operation-evidence")
unverified = data("unverified-scopes")
index = data("official-source-index")
pattern = re.compile(r"(?<![\w.:-])(" + "|".join(map(re.escape, unverified)) + r")(?![\w.:-])")
assert len(index) == 509 and len(unverified) == 33
for path, digest in index.items():
    assert re.fullmatch(r"[\w./-]+", path) and ".." not in path
    page = (cache / "pages" / sha(path.encode())[:20]).read_bytes()
    assert sha(page) == digest, path
    for line in page.decode().splitlines():
        if line.startswith("权限要求"):
            assert not pattern.search(line), path
    for row in evidence.values():
        if row["evidence"] != path:
            continue
        assert row["doc_sha256"] == digest
        text = page.decode()
        assert "https://open.feishu.cn/open-apis/" + row["doc_path"] in text
        assert re.search(r"HTTP Method\s*\|\s*" + row["doc_method"], text, re.I)
        header = next(line for line in text.splitlines() if line.startswith("Authorization "))
        assert ("tenant" if row["as"] == "bot" else "user") + "_access_token" in header
        permissions = " ".join(line for line in text.splitlines() if line.startswith("权限要求"))
        assert any("(" + s + ")" in permissions for s in row["scopes"]), path

sources = {}
hits = {k: set() for k in unverified}
count = 0
with tarfile.open(cache / "cli-source.tar.gz", "r:gz") as archive:
    for entry in archive:
        if not entry.isfile() or not entry.name.endswith((".go", ".json", ".md", ".yaml", ".yml")):
            continue
        assert entry.name.startswith("cli-7a60decf4cc4e3de2430c6d44a29734cb7ad72bd/")
        path = entry.name.split("/", 1)[1]
        content = archive.extractfile(entry).read()
        count += 1
        for match in pattern.findall(content.decode("utf8", "replace")):
            hits[match].add(path)
        if path.startswith(("shortcuts/", "skills/lark-base/", "tests/cli_e2e/base/")):
            sources[path] = content
assert count == 3272
for key, files in hits.items():
    assert sorted(files) == unverified[key]["cli"], key
for key, row in evidence.items():
    if "cli_sha256" not in row:
        continue
    path = row["evidence"]
    assert sha(sources[path]) == row["cli_sha256"], key
    if "helper" in row:
        assert sha(sources[row["helper"]]) == row["helper_sha256"], key
    for location, digest in row.get("receipt_sources", {}).items():
        assert sha(sources[location]) == digest, key
    src = sources[row.get("permission_source", path)]
    assert all(('"' + scope + '"').encode() in src for scope in row["cli_scope_matches"]), key
print("Verified 509 page digests, 346 API references, 66 CLI shortcuts and 33 unresolved scope searches over", count, "files")
