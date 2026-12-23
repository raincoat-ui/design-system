import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { versioned } from "../release/lib.mjs";
import {
  compareVersions,
  deprecationProblems,
  inventory,
  nextVersion,
  parseVersion,
  pendingBump,
  removedItems,
} from "./lib.mjs";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const scratch = [];
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-06-01T00:00:00Z");
const daysAgo = (days) => new Date(NOW.getTime() - days * DAY);

/** An inventory with one token, `radius.none`, deprecated or not, and a component. */
function items({ token = true, deprecated, value = true } = {}) {
  const map = new Map();
  if (token) map.set("token radius.none", { kind: "token", id: "radius.none", deprecated });
  map.set("component dialog", { kind: "component", id: "dialog" });
  map.set("property dialog/dialog.size", {
    kind: "property",
    id: "dialog/dialog.size",
    parent: "component dialog",
  });
  if (value) {
    map.set("value dialog/dialog.size=lg", {
      kind: "value",
      id: "dialog/dialog.size=lg",
      parent: "property dialog/dialog.size",
    });
  }
  return map;
}

/** Releases from [tag, days ago, inventory] triples, and a lookup of their inventories. */
function history(...entries) {
  const byTag = new Map(entries.map(([tag, , inv]) => [tag, inv]));
  return {
    releases: entries.map(([tag, days]) => ({
      tag,
      version: parseVersion(tag),
      date: daysAgo(days),
    })),
    inventoryAt: (tag) => byTag.get(tag),
  };
}

const check = (releases, current, { next, notes = [] } = {}) =>
  deprecationProblems({
    ...releases,
    current,
    next: next && parseVersion(next),
    notes,
    now: NOW,
  });

test("versions order by semantic versioning, prereleases first", () => {
  const sorted = ["v1.0.0", "v0.1.0-next.10", "v0.1.0", "v0.1.0-next.2", "v1.0.0-next.0"]
    .map(parseVersion)
    .sort(compareVersions)
    .map(({ text }) => text);
  assert.deepEqual(sorted, [
    "v0.1.0-next.2",
    "v0.1.0-next.10",
    "v0.1.0",
    "v1.0.0-next.0",
    "v1.0.0",
  ]);
  assert.equal(parseVersion("latest"), undefined);
});

test("the pending changesets decide the next version", () => {
  const changeset = (bump) => `---\n"@raincoat-ui/tokens": ${bump}\n---\n\nWhat changed.\n`;
  assert.equal(pendingBump([changeset("patch"), changeset("minor")]), "minor");
  assert.equal(pendingBump([changeset("major"), changeset("patch")]), "major");
  assert.equal(pendingBump([]), "none");
  assert.equal(nextVersion({ current: "1.2.3", released: true, bump: "minor" }).text, "1.3.0");
  assert.equal(nextVersion({ current: "1.2.3", released: true, bump: "major" }).text, "2.0.0");
  assert.equal(nextVersion({ current: "1.2.3", released: true, bump: "patch" }).text, "1.2.4");
  assert.equal(nextVersion({ current: "1.2.3", released: true, bump: "none" }), undefined);
  // A release pull request has already set the version.
  assert.equal(nextVersion({ current: "2.0.0", released: false, bump: "none" }).text, "2.0.0");
  // A prerelease leads to the version it is a prerelease of.
  assert.equal(
    nextVersion({ current: "2.0.0-next.1", released: true, bump: "patch" }).text,
    "2.0.0-next.1",
  );
});

test("removing a component reports the component, not each of its values", () => {
  const before = items();
  const after = new Map([...before].filter(([key]) => !key.includes("dialog")));
  assert.deepEqual(
    removedItems(before, after).map(({ key }) => key),
    ["component dialog"],
  );
});

test("before 1.0, a removal needs a migration note that mentions it", () => {
  const releases = history(["v0.1.0-next.5", 10, items()]);
  const [problem] = check(releases, items({ token: false }));
  assert.match(problem, /token radius\.none was removed since v0\.1\.0-next\.5/);
  assert.match(problem, /migration note under docs\/migrations\/ that mentions `radius\.none`/);
  assert.deepEqual(
    check(releases, items({ token: false }), { notes: ["Use `radius.sm` for `radius.none`."] }),
    [],
  );
});

test("from 1.0, only what a release shipped as deprecated can be removed", () => {
  const releases = history(["v1.0.0", 200, items()]);
  const [problem] = check(releases, items({ token: false }), {
    next: "2.0.0",
    notes: ["`radius.none`"],
  });
  assert.match(problem, /where it is not deprecated\. Deprecate it instead/);
});

