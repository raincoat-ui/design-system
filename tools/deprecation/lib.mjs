// The deprecation policy, as a check (docs/adr/0008-lockstep-versioning.md, and
// docs/adr/0020-deprecation-tooling.md for how it is enforced).
//
// What a release offers is its inventory: every token, and every component property and value
// of the component specs. Comparing the inventory of the working tree with the last release's
// shows what was removed and what was newly deprecated, and the rules below say whether that is
// allowed. The git work, reading releases and pending changesets, is in check.mjs; everything
// here is a pure function of what it is given, so that it can be tested without a repository.
import {
  compose,
  DENSITIES,
  loadSource,
  loadSpecs,
  MODES,
  propertyGroups,
} from "../../packages/tokens/src/index.js";

/** Days that must pass between the release that deprecates something and the one that removes it. */
export const DEPRECATION_DAYS = 90;
/** Minor releases that must ship something deprecated before a major release removes it. */
export const DEPRECATION_MINORS = 2;
/** Where migration notes are kept. */
export const MIGRATIONS_DIR = "docs/migrations";

/**
 * Everything a source tree offers, by key: tokens, components, component properties, and the
 * values of those properties. Each item has its `kind`, its `id` as people write it, the
 * message it is `deprecated` with (or undefined), and the key of its `parent`, the item that
 * holds it, so that removing a component reports the component rather than each of its values.
 *
 * Ids: a token is `color.bg.inverse`; a component is `dialog`; a property is `dialog.size`, or
 * `dialog/sheet.edge` for a part of a component; a value is `dialog.size=lg`.
 * @returns {Map<string, {kind: string, id: string, deprecated?: string|boolean, parent?: string}>}
 */
export function inventory(root) {
  const items = new Map();
  const add = (kind, id, fields = {}) => {
    const key = `${kind} ${id}`;
    if (!items.has(key)) items.set(key, { kind, id, ...fields });
    return key;
  };

  const files = loadSource(root);
  for (const mode of MODES) {
    for (const density of DENSITIES) {
      for (const token of compose(files, { mode, density }).tokens.values()) {
        add("token", token.id, { deprecated: token.deprecated || undefined });
      }
    }
  }

  for (const { spec } of loadSpecs(root)) {
    if (!spec?.id) continue;
    const component = add("component", spec.id);
    for (const { part, properties } of propertyGroups(spec)) {
      const prefix = part ? `${spec.id}/${part}` : spec.id;
      for (const [name, property] of Object.entries(properties ?? {})) {
        const owner = add("property", `${prefix}.${name}`, {
          deprecated: property.deprecated,
          parent: component,
        });
        for (const value of Object.keys(property.values ?? {})) {
          add("value", `${prefix}.${name}=${value}`, {
            deprecated: property["deprecated-values"]?.[value],
            parent: owner,
          });
        }
      }
    }
  }
  return items;
}

/** The items of `before` that `after` no longer has, leaving out those whose parent went too. */
export function removedItems(before, after) {
  const gone = [...before.keys()].filter((key) => !after.has(key));
  const goneSet = new Set(gone);
  return gone
    .filter((key) => !goneSet.has(before.get(key).parent))
    .map((key) => ({ key, ...before.get(key) }));
}

/** The items of `after` that are deprecated and were not, or did not exist, in `before`. */
export function newlyDeprecated(before, after) {
  return [...after]
    .filter(([key, item]) => item.deprecated && before.has(key) && !before.get(key).deprecated)
    .map(([key, item]) => ({ key, ...item }));
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** {major, minor, patch, pre} of a version or a tag such as v1.2.0-next.3, or undefined. */
export function parseVersion(text) {
  const match = VERSION.exec(text);
  if (!match) return undefined;
  const [, major, minor, patch, pre] = match;
  return { major: +major, minor: +minor, patch: +patch, pre: pre ?? null, text };
}

/** Orders two parsed versions by semantic versioning: a prerelease comes before its release. */
export function compareVersions(a, b) {
  for (const field of ["major", "minor", "patch"]) {
    if (a[field] !== b[field]) return a[field] - b[field];
  }
  if (a.pre === b.pre) return 0;
  if (a.pre === null) return 1;
  if (b.pre === null) return -1;
  const left = a.pre.split(".");
  const right = b.pre.split(".");
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const numeric = /^\d+$/.test(left[i]) && /^\d+$/.test(right[i]);
    const order = numeric ? left[i] - right[i] : left[i].localeCompare(right[i]);
    if (order !== 0) return order;
  }
  return 0;
}

const LEVELS = ["none", "patch", "minor", "major"];

