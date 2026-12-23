import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { parse } from "yaml";
import { MAVEN_ARTIFACTS, readJson, releaseVersion, repoRoot, themeIds } from "../release/lib.mjs";
import { measureAndroid } from "./android.mjs";
import { textBytes } from "./ios.mjs";
import { compare, suggested } from "./lib.mjs";
import { entryPoints } from "./web.mjs";

const scratch = mkdtempSync(join(tmpdir(), "raincoat-budgets-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

test("a size may reach its budget, and not pass it", () => {
  const [within, over] = compare(
    [
      ["button", 12900],
      ["card", 12901],
    ],
    { button: 12900, card: 12900 },
  );
  assert.equal(within.problem, undefined);
  assert.match(over.problem, /over its budget/);
});

test("something new without a budget fails, with one to start from", () => {
  const [row] = compare([["select", 20_000]], {});
  assert.match(row.problem, /has no budget\. Its size suggests 22000/);
  assert.equal(suggested(11_690), 12_900);
});

test("a budget for something that is gone fails, instead of passing forever", () => {
  const rows = compare([["button", 1]], { button: 2, chip: 3 });
  assert.deepEqual(
    rows.filter(({ problem }) => problem).map(({ name }) => name),
    ["chip"],
  );
});

test("every entry point, stylesheet, module, and theme has a budget", () => {
  const budgets = parse(readFileSync(join(repoRoot, "specs/budgets.yaml"), "utf8"));
  const web = entryPoints(readJson("packages/web/package.json")).map(([name]) => name);
  assert.ok(web.includes("button") && web.includes("all components"));
  assert.deepEqual(
    Object.keys(budgets.web).sort(),
    [...web, "ui.css", ...themeIds().map((id) => `theme-${id}.css`)].sort(),
  );
  assert.deepEqual(Object.keys(budgets.android).sort(), [...MAVEN_ARTIFACTS].sort());
});

test("an Android module is measured by its archive, and one that is not staged is an error", () => {
  const version = releaseVersion();
  for (const [index, artifact] of MAVEN_ARTIFACTS.entries()) {
    const dir = join(scratch, "io/github/raincoat-ui", artifact, version);
    mkdirSync(dir, { recursive: true });
    const extension = artifact === "ui" ? "aar" : "jar";
    writeFileSync(join(dir, `${artifact}-${version}.${extension}`), "x".repeat(index + 1));
    writeFileSync(join(dir, `${artifact}-${version}-sources.jar`), "x".repeat(1000));
  }
  assert.deepEqual(
    measureAndroid(scratch),
    MAVEN_ARTIFACTS.map((artifact, index) => [artifact, index + 1]),
  );
  assert.throws(() => measureAndroid(join(scratch, "empty")), /is not staged/);
});

test("the code of a Swift module is the sum of its object files", () => {
  const output = [
    "__TEXT\t__DATA\t__OBJC\tothers\tdec\thex",
    "1200\t80\t0\t9000\t10280\t2828\tCard.swift.o",
    "3400\t10\t0\t100\t3510\tdb6\tToast.swift.o",
    "",
  ].join("\n");
  assert.equal(textBytes(output), 4600);
});
