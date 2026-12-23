#!/usr/bin/env node
// Checks the working tree against the releases under the deprecation policy: nothing a release
// offered is removed before its time, and nothing is newly deprecated in a patch release. See
// lib.mjs for the rules and docs/adr/0020-deprecation-tooling.md for why they are so.
//
// It reads the release tags, so it needs the repository's whole history: CI checks out with
// fetch-depth 0, and a shallow clone can run `git fetch --tags --unshallow` first.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { releaseVersion, repoRoot } from "../release/lib.mjs";
import {
  compareVersions,
  deprecationProblems,
  inventory,
  MIGRATIONS_DIR,
  nextVersion,
  parseVersion,
  pendingBump,
} from "./lib.mjs";

/** The paths of a tree that make up its inventory. */
const SOURCES = ["tokens", "specs"];

function git(args, options = {}) {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8", ...options });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed:\n${result.stderr}`);
  }
  return result.stdout;
}

function releases() {
  return git([
    "for-each-ref",
    "--format=%(refname:short)%09%(creatordate:iso-strict)",
    "refs/tags/v*",
  ])
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [tag, date] = line.split("\t");
      return { tag, version: parseVersion(tag), date: new Date(date) };
    })
    .filter(({ version }) => version)
    .sort((a, b) => compareVersions(a.version, b.version));
}

const scratch = mkdtempSync(join(tmpdir(), "raincoat-deprecations-"));
const inventories = new Map();

/** The inventory of a release, from its tag's token source and specs. */
function inventoryAt(tag) {
  if (!inventories.has(tag)) {
    const dir = join(scratch, tag);
    mkdirSync(dir, { recursive: true });
    const present = SOURCES.filter(
      (path) =>
        spawnSync("git", ["cat-file", "-e", `${tag}:${path}`], { cwd: repoRoot }).status === 0,
    );
    if (present.length > 0) {
      const archive = spawnSync("git", ["archive", "--format=tar", tag, ...present], {
        cwd: repoRoot,
        maxBuffer: 256 * 1024 * 1024,
      });
      if (archive.status !== 0) throw new Error(`could not read ${tag}:\n${archive.stderr}`);
      const unpack = spawnSync("tar", ["-x", "-C", dir], { input: archive.stdout });
      if (unpack.status !== 0) throw new Error(`could not unpack ${tag}:\n${unpack.stderr}`);
    }
    inventories.set(tag, inventory(dir));
  }
  return inventories.get(tag);
}

/** The text of each migration note under `dir`. */
function markdownIn(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownIn(path);
    // The README explains the notes, with examples; it is not one.
    const note = entry.name.endsWith(".md") && entry.name !== "README.md";
    return note ? [readFileSync(path, "utf8")] : [];
  });
}

/** Runs the check, and returns the exit code. */
function main() {
  const list = releases();
  if (list.length === 0) {
    if (git(["rev-parse", "--is-shallow-repository"]).trim() === "true") {
      console.error(
        "Deprecations: this clone is shallow and has no release tags to compare with. Run `git fetch --tags --unshallow`, then check again.",
      );
      return 1;
    }
    console.log("Deprecations: nothing has been released yet, so nothing to compare with.");
    return 0;
  }

  const current = releaseVersion();
  const released = list.some(({ version }) => version.text.replace(/^v/, "") === current);
  const changesetDir = join(repoRoot, ".changeset");
  const changesets = readdirSync(changesetDir)
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => readFileSync(join(changesetDir, name), "utf8"));
  const next = nextVersion({ current, released, bump: pendingBump(changesets) });

  const problems = deprecationProblems({
    releases: list,
    inventoryAt,
    current: inventory(repoRoot),
    next,
    notes: markdownIn(join(repoRoot, MIGRATIONS_DIR)),
    now: new Date(),
  });
  const baseline = list.at(-1).tag;
  if (problems.length > 0) {
    console.error(`Deprecations, against ${baseline}:\n`);
    for (const problem of problems) console.error(`  ${problem}\n`);
    console.error(
      `${problems.length} problem(s). The deprecation policy is in docs/adr/0008-lockstep-versioning.md.`,
    );
    return 1;
  }
  console.log(
    `Deprecations: nothing removed or deprecated against ${baseline} breaks the deprecation policy.`,
  );
  return 0;
}

try {
  process.exitCode = main();
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
