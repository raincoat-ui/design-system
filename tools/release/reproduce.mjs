#!/usr/bin/env node
// Checks that a release can be reproduced: that building the same commit again gives the same
// files, byte for byte.
//
//   node tools/release/reproduce.mjs
//
// Run it after stage.mjs. It builds the commit a second time from a clone of its own, in a
// directory with another name, in another time zone and language, and with another file mode mask,
// then compares every file with build/release/. A file that differs carries something of the
// machine or the moment it was built in, and nobody could check it against the source.
//
// The staged build must be of a clean checkout: a clone has only what is committed.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { repoRoot } from "./lib.mjs";

/** The SHA-256 of every file under `dir`, by path. */
export function digests(dir) {
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [
        relative(dir, file),
        createHash("sha256").update(readFileSync(file)).digest("hex"),
      ]),
  );
}

/** What keeps two builds from being the same, one line for each file. */
export function differences(first, second) {
  const files = [...new Set([...first.keys(), ...second.keys()])].sort();
  return files.flatMap((file) => {
    if (!second.has(file)) return [`${file} is only in the first build`];
    if (!first.has(file)) return [`${file} is only in the second build`];
    return first.get(file) === second.get(file) ? [] : [`${file} differs`];
  });
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed${result.error ? `: ${result.error}` : ""}`,
    );
  }
  return result.stdout;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const staged = join(repoRoot, "build/release");
  if (!existsSync(join(staged, "release.json"))) {
    console.error("build/release/ is missing. Run node tools/release/stage.mjs first.");
    process.exit(2);
  }
  const git = (...args) =>
    run("git", args, { cwd: repoRoot, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
  const { commit } = JSON.parse(readFileSync(join(staged, "release.json"), "utf8"));
  if (git("rev-parse", "HEAD").trim() !== commit) {
    console.error("build/release/ was built from another commit. Stage it again.");
    process.exit(2);
  }
  if (git("status", "--porcelain").trim() !== "") {
    console.error("There are uncommitted changes, which a second build would not have.");
    process.exit(2);
  }

  const scratch = mkdtempSync(join(tmpdir(), "raincoat second build "));
  const clone = join(scratch, "design system");
  try {
    run("git", ["clone", "--quiet", "--no-checkout", repoRoot, clone]);
    run("git", ["checkout", "--quiet", "--detach", commit], { cwd: clone });
    // Set in this process, and inherited by the build.
    process.umask(0o002);
    const env = { ...process.env, TZ: "Asia/Ho_Chi_Minh", LC_ALL: "C", LANG: "C" };
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], { cwd: clone, env });
    run(process.execPath, ["tools/release/stage.mjs"], { cwd: clone, env });

    const first = digests(staged);
    const problems = differences(first, digests(join(clone, "build/release")));
    if (problems.length > 0) {
      console.error("\nTwo builds of the same commit are not the same:");
      for (const problem of problems) console.error(`  ${problem}`);
      process.exitCode = 1;
    } else {
      console.log(`\nBoth builds of ${commit} gave the same ${first.size} files.`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
