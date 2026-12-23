// Reads the token source from disk and flattens it into a list of tokens.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const TIERS = ["primitive", "semantic", "component"];
export const MODES = ["light", "dark", "light-hc", "dark-hc"];
export const DENSITIES = ["comfortable", "compact"];

/**
 * A file named `<family>.<variant>.tokens.json` belongs to one value of an axis:
 * `color.<mode>` to a color mode, `density.<density>` to a density. Any other file applies always.
 */
export function variantOf(stem) {
  const parts = stem.split(".");
  if (parts.length === 1) return null;
  const [family, value] = parts;
  if (parts.length === 2 && family === "color" && MODES.includes(value)) {
    return { axis: "mode", value };
  }
  if (parts.length === 2 && family === "density" && DENSITIES.includes(value)) {
    return { axis: "density", value };
  }
  return { axis: "unknown", value: stem };
}

/**
 * Flattens one token tree. A group's `$type` and `$deprecated` are inherited by the tokens
 * beneath it.
 */
export function flatten(tree, { tier, file }) {
  const tokens = [];
  const walk = (node, path, inheritedType, inheritedDeprecation) => {
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith("$") || child === null || typeof child !== "object") continue;
      const childPath = [...path, key];
      if (Object.hasOwn(child, "$value")) {
        tokens.push({
          path: childPath,
          id: childPath.join("."),
          name: childPath.join("-"),
          value: child.$value,
          type: child.$type ?? inheritedType,
          description: child.$description,
          extension: child.$extensions?.raincoat ?? {},
          deprecated: child.$deprecated ?? inheritedDeprecation,
          tier,
          file,
        });
      } else {
        walk(
          child,
          childPath,
          child.$type ?? inheritedType,
          child.$deprecated ?? inheritedDeprecation,
        );
      }
    }
  };
  walk(tree, [], tree.$type, tree.$deprecated);
  return tokens;
}

export const RENAMES_FILE = "tokens/renames.json";

/**
 * Reads `<root>/tokens/renames.json`: each token that was renamed, by its old id, with the id
 * it has now. A missing file means that nothing has been renamed.
 * @returns {{renames: Map<string, string>, error: string|null, present: boolean}}
 */
export function loadRenames(root) {
  let text;
  try {
    text = readFileSync(join(root, RENAMES_FILE), "utf8");
  } catch {
    return { renames: new Map(), error: null, present: false };
  }
  try {
    const data = JSON.parse(text);
    const renames = new Map(
      Object.entries(data.renames ?? {}).filter(([, to]) => typeof to === "string"),
    );
    return { renames, error: null, present: true, data };
  } catch (error) {
    return { renames: new Map(), error: error.message, present: true };
  }
}

/**
 * The kept alias of each renamed token (ADR 0008): a token with the old id that refers to the
 * token with the new one and is deprecated. It takes the tier of the token it refers to, and
 * belongs to no color mode or density, so it follows the new token in each of them.
 */
export function renameAliases(renames, tiers = new Map()) {
  return [...renames].map(([from, to]) => {
    const path = from.split(".");
    return {
      path,
      id: from,
      name: path.join("-"),
      value: `{${to}}`,
      type: undefined,
      description: `Renamed to ${to}. Kept as an alias until it is removed.`,
      extension: {},
      deprecated: `Renamed to ${to}.`,
      renamedTo: to,
      tier: tiers.get(to) ?? "semantic",
      file: RENAMES_FILE,
    };
  });
}

/**
 * Loads every token file under `<root>/tokens/<tier>/`.
 * @returns {{file: string, tier: string, variant: object|null, tree: object, tokens: object[]}[]}
 */
export function loadSource(root) {
  const files = [];
  for (const tier of TIERS) {
    const dir = join(root, "tokens", tier);
    let names = [];
    try {
      names = readdirSync(dir)
        .filter((name) => name.endsWith(".tokens.json"))
        .sort();
    } catch {
      continue;
    }
    for (const name of names) {
      const file = `tokens/${tier}/${name}`;
      const entry = {
        file,
        tier,
        variant: variantOf(name.slice(0, -".tokens.json".length)),
        tree: null,
        tokens: [],
        error: null,
      };
      try {
        entry.tree = JSON.parse(readFileSync(join(dir, name), "utf8"));
        entry.tokens = flatten(entry.tree, { tier, file });
      } catch (error) {
        entry.error = error.message;
      }
      files.push(entry);
    }
  }
  const { renames, error, present, data } = loadRenames(root);
  if (present) {
    const tiers = new Map(files.flatMap((entry) => entry.tokens.map((t) => [t.id, t.tier])));
    files.push({
      file: RENAMES_FILE,
      tier: null,
      variant: null,
      renames: true,
      tree: null,
      tokens: renameAliases(renames, tiers),
      data,
      error,
    });
  }
  return files;
}

/**
 * Selects the tokens for one color mode and density.
 * @returns {{tokens: Map<string, object>, duplicates: string[]}}
 */
export function compose(files, { mode, density }) {
  const tokens = new Map();
  const duplicates = [];
  for (const entry of files) {
    const { variant } = entry;
    if (variant?.axis === "mode" && variant.value !== mode) continue;
    if (variant?.axis === "density" && variant.value !== density) continue;
    if (variant?.axis === "unknown") continue;
    for (const token of entry.tokens) {
      const existing = tokens.get(token.id);
      if (existing) {
        duplicates.push(`${token.id} is defined in both ${existing.file} and ${token.file}`);
      } else {
        tokens.set(token.id, token);
      }
    }
  }
  return { tokens, duplicates };
}
