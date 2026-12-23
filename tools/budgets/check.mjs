#!/usr/bin/env node
// Checks what Raincoat adds to an app against specs/budgets.yaml:
//
//   node tools/budgets/check.mjs web android
//   node tools/budgets/check.mjs ios
//
// The web package must have been built, and the Android modules staged (stage.mjs does both). The
// Swift package is built here, on macOS. See docs/adr/0022-size-budgets.md.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { repoRoot } from "../release/lib.mjs";
import { measureAndroid } from "./android.mjs";
import { measureIos } from "./ios.mjs";
import { compare, kilobytes } from "./lib.mjs";
import { measureWeb } from "./web.mjs";

const MEASURES = { web: measureWeb, android: measureAndroid, ios: measureIos };

const platforms = process.argv.slice(2);
if (platforms.length === 0 || platforms.some((platform) => !(platform in MEASURES))) {
  console.error(`usage: check.mjs <platform>..., from ${Object.keys(MEASURES).join(", ")}`);
  process.exit(2);
}

const budgets = parse(readFileSync(join(repoRoot, "specs/budgets.yaml"), "utf8"));
let failed = false;
for (const platform of platforms) {
  const rows = compare(await MEASURES[platform](), budgets[platform] ?? {});
  console.log(`\n${platform}`);
  for (const { name, bytes, budget, problem } of rows) {
    const size = bytes === undefined ? "" : kilobytes(bytes);
    const of = budget === undefined ? "" : `of ${kilobytes(budget)}`;
    console.log(`  ${name.padEnd(28)}${size.padStart(10)} ${of.padEnd(13)} ${problem ?? ""}`);
    if (problem) failed = true;
  }
}
if (failed) {
  console.error(
    "\nMake it smaller, or change specs/budgets.yaml and say in the pull request what the size buys.",
  );
  process.exit(1);
}
