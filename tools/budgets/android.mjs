// What the Android modules hold, as an app downloads them from the Maven repository: the code and
// resources of each, compressed. An app's own shrinker (R8) then drops what the app does not use,
// so this is the most a module can add.
import { statSync } from "node:fs";
import { join } from "node:path";
import { MAVEN_ARTIFACTS, MAVEN_GROUP, releaseVersion, repoRoot } from "../release/lib.mjs";

/** Every measurement of the Android modules, as [name, bytes]. The release must be staged. */
export function measureAndroid(repository = join(repoRoot, "build/release/maven")) {
  const version = releaseVersion();
  return MAVEN_ARTIFACTS.map((artifact) => {
    const dir = join(repository, ...MAVEN_GROUP.split("."), artifact, version);
    // The components are an Android library; the tokens and themes are plain Kotlin.
    for (const extension of ["aar", "jar"]) {
      const file = join(dir, `${artifact}-${version}.${extension}`);
      const size = statSync(file, { throwIfNoEntry: false })?.size;
      if (size !== undefined) return [artifact, size];
    }
    throw new Error(
      `${artifact} ${version} is not staged. Run node tools/release/stage.mjs first.`,
    );
  });
}
