#!/usr/bin/env node
// The license gate for npm dependencies, and for everything the Gradle builds download. Fails
// when any of them carries a license outside licenses/allowlist.yml: npm's production
// dependencies against the "ship" scope, and npm's development dependencies and Gradle's test
// dependencies and plugins against the "dev" scope.
//
// What ships with the Android modules is checked against "ship" by `./gradlew licensee`. The
// Swift package has no dependencies. See ADRs 0014 and 0023.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { componentsWithCode, gradleRows, recordProblems } from "./gradle.mjs";
import { evaluate, flattenReport, loadAllowlist, loadCurations } from "./lib.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const allowlist = loadAllowlist(join(repoRoot, "licenses/allowlist.yml"));
const curations = loadCurations(join(repoRoot, "licenses/curations.yml"));
const today = new Date().toISOString().slice(0, 10);

function report(flag) {
  // --recursive is essential: without it the dependencies of workspace packages are skipped.
  const result = spawnSync("pnpm", ["licenses", "list", "--json", "--recursive", flag], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    throw new Error(`pnpm licenses list ${flag} failed`);
  }
  try {
    return flattenReport(JSON.parse(result.stdout));
  } catch {
    throw new Error(
      `pnpm licenses list ${flag} did not return JSON:\n${result.stdout.slice(0, 400)}`,
    );
  }
}

let failed = false;

const recorded = JSON.parse(readFileSync(join(repoRoot, "licenses/gradle.json"), "utf8"));
const metadata = readFileSync(join(repoRoot, "gradle/verification-metadata.xml"), "utf8");
for (const problem of recordProblems(recorded, componentsWithCode(metadata))) {
  failed = true;
  console.error(`licenses/gradle.json: ${problem}. Run pnpm gradle:lock.`);
}

for (const [source, scope, rows] of [
  ["npm", "ship", report("--prod")],
  ["npm", "dev", report("--dev")],
  ["Gradle", "dev", gradleRows(recorded)],
]) {
  const { violations, problems } = evaluate({ rows, scope, allowlist, curations, today });
  for (const problem of problems) {
    failed = true;
    console.error(`licenses/curations.yml: ${problem}`);
  }
  if (violations.length > 0) {
    failed = true;
    console.error(
      `\n${violations.length} ${source} package(s) fail the "${scope}" license allowlist:`,
    );
    for (const item of violations) {
      console.error(`  ${item.name}@${item.version}  ${item.license}  (${item.why})`);
    }
  } else {
    console.log(`${source}, ${scope}: ${rows.length} package(s) checked, all allowed.`);
  }
}

if (failed) {
  console.error(
    "\nRemove the dependency, or record a reviewed correction or dated exception in licenses/curations.yml.",
  );
  process.exit(1);
}
