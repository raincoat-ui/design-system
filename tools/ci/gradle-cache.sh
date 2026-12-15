#!/usr/bin/env bash
# Tells a CI job whether its Gradle build downloaded anything that the restored cache lacked,
# so that the job saves a new cache only then.
#
# actions/cache never updates an entry whose key already exists, so a cache that lacks a
# download (a plugin, a Robolectric runtime) keeps lacking it, and every run fetches it from
# Maven Central again. Central limits requests from shared CI addresses, and since 2026-12-14
# the Android jobs have often failed to resolve the licensee plugin there. Saving a new entry
# when the build adds files lets the next run resolve everything from the cache.
#
#   tools/ci/gradle-cache.sh before   # after restoring the cache, before the build
#   tools/ci/gradle-cache.sh after    # after the build; sets changed and id in $GITHUB_OUTPUT
set -euo pipefail

state="${RUNNER_TEMP:?RUNNER_TEMP is not set}/gradle-cache-before.txt"

# What a cache holds that a build may download: Gradle's module cache and Robolectric's runtimes.
list() {
  local dir
  for dir in "$HOME/.gradle/caches/modules-2/files-2.1" "$HOME/.m2/repository/org/robolectric"; do
    if [ -d "$dir" ]; then
      find "$dir" -type f -printf "${dir#"$HOME"/}/%P\n"
    fi
  done | LC_ALL=C sort
}

case "${1:-}" in
  before)
    list > "$state"
    echo "The restored cache holds $(wc -l < "$state") downloaded files."
    ;;
  after)
    now="$(mktemp)"
    list > "$now"
    added="$(LC_ALL=C comm -13 "$state" "$now" | wc -l)"
    if [ "$added" -gt 0 ]; then
      echo "The build downloaded $added files that the restored cache lacked, from these modules:"
      LC_ALL=C comm -13 "$state" "$now" | cut -d/ -f1-7 | uniq | head -n 30
      echo "changed=true" >> "${GITHUB_OUTPUT:?GITHUB_OUTPUT is not set}"
    else
      echo "The build downloaded nothing new."
      echo "changed=false" >> "${GITHUB_OUTPUT:?GITHUB_OUTPUT is not set}"
    fi
    echo "id=$(sha256sum < "$now" | cut -c1-16)" >> "$GITHUB_OUTPUT"
    rm -f "$now"
    ;;
  *)
    echo "usage: gradle-cache.sh before|after" >&2
    exit 2
    ;;
esac