/** The bump of the pending changesets, from the text of each: "major", "minor", "patch" or "none". */
export function pendingBump(changesets) {
  let level = 0;
  for (const text of changesets) {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
    for (const [, bump] of front.matchAll(/:\s*["']?(major|minor|patch)["']?\s*$/gm)) {
      level = Math.max(level, LEVELS.indexOf(bump));
    }
  }
  return LEVELS[level];
}

/**
 * The version the next release will have: the packages' version when it has no release yet,
 * as on a release pull request, or else the last release bumped by the pending changesets.
 * During prereleases, the next prerelease leads to the same version as the last one, so only
 * its major, minor and patch numbers matter. Undefined when nothing is pending.
 */
export function nextVersion({ current, released, bump }) {
  const version = parseVersion(current);
  if (!released) return version;
  if (bump === "none") return undefined;
  if (version.pre) return version;
  const { major, minor, patch } = version;
  if (bump === "major") return parseVersion(`${major + 1}.0.0`);
  if (bump === "minor") return parseVersion(`${major}.${minor + 1}.0`);
  return parseVersion(`${major}.${minor}.${patch + 1}`);
}

const DAY = 24 * 60 * 60 * 1000;
const describe = (item) => `${item.kind} ${item.id}`;
const day = (date) => date.toISOString().slice(0, 10);
const noted = (item, notes) => notes.some((text) => text.includes(`\`${item.id}\``));

/**
 * The problems with the working tree against the releases, as messages.
 *
 * @param releases every release, oldest first: {tag, version (parsed), date (Date)}
 * @param inventoryAt the inventory of a release's tag
 * @param current the inventory of the working tree
 * @param next the version of the next release (parsed), or undefined when none is pending
 * @param notes the text of each migration note
 * @param now the date to measure the deprecation period to
 */
export function deprecationProblems({ releases, inventoryAt, current, next, notes, now }) {
  const problems = [];
  if (releases.length === 0) return problems;
  const baseline = releases.at(-1);
  const before = inventoryAt(baseline.tag);
  const since = `since ${baseline.tag}`;

  for (const item of removedItems(before, current)) {
    const what = describe(item);
    const note = noted(item, notes)
      ? []
      : [`a migration note under ${MIGRATIONS_DIR}/ that mentions \`${item.id}\``];

    // Before 1.0, a minor release may break (ADR 0008), with a migration note.
    if (baseline.version.major === 0) {
      if (note.length > 0) {
        problems.push(
          `${what} was removed ${since}. Before 1.0 a release may remove it, with ${note[0]}.`,
        );
      }
      continue;
    }

    if (!before.get(item.key).deprecated) {
      problems.push(
        `${what} was removed ${since}, where it is not deprecated. Deprecate it instead, and remove it in a major release once the deprecation period is over (ADR 0008).`,
      );
      continue;
    }

    // The release that deprecated it: the earliest of the releases up to the last one that all
    // have it deprecated.
    let first = releases.length - 1;
    while (first > 0 && inventoryAt(releases[first - 1].tag).get(item.key)?.deprecated) first--;
    const deprecatedIn = releases[first];
    const minors = new Set(
      releases
        .slice(first + 1)
        .filter(({ version }) => version.pre === null)
        .map(({ version }) => `${version.major}.${version.minor}`),
    );
    minors.delete(`${deprecatedIn.version.major}.${deprecatedIn.version.minor}`);
    const removable = new Date(deprecatedIn.date.getTime() + DEPRECATION_DAYS * DAY);

    const missing = [...note];
    if (!next || next.major <= deprecatedIn.version.major) {
      missing.push(
        `a major release: the next release is ${next ? next.text : "not planned yet"}, and only a release after ${deprecatedIn.version.major}.x may remove it (add a major changeset)`,
      );
    }
    if (minors.size < DEPRECATION_MINORS) {
      missing.push(
        `${DEPRECATION_MINORS} minor releases after ${deprecatedIn.tag}; there ${minors.size === 1 ? "has been 1" : `have been ${minors.size}`}`,
      );
    }
    if (now < removable) {
      missing.push(
        `${DEPRECATION_DAYS} days after ${deprecatedIn.tag} (${day(deprecatedIn.date)}), which is ${day(removable)}`,
      );
    }
    if (missing.length > 0) {
      problems.push(
        `${what} was removed ${since}. It was deprecated in ${deprecatedIn.tag}, and its removal needs ${missing.join("; ")}.`,
      );
    }
  }

  // From 1.0, something is deprecated in a minor or major release, never in a patch: the next
  // release must change the major or minor number of the last release that is not a prerelease.
  const stable = releases.findLast(({ version }) => version.pre === null)?.version;
  if (baseline.version.major > 0) {
    const patch = !next || (stable && next.major === stable.major && next.minor === stable.minor);
    if (patch) {
      for (const item of newlyDeprecated(before, current)) {
        problems.push(
          `${describe(item)} is newly deprecated ${since}, which takes a minor or major release; ${next ? `the next release is ${next.text}` : "no release is pending"}. Add a minor changeset.`,
        );
      }
    }
  }
  return problems;
}
