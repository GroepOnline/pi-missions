"""Offline contract for the compiled pi-missions preview build context."""

import json
from pathlib import Path
import shlex
import unittest


ROOT = Path(__file__).resolve().parents[1]
IGNORE = ROOT / "preview/Dockerfile.dockerignore"
DOCKERFILE = ROOT / "preview/Dockerfile"
LOCAL_DENY = [
    "**/.git",
    "**/.env",
    "**/.env.*",
    "**/.pi",
    "**/.ssh",
    "**/*.pem",
    "**/*.key",
    "**/*.p12",
    "**/*.pfx",
    "**/*.db",
    "**/*.db-wal",
    "**/*.db-journal",
    "**/*.db-shm",
    "**/*.sqlite",
    "**/*.sqlite3",
    "**/node_modules",
    "**/.venv",
    "**/__pycache__",
    "**/.pytest_cache",
    "**/.cache",
    "**/*.log",
    "**/*.tgz",
    "**/*.tsbuildinfo",
]


def expected_rules(manifest, config):
    if manifest["scripts"]["build"] != (
        "cross-env NODE_OPTIONS=--max-old-space-size=4096 tsup && node scripts/copy-build-assets.mjs"
    ):
        raise ValueError("review context for changed compile/build asset inputs")
    if manifest["scripts"].get("prepare") != "husky" or any(
        name in manifest["scripts"] for name in ("prepack", "postpack")
    ):
        raise ValueError("review context for changed packaging lifecycle")
    if config.get("extends") or "references" in config:
        raise ValueError("review context for additional TypeScript project inputs")
    if "dist" not in manifest["files"]:
        raise ValueError("review context for changed generated package output")
    inputs = set(manifest["files"]) - {"dist"}
    inputs.update({
        ".gitignore", ".npmignore", "package.json", "package-lock.json",
        "tsconfig.json", "tsup.config.ts", "scripts/copy-build-assets.mjs",
        "preview/smoke.sh",
    })
    directories = {path.split("/", 1)[0] for path in config["include"]}
    if any("/" not in path or "*" in path.split("/", 1)[0] for path in config["include"]):
        raise ValueError("review context for unsupported TypeScript include pattern")
    parents = {
        parent.as_posix()
        for path in inputs | directories
        for parent in Path(path).parents
        if parent != Path(".")
    }
    rules = ["**"]
    for path in sorted(inputs | directories | parents):
        rules.append(f"!{path}")
        if path in directories:
            rules.append(f"!{path}/**")
        elif path in parents:
            rules.append(f"{path}/**")
    return rules + LOCAL_DENY


def context_contract(manifest, config, dockerfile, ignore, root):
    local_copy = []
    for line in dockerfile.splitlines():
        if line.strip().lower().startswith(("copy ", "add ")):
            parts = shlex.split(line)
            if not any(p.startswith("--from=") for p in parts):
                local_copy.append(parts[1:])
    if local_copy != [
        ["package.json", "package-lock.json", "./"], [".", "."],
        ["preview/smoke.sh", "./smoke.sh"],
    ]:
        raise ValueError("review context for changed local build inputs")
    rules = [line.strip() for line in ignore.splitlines()
             if line.strip() and not line.startswith("#")]
    if rules != expected_rules(manifest, config):
        raise ValueError("context must match source/compiler/package inputs")
    for path in ("src/index.ts", "src/cli/index.ts", "src/database/schema.sql",
                 "scripts/copy-build-assets.mjs", "tsup.config.ts"):
        if not (root / path).is_file():
            raise ValueError(f"missing required build input: {path}")


class PreviewContextTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads((ROOT / "package.json").read_text())
        self.config = json.loads((ROOT / "tsconfig.json").read_text())
        self.dockerfile = DOCKERFILE.read_text()
        self.ignore = IGNORE.read_text() if IGNORE.exists() else ""

    def test_exact_repository_contract(self):
        context_contract(self.manifest, self.config, self.dockerfile, self.ignore, ROOT)

    def test_missing_source_or_lock_rejected(self):
        for line in ("!src/**", "!tests/**", "!package-lock.json", "!scripts/copy-build-assets.mjs"):
            with self.subTest(line=line), self.assertRaises(ValueError):
                context_contract(self.manifest, self.config, self.dockerfile,
                                 self.ignore.replace(f"{line}\n", ""), ROOT)

    def test_missing_database_exclusion_or_late_reopen_rejected(self):
        for ignore in (self.ignore.replace("**/*.db\n", ""),
                       self.ignore + "!src/mission.db\n"):
            with self.assertRaises(ValueError):
                context_contract(self.manifest, self.config, self.dockerfile, ignore, ROOT)

    def test_build_or_tsconfig_changes_require_context_review(self):
        self.manifest["scripts"]["build"] = "node scripts/new-build.mjs"
        with self.assertRaises(ValueError):
            context_contract(self.manifest, self.config, self.dockerfile, self.ignore, ROOT)
        self.manifest = json.loads((ROOT / "package.json").read_text())
        self.config["include"].append("generated/**/*.ts")
        with self.assertRaises(ValueError):
            context_contract(self.manifest, self.config, self.dockerfile, self.ignore, ROOT)

    def test_new_copy_requires_context_review(self):
        with self.assertRaises(ValueError):
            context_contract(self.manifest, self.config,
                             self.dockerfile + "\nCOPY examples/ ./examples/\n",
                             self.ignore, ROOT)


if __name__ == "__main__":
    unittest.main()
