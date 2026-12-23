#!/usr/bin/env node
// Writes the tree of the Swift mirror repository, raincoat-ui/design-system-swift:
//
//   node tools/release/swift-mirror.mjs <out-dir> [<archive.tar.gz>]
//
// With a second path, it also packs the tree into one file.
//
// SwiftPM needs Package.swift at the root of a repository, so the Swift package is mirrored
// to a repository of its own. The mirror is exactly this tree; nothing there is edited by hand.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { commitTime, repoRoot } from "./lib.mjs";

/** What the mirror holds, as [path in this repository, path in the mirror]. */
export const MIRRORED = [
  ["packages/ios/Package.swift", "Package.swift"],
  ["packages/ios/Sources", "Sources"],
  ["packages/ios/Tests", "Tests"],
  ["packages/ios/README.md", "README.md"],
  ["packages/ios/CHANGELOG.md", "CHANGELOG.md"],
  ["LICENSE", "LICENSE"],
];

const NOTICE = `Raincoat for SwiftUI
Copyright 2026 The Raincoat authors

This repository is a mirror. It is generated from
https://github.com/raincoat-ui/design-system, where issues and pull requests belong.
`;

export function writeMirror(out, root = repoRoot) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [from, to] of MIRRORED) {
    // The changelog does not exist before the first versioned release.
    if (!existsSync(join(root, from)) && to === "CHANGELOG.md") continue;
    cpSync(join(root, from), join(out, to), { recursive: true });
  }
  writeFileSync(join(out, "NOTICE"), NOTICE);
}

/** Every path under `dir`, and `dir` itself, relative to its parent, in one fixed order. */
function paths(dir) {
  const below = readdirSync(dir, { recursive: true, withFileTypes: true }).map((entry) => ({
    path: join(entry.parentPath, entry.name),
    isDirectory: entry.isDirectory(),
  }));
  return [{ path: dir, isDirectory: true }, ...below].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * Packs a mirror tree into one file. The order, times, modes, and owners are fixed, so that the
 * file is the same whenever, wherever, and by whomever it is built.
 */
export function archiveMirror(tree, file, time) {
  const entries = paths(tree);
  for (const { path, isDirectory } of entries) {
    chmodSync(path, isDirectory ? 0o755 : 0o644);
    utimesSync(path, time, time);
  }
  const parent = dirname(tree);
  const list = entries.map(({ path }) => join(basename(tree), path.slice(tree.length)));
  // GNU tar and the BSD tar of macOS name the owner in different ways.
  const isGnu = spawnSync("tar", ["--version"], { encoding: "utf8" }).stdout.includes("GNU");
  const owner = isGnu
    ? ["--format=ustar", "--owner=0", "--group=0", "--numeric-owner"]
    : ["--format=ustar", "--uid=0", "--gid=0", "--uname=", "--gname="];
  const result = spawnSync(
    "tar",
    [
      "--create",
      "--gzip",
      "--file",
      file,
      ...owner,
      "--directory",
      parent,
      "--no-recursion",
      "--files-from",
      "-",
    ],
    { input: `${list.join("\n")}\n`, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`tar could not write ${file}:\n${result.stderr}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, archive] = process.argv.slice(2);
  if (!out) {
    console.error("usage: swift-mirror.mjs <out-dir> [<archive.tar.gz>]");
    process.exit(2);
  }
  writeMirror(resolve(out));
  console.log(`Swift mirror tree written to ${out}`);
  if (archive) {
    archiveMirror(resolve(out), resolve(archive), commitTime());
    console.log(`and packed into ${archive}`);
  }
}
