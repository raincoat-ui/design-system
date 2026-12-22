// The licenses of what the Gradle builds download: test dependencies, build plugins, and
// everything those bring. tools/gradle/lock.mjs records what each one's POM declares in
// licenses/gradle.json, and check.mjs compares that with the allowlist.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** A Maven file that only describes a component. One with nothing else brings no code. */
const DESCRIBES = /\.(pom|module)$/;

const decode = (text) =>
  text
    .replaceAll(
      /&(lt|gt|quot|apos);/g,
      (_, name) => ({ lt: "<", gt: ">", quot: '"', apos: "'" })[name],
    )
    .replaceAll("&amp;", "&");

/** The components with code in Gradle's verification metadata, as {group, name, version}. */
export function componentsWithCode(xml) {
  const found = [];
  for (const [, attributes, body] of xml.matchAll(/<component ([^>]*)>(.*?)<\/component>/gs)) {
    const attribute = (name) => attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    const files = [...body.matchAll(/<artifact name="([^"]*)"/g)].map(([, file]) => file);
    if (files.some((file) => !DESCRIBES.test(file))) {
      found.push({
        group: attribute("group"),
        name: attribute("name"),
        version: attribute("version"),
      });
    }
  }
  return found;
}

const element = (xml, name) =>
  xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>(.*?)</${name}>`, "s"))?.[1].trim();

/** What a POM says of its license and its parent. */
export function readPom(source) {
  const xml = source.replaceAll(/<!--.*?-->/gs, "");
  const licenses = [
    ...(element(xml, "licenses") ?? "").matchAll(/<license>(.*?)<\/license>/gs),
  ].map(([, license]) => ({
    name: decode(element(license, "name") ?? "").replaceAll(/\s+/g, " "),
    url: decode(element(license, "url") ?? ""),
  }));
  const parent = element(xml, "parent");
  return {
    licenses,
    parent: parent && {
      group: element(parent, "groupId"),
      name: element(parent, "artifactId"),
      version: element(parent, "version"),
    },
  };
}

/** The POM of a component in Gradle's cache of downloads, or undefined. */
export function cachedPom({ group, name, version }) {
  const home = process.env.GRADLE_USER_HOME ?? join(homedir(), ".gradle");
  const dir = join(home, "caches/modules-2/files-2.1", group, name, version);
  if (!existsSync(dir)) return undefined;
  const file = `${name}-${version}.pom`;
  // Each file is in a directory named after its checksum.
  const holder = readdirSync(dir).find((checksum) => existsSync(join(dir, checksum, file)));
  return holder && readFileSync(join(dir, holder, file), "utf8");
}

/**
 * The licenses that a component's POM declares, or the nearest of its parents that declares any,
 * as Maven inherits them.
 * @throws when a POM is missing, because then nothing is known.
 */
export function declaredLicenses(component, pom = cachedPom) {
  let current = component;
  for (let depth = 0; current && depth < 10; depth++) {
    const source = pom(current);
    if (!source) {
      const { group, name, version } = current;
      throw new Error(`the POM of ${group}:${name}:${version} is not in Gradle's cache`);
    }
    const { licenses, parent } = readPom(source);
    if (licenses.length > 0) return licenses;
    current = parent;
  }
  return [];
}

// What POMs call the licenses that may be used. A name is trusted only as a whole, so that
// "Similar to Apache License but ..." is not taken for Apache-2.0.
const NAMES = [
  ["Apache-2.0", /^(the )?apache([- ]software)?[- ](license,? ?)?(v(ersion )?)?2(\.0)?$/i],
  ["MIT", /^(the )?mit( license)?$/i],
  // Its text is the MIT License: https://www.bouncycastle.org/about/license/
  ["MIT", /^bouncy castle licen[cs]e$/i],
  ["BSD-3-Clause", /^(bsd-3-clause|3-clause bsd license|new bsd license)$/i],
  // The Eclipse Distribution License 1.0 is the 3-clause BSD license, as its own page says.
  ["BSD-3-Clause", /^(eclipse distribution license - v|edl) 1\.0$/i],
  ["EPL-2.0", /^eclipse public license,?( version| v)? ?2\.0$/i],
];

/** The SPDX identifier for a license as a POM names it, or the name itself when it is not known. */
export const spdx = ({ name, url }) =>
  NAMES.find(([, pattern]) => pattern.test(name))?.[0] ?? (name || url || "none declared");

/** Rows for the license gate from licenses/gradle.json. */
export function gradleRows(recorded) {
  return Object.entries(recorded).map(([coordinates, licenses]) => {
    const [group, name, version] = coordinates.split(":");
    return {
      name: `${group}:${name}`,
      version,
      // Maven does not say whether two licenses are a choice. All of them have to be allowed; one
      // that is a choice needs a correction, with its evidence.
      license: licenses.map(spdx).join(" AND "),
    };
  });
}

/** Problems with the record itself: a component that it lacks, or that is no longer used. */
export function recordProblems(recorded, components) {
  const used = new Set(components.map(({ group, name, version }) => `${group}:${name}:${version}`));
  const known = new Set(Object.keys(recorded));
  return [
    ...[...used].filter((id) => !known.has(id)).map((id) => `${id} is not in it`),
    ...[...known].filter((id) => !used.has(id)).map((id) => `${id} is no longer used`),
  ];
}
