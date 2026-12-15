// Tests deprecating and renaming tokens, and deprecating component properties and values: what
// the linters accept and refuse, and the markers each platform's code gets (ADR 0020).
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { buildThemeCss } from "../src/emit/css.js";
import { tokenSetKotlin } from "../src/emit/kotlin.js";
import { specsKotlin, specsSwift, specsTypeScript } from "../src/emit/spec.js";
import { tokenSetSwift } from "../src/emit/swift.js";
import { lint, lintSpecs, loadSource, loadSpecs } from "../src/index.js";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const scratch = [];
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const COLOR_FILES = ["light", "dark", "light-hc", "dark-hc"].map(
  (mode) => `tokens/semantic/color.${mode}.tokens.json`,
);
const SHAPE = "tokens/semantic/shape.tokens.json";
const RENAMES = "tokens/renames.json";
const DIALOG = "specs/components/dialog/spec.yaml";

/**
 * Copies what the token and spec linters read to a temp dir and applies `edits`: for a JSON
 * file, a function that changes it; for a spec, a function that changes the parsed YAML; for any
 * file, a string that replaces it.
 */
function treeWith(edits = {}) {
  const dir = mkdtempSync(join(tmpdir(), "raincoat-deprecation-"));
  scratch.push(dir);
  for (const part of ["tokens", "schemas", "specs", "rfcs"]) {
    cpSync(join(repoRoot, part), join(dir, part), { recursive: true });
  }
  for (const { spec } of loadSpecs(repoRoot)) {
    for (const { file } of Object.values(spec?.implementations ?? {})) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(join(repoRoot, file), join(dir, file));
    }
  }
  for (const [file, edit] of Object.entries(edits)) {
    const path = join(dir, file);
    if (typeof edit === "string") {
      writeFileSync(path, edit);
    } else if (file.endsWith(".yaml")) {
      const spec = parse(readFileSync(path, "utf8"));
      edit(spec);
      writeFileSync(path, stringify(spec));
    } else {
      const json = JSON.parse(readFileSync(path, "utf8"));
      edit(json);
      writeFileSync(path, JSON.stringify(json, null, 2));
    }
  }
  return dir;
}

const everyColorFile = (edit) => Object.fromEntries(COLOR_FILES.map((file) => [file, edit]));
const deprecateInverse = (message = "Use color.bg.raised instead.") =>
  everyColorFile((json) => {
    json.color.bg.inverse.$deprecated = message;
  });
const renames = (map) => JSON.stringify({ renames: map });
/** The shape source with radius.none renamed to radius.square, and the rename recorded. */
const renameNone = (map = { "radius.none": "radius.square" }) => ({
  [SHAPE]: (json) => {
    json.radius.square = json.radius.none;
    delete json.radius.none;
  },
  [RENAMES]: renames(map),
});

const tokenProblems = (edits) => lint(treeWith(edits)).map(({ message }) => message);
const assertTokenProblem = (edits, pattern) => {
  const found = tokenProblems(edits);
  assert.ok(
    found.some((message) => pattern.test(message)),
    `expected a problem matching ${pattern}, got:\n${found.join("\n") || "(none)"}`,
  );
};

test("a deprecated token and a renamed token are valid", () => {
  assert.deepEqual(tokenProblems({ ...deprecateInverse(), ...renameNone() }), []);
});

test("the committed list of renames is valid and empty", () => {
  const { renames: map } = JSON.parse(readFileSync(join(repoRoot, RENAMES), "utf8"));
  assert.deepEqual(map, {});
});

test("a deprecation says what to use instead", () => {
  assertTokenProblem(deprecateInverse(true), /must be a message that says what to use instead/);
});

test("a token is deprecated the same way in every color mode", () => {
  assertTokenProblem(
    {
      [COLOR_FILES[0]]: (json) => {
        json.color.bg.inverse.$deprecated = "Use color.bg.raised instead.";
      },
    },
    /color\.bg\.inverse: deprecated differently across color modes/,
  );
});

test("a token that is not deprecated may not refer to one that is", () => {
  assertTokenProblem(
    everyColorFile((json) => {
      json.color.bg.raised.$deprecated = "Use color.bg.surface instead.";
    }),
    /refers to \{color\.bg\.raised\}, which is deprecated/,
  );
});

test("a group's deprecation applies to every token in it", () => {
  const dir = treeWith(
    everyColorFile((json) => {
      json.color.bg.$deprecated = "Use the surface colors instead.";
    }),
  );
  const tokens = loadSource(dir)
    .flatMap((entry) => entry.tokens)
    .filter((token) => token.id.startsWith("color.bg."));
  assert.ok(tokens.length > 0);
  assert.ok(tokens.every((token) => token.deprecated === "Use the surface colors instead."));
});

test("a rename names an old id that is gone and a new one that exists", () => {
  assertTokenProblem(
    { [RENAMES]: renames({ "radius.none": "radius.sm" }) },
    /radius\.none.*still a token/,
  );
  assertTokenProblem(renameNone({ "radius.none": "radius.squared" }), /radius\.squared/);
  assertTokenProblem(renameNone({ "radius.none": 4 }), /must be a token id|string/);
  assertTokenProblem({ [RENAMES]: "{" }, /not valid JSON/);
  assertTokenProblem({ [RENAMES]: JSON.stringify({ renamed: {} }) }, /renames/);
});

