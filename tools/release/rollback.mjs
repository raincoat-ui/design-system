#!/usr/bin/env node
// Takes a bad release back, as docs/maintaining/runbook.md describes ("Rolling back"):
//
//   node tools/release/rollback.mjs <bad version> --to <good version> --reason "<why>"
//
// It prints what it would do. With --run it does it. Nothing is ever deleted: builds that already
// use the bad version keep working, and are told which one to use instead.
//
// - npm: every tag that points at the bad version points at the good one again, and the bad one is
//   deprecated. This needs a person who may publish the packages, logged in with `npm login`:
//   the release workflow's trust covers publishing alone.
// - GitHub: the notes of the bad release say so at the top, and a stable release that is gone back
//   to is marked as the latest again. This needs `gh auth login`.
// - Android and iOS: apps name an exact version, so nothing moves by itself. The notes tell them.
//
// --registry <url> does the npm part on another registry and leaves GitHub alone. The rehearsal
// (rehearse-rollback.mjs) uses it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isPrerelease, NPM_PACKAGES, readJson } from "./lib.mjs";

const REPOSITORY = "raincoat-ui/design-system";
const MARK = "> [!CAUTION]";

/**
 * What to run on npm to go from `bad` back to `good`.
 * @param {{name: string, tags: Record<string, string>, versions: string[]}[]} packages what the
 *   registry says of each package now.
 */
export function npmSteps({ bad, good, reason, packages }) {
  const steps = [];
  for (const { name, tags, versions } of packages) {
    if (!versions.includes(bad)) continue;
    const pointing = Object.keys(tags).filter((tag) => tags[tag] === bad);
    if (versions.includes(good)) {
      for (const tag of pointing) steps.push(["dist-tag", "add", `${name}@${good}`, tag]);
    }
    // A package that is new in the bad version has nothing to go back to, so its tag stays. The
    // deprecation still tells everyone who installs it.
    const instead = versions.includes(good) ? ` Use ${good} instead.` : "";
    steps.push(["deprecate", `${name}@${bad}`, `${reason}${instead}`]);
  }
  return steps;
}

/** The notes of a GitHub release that has been taken back. Doing it again changes nothing more. */
export function withdrawnNotes({ notes, good, reason }) {
  const rest = notes.startsWith(MARK) ? notes.replace(/^(?:>.*\n)+\n?/, "") : notes;
  return [MARK, `> Do not use this release. ${reason} Use ${good} instead.`, "", rest].join("\n");
}

function output(command, args, input) {
  const result = spawnSync(command, args, { encoding: "utf8", input });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: "string" },
      reason: { type: "string" },
      registry: { type: "string" },
      run: { type: "boolean", default: false },
    },
  });
  const [bad] = positionals;
  const { to: good, reason, registry, run } = values;
  if (!bad || !good || !reason || bad === good) {
    console.error(
      'usage: rollback.mjs <bad version> --to <good version> --reason "<why>" [--registry <url>] [--run]',
    );
    process.exit(2);
  }
  const where = registry ? ["--registry", registry] : [];
  const packages = NPM_PACKAGES.map((dir) => {
    const { name } = readJson(`${dir}/package.json`);
    const found = JSON.parse(
      output("npm", ["view", name, "dist-tags", "versions", "--json", ...where]),
    );
    return { name, tags: found["dist-tags"], versions: [found.versions].flat() };
  });
  if (!packages.some(({ versions }) => versions.includes(good))) {
    console.error(`${good} is on npm for none of the packages, so there is nothing to go back to.`);
    process.exit(1);
  }

  const steps = npmSteps({ bad, good, reason, packages });
  if (steps.length === 0) console.log(`${bad} is on npm for none of the packages.`);
  for (const step of steps) {
    console.log(
      `npm ${step.map((part) => (part.includes(" ") ? JSON.stringify(part) : part)).join(" ")}`,
    );
    if (run) output("npm", [...step, ...where]);
  }

  if (!registry) {
    const releaseOf = (version) =>
      JSON.parse(output("gh", ["api", `repos/${REPOSITORY}/releases/tags/v${version}`]));
    const change = ({ id }, fields) =>
      output(
        "gh",
        ["api", "-X", "PATCH", `repos/${REPOSITORY}/releases/${id}`, "--input", "-"],
        JSON.stringify(fields),
      );
    const release = releaseOf(bad);
    const body = withdrawnNotes({ notes: release.body ?? "", good, reason });
    console.log(
      `GitHub release v${bad}: its notes begin\n${body.split("\n").slice(0, 2).join("\n")}`,
    );
    if (run) change(release, { body });
    if (!isPrerelease(bad) && !isPrerelease(good)) {
      console.log(`GitHub release v${good}: marked as the latest`);
      if (run) change(releaseOf(good), { make_latest: "true" });
    }
  }
  console.log(run ? "\nDone. Now fix forward." : "\nNothing was changed. Add --run to do this.");
}
