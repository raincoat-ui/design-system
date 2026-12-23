#!/usr/bin/env node
// Scans everything that the Gradle builds download for known vulnerabilities:
//
//   node tools/gradle/scan.mjs        (pnpm gradle:scan)
//
// It reads licenses/gradle.json, which names each component with code, in all three builds. The
// lockfiles would not do: only the modules have them. gradle/verification-metadata.xml would not
// either: it also has the descriptions of versions that a newer one replaced.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "../release/lib.mjs";

const recorded = JSON.parse(readFileSync(join(repoRoot, "licenses/gradle.json"), "utf8"));
const packages = Object.keys(recorded).map((coordinates) => {
  const [group, name, version] = coordinates.split(":");
  return { package: { ecosystem: "Maven", name: `${group}:${name}`, version } };
});

const scratch = mkdtempSync(join(tmpdir(), "raincoat-scan-"));
try {
  // The scanner's own format for a list of packages.
  const list = join(scratch, "gradle.json");
  writeFileSync(list, JSON.stringify({ results: [{ packages }] }));
  const { status } = spawnSync(
    process.execPath,
    [
      ...["tools/ci/run-tool.mjs", "osv-scanner", "scan", "source"],
      ...["--config", "osv-scanner.toml", "--lockfile", `osv-scanner:${list}`],
    ],
    { cwd: repoRoot, stdio: "inherit" },
  );
  process.exitCode = status ?? 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
