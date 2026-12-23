#!/usr/bin/env node
// Checks that every UI test of the iOS reference app ran and passed:
//
//   node tools/reference/ios-tests-ran.mjs <xcodebuild's output>
//
// xcodebuild alone does not tell. When a test class cannot be set up, XCTest runs none of its
// tests, and with -retry-tests-on-failure xcodebuild has then still reported success: once,
// without 14 of the 60 tests. So this compares the tests in the source with those that passed.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const IOS_TESTS = "apps/reference-ios/ReferenceAppUITests";

/** The tests that Swift sources declare, each as "Class test". */
export function declaredTests(sources) {
  return sources.flatMap((source) => {
    const classes = [...source.matchAll(/^(?:final )?class (\w+): *XCTestCase\b/gm)];
    return classes.flatMap(({ 1: name, index }, position) => {
      const body = source.slice(index, classes[position + 1]?.index);
      return [...body.matchAll(/\bfunc (test\w*)\(\)/g)].map(([, test]) => `${name} ${test}`);
    });
  });
}

/** The tests that passed, at the first try or a later one, by xcodebuild's output. */
export function passedTests(output) {
  const lines = output.matchAll(/Test Case '-\[\w+\.(\w+) (\w+)\]' passed/g);
  return new Set([...lines].map(([, name, test]) => `${name} ${test}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = fileURLToPath(new URL(`../../${IOS_TESTS}`, import.meta.url));
  const sources = readdirSync(directory)
    .filter((file) => file.endsWith(".swift"))
    .map((file) => readFileSync(join(directory, file), "utf8"));
  const declared = declaredTests(sources);
  const passed = passedTests(readFileSync(process.argv[2], "utf8"));
  const missing = declared.filter((test) => !passed.has(test));
  if (declared.length === 0) {
    console.error(`No tests found in ${IOS_TESTS}.`);
    process.exit(1);
  }
  if (missing.length > 0) {
    console.error(`${missing.length} of ${declared.length} tests did not run, or did not pass:`);
    for (const test of missing) console.error(`  ${test}`);
    process.exit(1);
  }
  console.log(`All ${declared.length} tests ran and passed.`);
}
