#!/usr/bin/env node
// Records what the Gradle builds may download: the version of every dependency in the lockfiles,
// the SHA-256 of every file in gradle/verification-metadata.xml, and the license that each
// dependency declares in licenses/gradle.json.
//
//   node tools/gradle/lock.mjs        (pnpm gradle:lock)
//
// Run it after changing a dependency, a plugin, or Gradle itself, then review the difference: a
// checksum that changed without its version changing is a file that was replaced. It starts from
// nothing, so what is no longer used is dropped. It needs a JDK and the Android SDK.
//
// It downloads everything again into a cache of its own, because Gradle does not record a file
// that an earlier build already read.
//
// See docs/adr/0023-gradle-dependencies.md.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { componentsWithCode, declaredLicenses } from "../license-gate/gradle.mjs";
import { releaseVersion, repoRoot, themeIds } from "../release/lib.mjs";

const home = mkdtempSync(join(tmpdir(), "raincoat-gradle-"));
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
// The licenses are read from the same cache (tools/license-gate/gradle.mjs).
const personal = process.env.GRADLE_USER_HOME ?? join(homedir(), ".gradle");
process.env.GRADLE_USER_HOME = home;
// What a person has set up for every build of theirs, such as a mirror, still applies.
for (const name of ["init.d", "gradle.properties", "wrapper"]) {
  if (existsSync(join(personal, name))) {
    cpSync(join(personal, name), join(home, name), { recursive: true });
  }
}

const METADATA = join(repoRoot, "gradle/verification-metadata.xml");

// What the file holds before Gradle adds the checksums. Raincoat's own modules are built from this
// checkout, or come from a release with provenance, and have other bytes each time they change.
const EMPTY = `<?xml version="1.0" encoding="UTF-8"?>
<verification-metadata xmlns="https://schema.gradle.org/dependency-verification" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="https://schema.gradle.org/dependency-verification https://schema.gradle.org/dependency-verification/dependency-verification-1.4.xsd">
   <configuration>
      <verify-metadata>true</verify-metadata>
      <verify-signatures>false</verify-signatures>
      <trusted-artifacts>
         <trust group="io.github.raincoat-ui"/>
      </trusted-artifacts>
   </configuration>
   <components/>
</verification-metadata>
`;

function gradle(title, args) {
  console.log(`\n== ${title}`);
  const command = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
  // The memory that gradle.properties gives the modules' build. The other two have Gradle's
  // default, which is not enough to build and to record checksums at once.
  const memory = "-Dorg.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8";
  const options = [memory, "--no-daemon", "--console=plain", "--quiet"];
  const result = spawnSync(command, [...args, ...options], {
    cwd: repoRoot,
    // Gradle prints a dependency report for each project; only its errors matter here.
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (result.status !== 0) {
    console.error(`\n"${title}" failed.`);
    process.exit(result.status ?? 1);
  }
}

const modules = [":tokens", ":ui", ...themeIds().map((id) => `:theme-${id}`)];
// Everything CI builds, because some configurations exist only once a task needs them.
const tasks = [
  "assemble",
  "compileDebugUnitTestSources",
  "compileTestKotlin",
  "licensee",
  "publishAllPublicationsToStagingRepository",
];

for (const file of globSync("{,packages/android/*/}*gradle.lockfile", { cwd: repoRoot })) {
  rmSync(join(repoRoot, file));
}
writeFileSync(METADATA, EMPTY);

const checksums = ["--write-verification-metadata", "sha256"];
gradle("The versions of the modules' dependencies, and of the build's", [
  ...["", ...modules].map((path) => `${path}${path && ":"}dependencies`),
  ...tasks,
  "--write-locks",
  ...checksums,
]);
gradle("The checksums of what the modules' build downloads", [
  "resolveToolsForEveryPlatform",
  ...tasks,
  ...checksums,
]);
// The other two builds read the same file, through a link in their own gradle/ directory.
const app = [
  `-PraincoatRepository=${join(repoRoot, "build/release/maven")}`,
  `-PraincoatVersion=${releaseVersion()}`,
];
gradle("The checksums of what the reference app downloads", [
  ...["-p", "apps/reference-android", "assembleDebug", "assembleDebugAndroidTest"],
  ...app,
  ...checksums,
]);
gradle("The checksums of what the release's test app downloads", [
  ...["-p", "tools/release/consumers/android", "compileDebugKotlin"],
  ...app,
  ...checksums,
]);

const metadata = readFileSync(METADATA, "utf8");
const count = metadata.match(/<component /g)?.length ?? 0;
console.log(`\n${count} components recorded in gradle/verification-metadata.xml.`);

const licenses = Object.fromEntries(
  componentsWithCode(metadata)
    .map((component) => [
      `${component.group}:${component.name}:${component.version}`,
      declaredLicenses(component),
    ])
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
// One line for each component, so that a change to one is a change to one line.
const lines = Object.entries(licenses).map(
  ([id, declared]) => `  ${JSON.stringify(id)}: ${JSON.stringify(declared)}`,
);
writeFileSync(join(repoRoot, "licenses/gradle.json"), `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} of them hold code. Their licenses are in licenses/gradle.json.`);
