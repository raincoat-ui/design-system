// Tests for the scripts that run the reference apps in each theme.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { declaredTests, IOS_TESTS, passedTests } from "./ios-tests-ran.mjs";
import { IOS_FILES, switchTheme } from "./ios-theme.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const files = Object.fromEntries(
  Object.entries(IOS_FILES).map(([key, file]) => [key, readFileSync(join(repoRoot, file), "utf8")]),
);

test("the iOS app switches to another theme's product, and nothing else changes", () => {
  const switched = switchTheme(files, "ink");
  for (const key of Object.keys(IOS_FILES)) {
    assert.ok(!switched[key].includes("RaincoatThemeBase"), `${key} still names the base theme`);
    // Only the lines that name the theme differ.
    const before = files[key].split("\n");
    const after = switched[key].split("\n");
    assert.equal(after.length, before.length);
    const changed = after.filter((line, index) => line !== before[index]);
    assert.ok(changed.length > 0, key);
    assert.ok(
      changed.every((line) => /RaincoatThemeInk|\.ink\b/.test(line)),
      key,
    );
  }
  assert.match(switched.project, /productName = RaincoatThemeInk;/);
  assert.match(switched.app, /\.raincoatTheme\(\.ink\)/);
  assert.match(switched.tests, /RaincoatTheme\.ink\.tokens/);
  assert.match(
    switchTheme(files, "my-brand").app,
    /import RaincoatThemeMyBrand\n[\s\S]*\(\.myBrand\)/,
  );
});

test("the base theme changes nothing, and a bad id is refused", () => {
  assert.deepEqual(switchTheme(files, "base"), files);
  assert.throws(() => switchTheme(files, "Ink; rm"), /not a theme id/);
});

test("the iOS tests that a run left out are found", () => {
  const source = `final class CardTests: XCTestCase {
    func testOne() throws {}
    private func launch() {}
    @MainActor
    func testTwo() {}
}
final class ToastTests: XCTestCase {
    func testOne() {}
}`;
  assert.deepEqual(declaredTests([source]), [
    "CardTests testOne",
    "CardTests testTwo",
    "ToastTests testOne",
  ]);
  const output = `Test Case '-[ReferenceAppUITests.CardTests testOne]' failed (61.4 seconds).
2026-12-23T10:52:32Z Test Case '-[ReferenceAppUITests.CardTests testOne]' passed (65.9 seconds).
Test Case '-[ReferenceAppUITests.CardTests testTwo]' started (Iteration 1 of 2).
Test Suite 'ToastTests' failed at 2026-12-23 14:15:15.280.
** TEST EXECUTE SUCCEEDED **`;
  assert.deepEqual([...passedTests(output)], ["CardTests testOne"]);
});

test("every test in the iOS app's sources is counted", () => {
  const directory = join(repoRoot, IOS_TESTS);
  const sources = readdirSync(directory).map((file) => readFileSync(join(directory, file), "utf8"));
  const functions = sources.join("\n").match(/\bfunc test\w*\(/g);
  assert.equal(declaredTests(sources).length, functions.length);
});
