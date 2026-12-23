# 0023. Gradle's dependencies are locked, checked by checksum, and pass the license gate

- Status: accepted
- Date: 2026-12-22
- Closes: the known gap in [0014](0014-license-gates-per-ecosystem.md)

## Context

npm dependencies are pinned by a lockfile that holds a checksum for each, and every one passes the
license gate. Gradle had less. The version catalog names exact versions, but what those bring with
them was resolved anew by each build. A file that was replaced on a repository, or swapped on the
way, would have been used without a word, by the build whose output is published. The license gate
read only what ships with the modules, not the test dependencies and build plugins. The
vulnerability scan read nothing of Gradle's at all.

There are three Gradle builds: the modules, the Android reference app, and the test app that every
release is tried in, before the files of the release are handed on.

## Decision

- **Versions.** The lockfiles (`gradle.lockfile` in each module and `buildscript-gradle.lockfile`)
  hold the version of every dependency of the modules and of the build itself, in strict mode: a
  configuration that is not in them fails.
- **Checksums.** `gradle/verification-metadata.xml` holds the SHA-256 of every file that Gradle
  may download, descriptions included. A file that is not in it, or differs, fails the build. All
  three builds use this one file: the two apps have a link to it in their own `gradle/`
  directory. Only Raincoat's own modules are exempt. They come from the checkout, or from a release
  with provenance.
- **Licenses.** `licenses/gradle.json` holds the license that each component with code declares in
  its POM. `pnpm licenses:check` compares it with the `dev` scope of the allowlist, and fails when it
  and the checksums do not name the same components. What ships is still checked against the
  narrower `ship` scope by licensee.
- **Vulnerabilities.** The scan reads the same list, so it covers all three builds
  (`pnpm gradle:scan`). `gradle/patched.settings.gradle.kts` holds the oldest version that each
  library with a known flaw may have, and every build applies it.
- **One command.** `pnpm gradle:lock` writes all of them again, from nothing and with an empty
  cache. The difference it makes is reviewed as part of the change that needed it.
- The three builds ask the repositories in the same order. The Gradle Plugin Portal and Maven
  Central serve different files for the Kotlin plugins, so the order decides which one a build
  gets.

A checksum says that a file is the one that was first recorded. It does not say that the first one
was good. New versions wait seven days before Dependabot proposes them.

## Consequences

- A pull request that changes a Gradle dependency, those of Dependabot included, fails until someone
  runs `pnpm gradle:lock` on it and commits the result. The runbook says how.
- The lockfiles decide. Asking for a newer version fails until they are written again; asking for an
  older one in the version catalog changes nothing, silently, until then.
- The gate reads 318 components with code. Nearly all are under licenses on the allowlist. Four
  POMs were wrong or offer a choice, and have corrections with evidence. Five components are
  excepted, each by version, for six months: JUnit 4, two that Robolectric brings, and two that the
  Android Gradle plugin brings.
- The first scan found 18 known vulnerabilities in 11 libraries, one of them critical and eight of
  high severity, in Guava, Protocol Buffers, Bouncy Castle, jose4j, JDOM, jsoup, and others. All of
  them are tools or test libraries that the Android Gradle plugin and Google's test libraries ask
  for in old versions. None ships with Raincoat. All are fixed by newer versions, which the builds
  now use.
- A tool now runs with a newer library than its makers tested it with. If an update of the Android
  Gradle plugin brings that version or a newer one, the entry for it can go.
- The Android build has one native tool, aapt2, with a file for each operating system. The checksums
  of all three are recorded, so that contributors on macOS and Windows can build.
- CI keeps Gradle from deleting old downloads from the caches it saves
  (`tools/gradle/keep-downloads.init.gradle.kts`). Gradle deletes what no build has used for 30 days,
  and does not count checking a POM as using it. Such a cache then failed every build that runs
  offline.
- Trying the reference app with an older release can ask for files that are no longer recorded. Add
  `--dependency-verification=lenient` for that.
- **Known gap:** Robolectric downloads the Android runtime it tests against by itself when the tests
  start, outside Gradle. It checks the file only against the checksum that the same server gives. The
  runtime is used by the component tests and by nothing that is published.

## Rejected

- **Signatures** as well as checksums. They would say who made a file, but many of these files are
  not signed or have keys that no key server holds, each of which needs an exception; and a build
  that looks up keys depends on one more service.
- **A copy of the checksums for each build.** Three files of thousands of lines, which say the same.
- **Reading the licenses in CI from the POMs.** It takes the whole Gradle cache or the network. As a
  committed file, the gate runs with the others in seconds, and a license that changes shows in the
  review.
