// What the web package adds to an app: the JavaScript of each component on its own, minified and
// compressed as a server sends it, and the stylesheets. React is left out, because every app that
// uses the package already has it.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { readJson, repoRoot, themeIds } from "../release/lib.mjs";

const web = join(repoRoot, "packages/web");

/** The size in bytes of `content` as a server sends it. */
export const compressed = (content) => gzipSync(content, { level: 9 }).length;

/** The JavaScript entry points of a package manifest, by name: "." is the whole package. */
export function entryPoints(manifest) {
  return Object.keys(manifest.exports)
    .filter((key) => !key.endsWith(".css"))
    .map((key) => [
      key === "." ? "all components" : key.slice(2),
      `${manifest.name}${key.slice(1)}`,
    ]);
}

/** The JavaScript an app downloads for `code`, bundled by the bundler the package is tested with. */
async function bundled(build, code) {
  const id = "\0entry";
  const result = await build({
    root: web,
    configFile: false,
    logLevel: "error",
    plugins: [
      {
        name: "entry",
        resolveId: (source) => (source === "entry" ? id : undefined),
        load: (source) => (source === id ? code : undefined),
      },
    ],
    build: {
      write: false,
      minify: true,
      // The components only: not the code Vite adds to load an app's own modules.
      modulePreload: false,
      rollupOptions: {
        input: "entry",
        external: /^react(-dom)?(\/|$)/,
        preserveEntrySignatures: "strict",
        output: { format: "es" },
      },
    },
  });
  const chunks = [result].flat().flatMap(({ output }) => output);
  return chunks.map(({ code: text, source }) => text ?? source).join("\n");
}

/** Every measurement of the web package, as [name, bytes]. The package must have been built. */
export async function measureWeb() {
  if (!existsSync(join(web, "dist/index.js"))) {
    throw new Error("packages/web/dist is missing. Run pnpm web:build first.");
  }
  // Vite belongs to the web package, not to the repository's root.
  const vite = createRequire(join(web, "package.json")).resolve("vite");
  const { build } = await import(pathToFileURL(vite).href);
  const sizes = [];
  for (const [name, specifier] of entryPoints(readJson("packages/web/package.json"))) {
    sizes.push([
      name,
      compressed(await bundled(build, `export * from ${JSON.stringify(specifier)};`)),
    ]);
  }
  sizes.push(["ui.css", compressed(readFileSync(join(web, "dist/ui.css")))]);
  for (const id of themeIds()) {
    const file = join(repoRoot, "packages/web-themes", id, "theme.css");
    sizes.push([`theme-${id}.css`, compressed(readFileSync(file))]);
  }
  return sizes;
}
