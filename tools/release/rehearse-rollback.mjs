#!/usr/bin/env node
// Rehearses a rollback with real releases, on an npm registry of its own on this machine:
//
//   node tools/release/rehearse-rollback.mjs <bad version> <good version>
//
// It copies both versions of every package from npm, tags the bad one as the release workflow
// does, checks that a new app gets it, runs rollback.mjs, and checks what apps get then. Nothing
// public is touched. Both versions must be on npm.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { isPrerelease, NPM_PACKAGES, readJson, repoRoot } from "./lib.mjs";

// A small npm registry (MIT). It is run for this rehearsal, and is not a dependency.
const REGISTRY = "verdaccio@7.2.0";

const [bad, good] = process.argv.slice(2);
if (!bad || !good) {
  console.error("usage: rehearse-rollback.mjs <bad version> <good version>");
  process.exit(2);
}
const tag = isPrerelease(bad) ? "next" : "latest";
const names = NPM_PACKAGES.map((dir) => readJson(`${dir}/package.json`).name);

const scratch = mkdtempSync(join(tmpdir(), "raincoat-rollback-"));
const port = await new Promise((resolve) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});
const url = `http://127.0.0.1:${port}/`;

// The registry takes Raincoat's packages from this script alone, and all others from npm.
writeFileSync(
  join(scratch, "registry.yaml"),
  `storage: ${JSON.stringify(join(scratch, "storage"))}
auth:
  htpasswd:
    file: ${JSON.stringify(join(scratch, "htpasswd"))}
uplinks:
  npmjs:
    url: https://registry.npmjs.org/
packages:
  "@raincoat-ui/*":
    access: $all
    publish: $authenticated
  "**":
    access: $all
    proxy: npmjs
log: { type: stdout, level: warn }
`,
);
const env = {
  ...process.env,
  npm_config_userconfig: join(scratch, "npmrc"),
  npm_config_cache: join(scratch, "cache"),
};

async function run(command, args, { cwd = scratch, withWarnings = false } = {}) {
  // When it fails, the error holds the command and what it wrote.
  const { stdout, stderr } = await promisify(execFile)(command, args, { cwd, env });
  return withWarnings ? `${stdout}${stderr}` : stdout;
}
const npm = (args, options) => run("npm", [...args, "--registry", url], options);

/** The version of each package that an app has after `npm install`, and what npm said. */
async function install(app, ...wanted) {
  const cwd = join(scratch, app);
  mkdirSync(cwd, { recursive: true });
  if (!readdirSync(cwd).includes("package.json")) {
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ name: app, private: true }));
  }
  const said = await npm(["install", "--no-audit", "--no-fund", "--ignore-scripts", ...wanted], {
    cwd,
    withWarnings: true,
  });
  const { packages } = JSON.parse(readFileSync(join(cwd, "package-lock.json"), "utf8"));
  const has = (name) => packages[`node_modules/${name}`]?.version;
  return { said, versions: Object.fromEntries(names.map((name) => [name, has(name)])) };
}
const together = (items, action) => Promise.all(items.map(action));
/** What the registry says of each package: where its tags point, and what is deprecated. */
const state = () =>
  together(names, async (name) =>
    JSON.parse(await npm(["view", `${name}@${bad}`, "name", "dist-tags", "deprecated", "--json"])),
  );
const all = (version) => Object.fromEntries(names.map((name) => [name, version]));
const step = (text) => console.log(`\n== ${text}`);

const registry = spawn(
  "npm",
  ["exec", "--yes", `--package=${REGISTRY}`, "--", "verdaccio", "-c", "registry.yaml", "-l", url],
  { cwd: scratch, stdio: ["ignore", "ignore", "inherit"], detached: true },
);
try {
  step(`Starting ${REGISTRY} on ${url}`);
  for (let attempt = 0; ; attempt++) {
    if (
      await fetch(`${url}-/ping`).then(
        (answer) => answer.ok,
        () => false,
      )
    )
      break;
    if (attempt === 120 || registry.exitCode !== null)
      throw new Error("the registry did not start");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  // A person who may publish, as npm needs for a rollback. The account ends with the registry.
  const account = { name: "rehearsal", password: randomBytes(16).toString("hex") };
  const joined = await fetch(`${url}-/user/org.couchdb.user:${account.name}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(account),
  });
  const { token } = await joined.json();
  writeFileSync(env.npm_config_userconfig, `//127.0.0.1:${port}/:_authToken=${token}\n`);

  // One version after the other, because the last one published gets the tag.
  for (const version of [good, bad]) {
    step(`Copying ${version} from npm, tagged "${tag}" as a release is`);
    await together(names, async (name) => {
      const packed = await run("npm", ["pack", `${name}@${version}`, "--json"]);
      const [{ filename, integrity }] = JSON.parse(packed);
      await npm(["publish", filename, "--tag", tag, "--access", "public"]);
      const copied = await npm(["view", `${name}@${version}`, "dist.integrity"]);
      assert.equal(copied.trim(), integrity, `${name}@${version} is the file that npm has`);
      console.log(`${name}@${version}`);
    });
  }

  step("Before: a new app gets the bad version");
  const wanted = names.map((name) => `${name}@${tag}`);
  const before = await install("existing-app", ...wanted);
  assert.deepEqual(before.versions, all(bad));
  console.log(before.versions);

  step("Rolling back");
  const reason = "This is a rehearsal.";
  const rollback = () =>
    run(
      process.execPath,
      [
        "tools/release/rollback.mjs",
        bad,
        "--to",
        good,
        "--reason",
        reason,
        "--registry",
        url,
        "--run",
      ],
      { cwd: repoRoot },
    );
  const started = Date.now();
  console.log((await rollback()).trim());
  console.log(`It took ${((Date.now() - started) / 1000).toFixed(1)} seconds.`);
  const rolledBack = await state();

  const existing = join(scratch, "existing-app");
  const [after, exact] = await Promise.all([
    install("new-app", ...wanted),
    install("exact-app", ...names.map((name) => `${name}@${bad}`)),
    npm(["ci", "--no-audit", "--no-fund", "--ignore-scripts"], { cwd: existing }),
  ]);

  step("After: a new app gets the good version, without a warning");
  assert.deepEqual(after.versions, all(good));
  assert.doesNotMatch(after.said, /deprecated @raincoat-ui/);
  console.log(after.versions);

  step("After: an app that names the bad version still installs, and is told what to use");
  assert.deepEqual(exact.versions, all(bad));
  for (const name of names) {
    const warning = `deprecated ${name}@${bad}: ${reason} Use ${good} instead.`;
    assert.ok(exact.said.includes(warning), warning);
    console.log(warning);
  }

  step("After: an app with a lockfile installs exactly what it had");
  for (const name of names) {
    const manifest = join(existing, "node_modules", name, "package.json");
    assert.equal(JSON.parse(readFileSync(manifest, "utf8")).version, bad, name);
  }
  console.log(all(bad));

  step("Rolling back again changes nothing more");
  await rollback();
  assert.deepEqual(await state(), rolledBack);
  console.log(`\nRehearsed: ${bad} was rolled back to ${good}.`);
} finally {
  // npm runs the registry as a child of its own.
  try {
    process.kill(-registry.pid);
  } catch {}
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
}
