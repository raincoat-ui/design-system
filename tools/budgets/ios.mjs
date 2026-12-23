// What the Swift package adds to an app: the machine code and constants of each module, built for
// release. The linker then drops what an app does not use, so this is the most a module can add.
// It needs macOS, where the SwiftUI layer compiles.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "../release/lib.mjs";

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

/** The bytes of code and constants in the output of `size` for object files: its first column. */
export function textBytes(output) {
  return output
    .trim()
    .split("\n")
    .slice(1)
    .reduce((sum, line) => sum + Number(line.trim().split(/\s+/)[0]), 0);
}

/** Every measurement of the Swift package, as [name, bytes]. It builds the package. */
export function measureIos() {
  if (process.platform !== "darwin") throw new Error("The Swift package is measured on macOS.");
  const path = join(repoRoot, "packages/ios");
  // For Apple silicon, as in every iPhone, whichever kind of Mac this runs on.
  const build = ["build", "--configuration", "release", "--arch", "arm64", "--package-path", path];
  run("swift", build);
  const bin = run("swift", [...build, "--show-bin-path"]).trim();
  return readdirSync(join(path, "Sources"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => {
      const dir = join(bin, `${name}.build`);
      const objects = readdirSync(dir, { recursive: true })
        .filter((file) => file.endsWith(".o"))
        .map((file) => join(dir, file));
      if (objects.length === 0) throw new Error(`${name} has no object files in ${dir}`);
      return [name, textBytes(run("size", objects))];
    });
}
