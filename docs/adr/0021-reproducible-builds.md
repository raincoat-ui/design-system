# 0021. Building the same commit again gives the same release, byte for byte

- Status: accepted
- Date: 2026-12-22
- Amends: "Not yet done" in [0017](0017-release-pipeline.md)

## Context

Provenance says which workflow built a file, from which commit. It does not say that the file
holds what that commit says: a changed tool or a changed runner would be attested all the same.
Anyone can check that for themselves only if building the commit again gives the same bytes.
Record 0017 left the check to milestone 4.

Two builds of one commit, in directories with different names, in different time zones, and with
different file mode masks, gave 174 files each. The npm tarballs, the Android modules, and the
bill of materials were the same. Two kinds of file were not:

- the archive of the Swift mirror tree, in which `tar` recorded the order, times, and modes it
  found on the disk;
- the staged `maven-metadata.xml`, in which Gradle writes the time of the build. It is not
  published: publishing writes the repository's own.

## Decision

- Every time that a file of a release records is the time of the commit. The Swift archive has a
  fixed order, and fixed modes and owners. The staged metadata is rewritten with the commit's time.
- `tools/release/reproduce.mjs` builds the commit a second time, from a clone in another
  directory, in another time zone and language, and with another file mode mask, and compares
  every file. It runs in the release rehearsal, on every pull request, and allows no exceptions.
- The runbook says how anyone can build a published release again and compare it.

## Consequences

- The check covers what a build takes from its place and time. It does not cover the machine: both
  builds run on one runner, with one JDK. Building the tag v0.1.0-next.5 in a different container,
  with a different build of Java 21, gave the same four npm tarballs and sixteen Maven files that
  the registries serve.
- The release rehearsal builds everything twice, which adds a few minutes to it.
- A build tool that writes a time or a path into its output fails the rehearsal of the pull request
  that brings it, and has to be configured or replaced there.
- The Swift archive depends on the system's gzip. It is the same on any Linux with GNU tools, and
  can differ on macOS. The mirror itself is a Git tree, which has no such difference.

## Rejected

- **A list of files that may differ.** It would have held the two kinds above, and each entry is a
  place where a difference that matters could hide.
- **Two builds on two runners.** Stronger, because the machine differs too, but it takes a third
  job to compare them, and pull requests already wait for runners.
- **diffoscope** (GPL-3.0-or-later), to show what differs within a file. The name of the file has been enough
  to find the cause, and it can be run by hand when it is not.
