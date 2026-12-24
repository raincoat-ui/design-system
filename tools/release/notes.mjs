#!/usr/bin/env node
// Writes the notes of a GitHub release to standard output:
//
//   node tools/release/notes.mjs [--npm-pending "<names>"] [--swift-pending]
//
// The changes come from the changelogs that Changesets writes. Because every package has the
// same version, their entries are merged, and an entry that appears in several is shown once.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isPrerelease,
  MAVEN_GROUP,
  releaseVersion,
  repoRoot,
  themeIds,
  VERSIONED,
} from "./lib.mjs";

/** The kinds of change Changesets writes, the most important first, and their headings here. */
const KINDS = [
  ["major", "Major changes"],
  ["minor", "Minor changes"],
  ["patch", "Patch changes"],
];

/**
 * Joins the wrapped lines of an entry, and keeps its paragraphs and the lists in it: GitHub shows
 * every line break in a release's notes.
 */
function unwrap(entry) {
  const lines = [];
  for (const line of entry.split("\n")) {
    const goesOn = lines.length > 0 && lines.at(-1) !== "" && !/^\s*(?:- |$)/.test(line);
    if (goesOn) lines.push(`${lines.pop()} ${line.trim()}`);
    else lines.push(line.trimEnd());
  }
  return lines.join("\n");
}

/** The entries of one version in a changelog written by Changesets, each with its kind. */
export function entries(changelog, version) {
  const start = changelog.split("\n").findIndex((line) => line.trim() === `## ${version}`);
  if (start === -1) return [];
  const lines = changelog.split("\n").slice(start + 1);
  const end = lines.findIndex((line) => line.startsWith("## "));
  const found = [];
  let kind = "patch";
  for (const line of end === -1 ? lines : lines.slice(0, end)) {
    const heading = /^### (Major|Minor|Patch) Changes$/.exec(line.trim());
    if (heading) kind = heading[1].toLowerCase();
    else if (line.startsWith("- ")) found.push({ kind, lines: [line] });
    // Before the first entry there is only text such as "No changes in this release."
    else found.at(-1)?.lines.push(line);
  }
  return found.map((entry) => ({
    kind: entry.kind,
    // Drop the commit hash Changesets puts first.
    text: unwrap(entry.lines.join("\n").trim()).replace(/^- (?:[0-9a-f]{7,}: )?/, ""),
  }));
}

/** The entries of several changelogs, each once, under the most important kind it has in any. */
export function merge(changelogs) {
  const rank = (kind) => KINDS.findIndex(([name]) => name === kind);
  const merged = new Map();
  for (const { kind, text } of changelogs.flat()) {
    const known = merged.get(text);
    if (known === undefined || rank(kind) < rank(known)) merged.set(text, kind);
  }
  return [...merged].map(([text, kind]) => ({ kind, text }));
}

/** The changes as a list, or as a list under a heading for each kind when there are several. */
function changeLines(changes) {
  if (changes.length === 0) return ["- No recorded changes.", ""];
  const groups = KINDS.map(([kind, heading]) => ({
    heading,
    texts: changes.filter((change) => change.kind === kind).map((change) => `- ${change.text}`),
  })).filter((group) => group.texts.length > 0);
  if (groups.length === 1) return [...groups[0].texts, ""];
  return groups.flatMap((group) => [`### ${group.heading}`, "", ...group.texts, ""]);
}

export function notes({
  version,
  changes,
  npmPending = [],
  swiftPending = false,
  themes = themeIds(),
}) {
  const lines = [];
  if (isPrerelease(version)) {
    lines.push("> This is a prerelease. Anything in it may change before 1.0.", "");
  }
  lines.push("## Changes", "", ...changeLines(changes));
  lines.push(
    "## Install",
    "",
    "**React**",
    "",
    "```sh",
    `npm install @raincoat-ui/react@${version} @raincoat-ui/theme-base@${version}`,
    "```",
    "",
  );
  const pascal = (id) =>
    id
      .split("-")
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join("");
  lines.push(
    "**Themes**",
    "",
    "Each theme is a package of its own on every platform. An app installs the one it uses.",
    "",
    "| Theme | npm | Maven | Swift product |",
    "| --- | --- | --- | --- |",
    ...themes.map(
      (id) =>
        `| ${id} | \`@raincoat-ui/theme-${id}\` | \`${MAVEN_GROUP}:theme-${id}\` | \`RaincoatTheme${pascal(id)}\` |`,
    ),
    "",
  );
  if (npmPending.length > 0) {
    lines.push(
      `_Not on npm yet: ${npmPending.join(", ")}. The first publish of a new package name is a manual step._`,
      "",
    );
  }
  lines.push(
    "**Android**",
    "",
    "```kotlin",
    "// settings.gradle.kts, in dependencyResolutionManagement { repositories { … } }",
    'maven { url = uri("https://raincoat-ui.github.io/design-system/maven") }',
    "",
    "// build.gradle.kts",
    `implementation("${MAVEN_GROUP}:ui:${version}")`,
    "```",
    "",
    "**iOS**",
    "",
    "```swift",
    `.package(url: "https://github.com/raincoat-ui/design-system-swift", exact: "${version}")`,
    "```",
    "",
  );
  if (swiftPending) {
    lines.push(
      "_Not in the Swift mirror yet. It follows when the mirror's credential is in place._",
      "",
    );
  }
  lines.push(
    "## Verify",
    "",
    "Every file attached here, and every published artifact, has a provenance attestation:",
    "",
    "```sh",
    "gh attestation verify <file> --repo raincoat-ui/design-system",
    "```",
    "",
    `\`raincoat-${version}.cdx.json\` is the bill of materials: every dependency that ships with the packages, with its license.`,
  );
  return `${lines.join("\n")}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = releaseVersion();
  const pendingAt = process.argv.indexOf("--npm-pending");
  const npmPending =
    pendingAt === -1 ? [] : (process.argv[pendingAt + 1] ?? "").split(/\s+/).filter(Boolean);
  const changelogs = VERSIONED.map((dir) => join(repoRoot, dir, "CHANGELOG.md")).filter(existsSync);
  const changes = merge(changelogs.map((file) => entries(readFileSync(file, "utf8"), version)));
  const swiftPending = process.argv.includes("--swift-pending");
  process.stdout.write(notes({ version, changes, npmPending, swiftPending }));
}
