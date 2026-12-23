# 0020. Deprecation tooling: markers from the source, a removal check against the releases

- Status: accepted
- Date: 2026-12-15
- Implements: the deprecation policy of [0008](0008-lockstep-versioning.md)

## Context

Record 0008 sets the deprecation policy: an API or token is deprecated in a minor release, with
generated deprecation markers on each platform and a kept alias, and is removed no earlier than
the next major release, at least two minor releases and 90 days later; CI blocks earlier
removal. Before 1.0, minor releases may break, with migration notes. Milestone 4 delivers the
tooling, and milestone 5 needs the policy in force.

Until now nothing could be marked deprecated. The token-change pull request template already
asked for an entry in `tokens/renames.json`, which did not exist, and the release template asked
for migration guides under `docs/migrations/`, which did not exist either.

What a release offers that the source decides is its tokens and the generated types of the
component specs: each property's values. The hand-written component APIs are each platform's
own code, and each platform's compiler already has a way to mark them.

## Decision

**Tokens are deprecated in the source.** A token, or a group, takes DTCG's `$deprecated` with a
message that says what to use instead; the linter refuses `true` with no message. A group's
deprecation applies to every token under it. A token is deprecated the same way in every color
mode and density, since each platform has one declaration of it. A token that is not deprecated
may not refer to one that is, so nothing new is built on what is going away.

**A rename keeps the old name.** `tokens/renames.json` maps each old id to the token's id now.
The build adds the old id back as a deprecated alias of the new token: `--rc-radius-none:
var(--rc-radius-square)` in CSS, and a deprecated member on Swift and Kotlin that reads the new
value, with `renamed:` and `ReplaceWith` when it stays in the same group so that Xcode and
Android Studio offer the fix. The linter checks that the old id is no longer a token, that the
new one is and is not itself deprecated or renamed, and that a theme overrides the new id rather
than the old. An entry is removed only to remove the alias, under the rules below.

**Each platform gets markers it understands.** Swift: `@available(*, deprecated, message:)`,
with the stored value kept under an underscored name so that the generated initializer and
`flattened()` use it without warnings, while app code that reads the member gets one. Kotlin:
`@Deprecated`, with `@Suppress("DEPRECATION")` on the generated code that must still read the
member. CSS: a `/* Deprecated: … */` comment above the custom property. The documentation site
shows the message under the token's name.

**Component specs deprecate properties and values.** A property takes `deprecated` with a
message; a property with a list of values takes `deprecated-values`, mapping each deprecated
value to its message. The generated enumerations mark each deprecated value:
`@available(*, deprecated, message:)` on the Swift case, `@Deprecated` on the Kotlin entry, and,
since TypeScript cannot mark one member of a union, a note in the type's documentation and an
exported `<TYPE>_DEPRECATIONS` map that a component can warn from in development. The linter
refuses a deprecated default, a deprecated value that is not one of the property's, a property
whose every value is deprecated (deprecate the property), a deprecated property that is
required, and examples that use what is deprecated. A deprecated property's generated type is
documented as deprecated but not marked, because the implementations still accept it; each
platform marks the property's parameter in its hand-written API. An implementation that still
handles a deprecated value, as an exhaustive `when` or `switch` does, suppresses the warning
there: Kotlin treats warnings as errors.

**CI blocks early removal.** `pnpm deprecations:check`, part of `pnpm validate`, builds an
inventory of every token, component, component property, and value, from the working tree and
from the release tags, and compares the working tree with the last release:

- Before 1.0 (the last release is `0.x`), anything may be removed, with a migration note: a
  Markdown file under `docs/migrations/` that mentions the removed item's id in backticks, as
  the check prints it.
- From 1.0, an item may be removed only when the last release shipped it deprecated, the next
  release is a major release after the one that first shipped it deprecated, at least two minor
  releases have shipped since that one, 90 days have passed since its tag, and a migration note
  mentions it.
- From 1.0, an item may be newly deprecated only when the next release changes the major or
  minor number of the last stable release.

The next release is the packages' version when it has no tag yet, as on a release pull request,
or else the last release bumped by the pending changesets. The check needs the repository's
history: CI's validate job checks out with `fetch-depth: 0`, and the check says how to fetch the
tags in a shallow clone.

## Consequences

- A token can be renamed in one pull request without breaking anyone: the old name keeps
  working, warns in every IDE, and goes away only when the policy allows.
- Removing a token or a spec value by accident fails CI with a message that says what is needed.
- Hand-written component APIs are marked by hand. The check covers what the source generates;
  review covers the rest.
- A spec value that is deprecated still needs its tokens and its rendering until it is removed,
  and the snapshots keep drawing it where the matrix asks.

## Rejected

- **Deprecating by renaming files or keeping a changelog of removals.** Nothing would reach the
  platforms' compilers, which is where people see a deprecation.
- **Marking deprecated types on every platform, the property-level types included.** The
  implementations would warn on their own parameters, and Kotlin would fail to compile.
- **Comparing with the main branch instead of with releases.** The policy counts releases and
  days since a release, which only the tags know.