test("a rename may not point at a deprecated token", () => {
  assertTokenProblem(
    {
      ...renameNone(),
      [SHAPE]: (json) => {
        json.radius.square = { ...json.radius.none, $deprecated: "Use radius.sm instead." };
        delete json.radius.none;
      },
    },
    /deprecated/,
  );
});

test("each platform marks deprecated tokens and keeps renamed ones as aliases", () => {
  const files = loadSource(treeWith({ ...deprecateInverse(), ...renameNone() }));

  const swift = tokenSetSwift(files);
  assert.match(swift, /@available\(\*, deprecated, message: "Use color\.bg\.raised instead\."\)/);
  assert.match(swift, /public var inverse: TokenColor \{ _inverse \}/);
  assert.match(
    swift,
    /@available\(\*, deprecated, message: "Renamed to radius\.square\.", renamed: "square"\)/,
  );

  const kotlin = tokenSetKotlin(files);
  assert.match(kotlin, /@Deprecated\("Use color\.bg\.raised instead\."\)/);
  assert.match(kotlin, /@Deprecated\("Renamed to radius\.square\.", ReplaceWith\("square"\)\)/);
  assert.match(kotlin, /@Suppress\("DEPRECATION"\)/);

  const css = buildThemeCss(files);
  assert.match(css, /\/\* Deprecated: Use color\.bg\.raised instead\. \*\//);
  assert.match(css, /--rc-radius-none: var\(--rc-radius-square\);/);
});

test("with nothing deprecated, Kotlin needs no suppression", () => {
  assert.doesNotMatch(tokenSetKotlin(loadSource(repoRoot)), /Suppress\("DEPRECATION"\)/);
});

// Component specs.

/** Edits the dialog part of the Dialog spec. */
const dialog = (edit) => ({
  [DIALOG]: (spec) => edit(spec.parts.dialog.properties.size, spec),
});
const deprecateLarge = (size) => {
  size["deprecated-values"] = { lg: "Use md, and let wide content scroll." };
};
const specProblems = (edits) => lintSpecs(treeWith(edits)).map(({ message }) => message);
const assertSpecProblem = (edits, pattern) => {
  const found = specProblems(edits);
  assert.ok(
    found.some((message) => pattern.test(message)),
    `expected a problem matching ${pattern}, got:\n${found.join("\n") || "(none)"}`,
  );
};

test("a deprecated value or property of a component is valid", () => {
  assert.deepEqual(specProblems(dialog(deprecateLarge)), []);
});

test("only listed values can be deprecated, and not all of them", () => {
  assertSpecProblem(
    dialog((size) => {
      size["deprecated-values"] = { xl: "There is no extra-large size." };
    }),
    /deprecated-values names "xl", which is not one of its values/,
  );
  assertSpecProblem(
    dialog((size) => {
      size["deprecated-values"] = Object.fromEntries(
        Object.keys(size.values).map((value) => [value, "The width now follows the content."]),
      );
    }),
    /every value is deprecated; deprecate the property instead/,
  );
});

test("the default is never deprecated", () => {
  assertSpecProblem(
    dialog((size) => {
      size["deprecated-values"] = { md: "Use lg for a short form." };
    }),
    /the default "md" is deprecated/,
  );
});

test("examples do not use what is deprecated", () => {
  assertSpecProblem(
    dialog((size) => {
      size["deprecated-values"] = { sm: "Use md for a sentence or two." };
    }),
    /examples\.long-title: "sm" of size is deprecated/,
  );
  assertSpecProblem(
    dialog((size) => {
      size.deprecated = "The width now follows the content.";
    }),
    /examples\.long-title: size is deprecated/,
  );
});

test("each platform marks deprecated values of a component", () => {
  const dir = treeWith(dialog(deprecateLarge));
  assert.match(
    specsSwift(dir),
    /@available\(\*, deprecated, message: "Use md, and let wide content scroll\."\)\n\s*case lg/,
  );
  // Swift does not synthesize allCases once a case is deprecated.
  assert.match(
    specsSwift(dir),
    /public static let allCases: \[DialogSize\] = \["sm", "md", "lg"\]\.compactMap\(DialogSize\.init\(rawValue:\)\)/,
  );
  assert.doesNotMatch(specsSwift(repoRoot), /static let allCases/);
  assert.match(
    specsKotlin(dir),
    /@Deprecated\("Use md, and let wide content scroll\."\)\n\s*Lg\("lg"\),/,
  );
  const typescript = specsTypeScript(dir);
  assert.match(typescript, /`lg`: .* Deprecated: Use md, and let wide content scroll\./);
  assert.match(
    typescript,
    /export const DIALOG_SIZE_DEPRECATIONS = \{ "lg": "Use md, and let wide content scroll\." \}/,
  );
  assert.doesNotMatch(specsTypeScript(repoRoot), /_DEPRECATIONS/);
});