test("from 1.0, a removal waits for a major release, two minor releases and 90 days", () => {
  const deprecated = items({ deprecated: "Use radius.sm instead." });
  const gone = items({ token: false });
  const note = ["Replace `radius.none` with `radius.sm`."];

  // Deprecated in 1.1.0, 200 days ago; 1.2.0 and 1.3.0 followed.
  const ready = history(
    ["v1.0.0", 300, items()],
    ["v1.1.0", 200, deprecated],
    ["v1.2.0", 100, deprecated],
    ["v1.3.0", 50, deprecated],
  );
  assert.deepEqual(check(ready, gone, { next: "2.0.0", notes: note }), []);
  assert.deepEqual(check(ready, gone, { next: "2.0.0-next.0", notes: note }), []);

  const [notMajor] = check(ready, gone, { next: "1.4.0", notes: note });
  assert.match(notMajor, /deprecated in v1\.1\.0, and its removal needs a major release/);

  const [noNote] = check(ready, gone, { next: "2.0.0" });
  assert.match(noNote, /a migration note under docs\/migrations\/ that mentions `radius\.none`/);

  // Only one minor release after the one that deprecated it, and not yet 90 days.
  const early = history(
    ["v1.0.0", 300, items()],
    ["v1.1.0", 40, deprecated],
    ["v1.2.0", 20, deprecated],
  );
  const [tooSoon] = check(early, gone, { next: "2.0.0", notes: note });
  assert.match(tooSoon, /2 minor releases after v1\.1\.0; there has been 1/);
  assert.match(tooSoon, /90 days after v1\.1\.0/);

  // Patch releases do not count as minor releases.
  const patches = history(
    ["v1.1.0", 200, deprecated],
    ["v1.1.1", 150, deprecated],
    ["v1.1.2", 100, deprecated],
  );
  assert.match(check(patches, gone, { next: "2.0.0", notes: note })[0], /there have been 0/);
});

test("from 1.0, something is newly deprecated only in a minor or major release", () => {
  const releases = history(["v1.2.0", 30, items()]);
  const deprecated = items({ deprecated: "Use radius.sm instead." });
  const [problem] = check(releases, deprecated, { next: "1.2.1" });
  assert.match(problem, /token radius\.none is newly deprecated since v1\.2\.0/);
  assert.match(check(releases, deprecated)[0], /no release is pending/);
  assert.deepEqual(check(releases, deprecated, { next: "1.3.0" }), []);
  // Before 1.0 every release may change anything, with notes.
  assert.deepEqual(check(history(["v0.4.0", 30, items()]), deprecated, { next: "0.4.1" }), []);
});

test("the committed tree passes against its own inventory", () => {
  const current = inventory(repoRoot);
  assert.ok(current.has("token color.bg.inverse"));
  assert.ok(current.has("value button.variant=primary"));
  assert.ok(current.has("property typography/heading.level"));
  const releases = history(["v1.0.0", 10, current]);
  assert.deepEqual(check(releases, current, { next: "1.0.1" }), []);
});

test("the check reads releases from git tags and finds a removal", () => {
  const dir = mkdtempSync(join(tmpdir(), "raincoat-deprecation-git-"));
  scratch.push(dir);
  for (const part of ["tokens", "specs", "themes", "tools", "packages/tokens/src", ".changeset"]) {
    cpSync(join(repoRoot, part), join(dir, part), { recursive: true });
  }
  // The version every package shares, which the check compares with the tags.
  for (const pkg of versioned(repoRoot)) {
    mkdirSync(join(dir, pkg), { recursive: true });
    cpSync(join(repoRoot, pkg, "package.json"), join(dir, pkg, "package.json"));
  }
  // The loader's own dependencies come from the repository's install.
  symlinkSync(
    join(repoRoot, "packages/tokens/node_modules"),
    join(dir, "packages/tokens/node_modules"),
  );

  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  git("init", "--quiet");
  git("add", ".");
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "release",
  );
  const version = JSON.parse(
    readFileSync(join(dir, "packages/tokens/package.json"), "utf8"),
  ).version;
  git("-c", "tag.gpgSign=false", "tag", `v${version}`);

  const run = () =>
    spawnSync(process.execPath, ["tools/deprecation/check.mjs"], { cwd: dir, encoding: "utf8" });
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);

  const shape = join(dir, "tokens/semantic/shape.tokens.json");
  const json = JSON.parse(readFileSync(shape, "utf8"));
  delete json.radius.none;
  writeFileSync(shape, JSON.stringify(json, null, 2));
  const broken = run();
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /token radius\.none was removed since v/);
});
