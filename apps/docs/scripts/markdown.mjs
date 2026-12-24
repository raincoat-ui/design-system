// What the generated pages are written with: Markdown and HTML snippets, shared by the
// generator and the renditions of each component (renditions/<id>.mjs).
import { hexOf, MODES } from "@raincoat-ui/tokens";

export const MODE_LABEL = {
  light: "Light",
  dark: "Dark",
  "light-hc": "Light, high contrast",
  "dark-hc": "Dark, high contrast",
};

export const code = (text) => `\`${text}\``;

/**
 * A token's name for a table: its id, and, for a deprecated token, what to use instead, so
 * that people reading the reference see it as an IDE would show them (ADR 0020).
 */
export const tokenName = (token) =>
  token.deprecated
    ? `${code(token.id)}<br>**Deprecated:** ${String(token.deprecated === true ? "" : token.deprecated).replaceAll("|", "\\|")}`
    : code(token.id);

const alphaOf = (color) => color.alpha ?? 1;

/** " at 40%" for a translucent color, nothing for an opaque one. */
export const opacity = (color) =>
  alphaOf(color) < 1 ? ` at ${Math.round(alphaOf(color) * 100)}%` : "";

/**
 * A swatch of a color value, or a ramp chip with `kind` "rc-chip". A translucent color is
 * drawn over hatching in the text color, which shows through it (site.css, .rc-translucent).
 */
export const swatch = (color, kind = "rc-swatch") => {
  if (alphaOf(color) === 1)
    return `<span class="${kind}" style="background:${hexOf(color)}"></span>`;
  const alpha = Math.round(alphaOf(color) * 255)
    .toString(16)
    .padStart(2, "0");
  return `<span class="${kind} rc-translucent" style="--rc-fill:${hexOf(color)}${alpha}"></span>`;
};

/** A color value as a table cell: its swatch, its hex, and its opacity when translucent. */
export const colorCell = (color) =>
  `<span class="rc-color">${swatch(color)}${code(hexOf(color))}</span>${opacity(color)}`;

const lengths = ({ offsetX, offsetY, blur, spread }) => [offsetX, offsetY, blur, spread];

/** Whether a shadow draws anything: a layer with some opacity, and an offset, blur, or spread. */
export const draws = (shadow) =>
  []
    .concat(shadow)
    .some(
      (layer) => alphaOf(layer.color) > 0 && lengths(layer).some((length) => length.value !== 0),
    );

/** A shadow value: "None" when it draws nothing, else each layer's x, y, blur, spread, and color. */
export const shadowCell = (shadow) => {
  if (!draws(shadow)) return "None";
  return []
    .concat(shadow)
    .map(
      (layer) =>
        `${code(
          lengths(layer)
            .map(({ value, unit }) => `${value}${unit}`)
            .join(" "),
        )} ${colorCell(layer.color)}`,
    )
    .join("<br>");
};

// A cell is one line, and a pipe in it is text, not a column break.
const cell = (text) =>
  String(text)
    .replace(/\s*\n\s*/g, " ")
    .replaceAll("|", "\\|");

/** What a cell reads as, without its markup. */
const textOf = (markdown) =>
  markdown
    .replace(/<[^>]*>/g, " ")
    .replace(/\]\([^)]*\)/g, "")
    .replace(/[`*[\]]/g, "")
    .trim();

/** A cell is long when it says more than this outside code, or more than LONG_CODE with it. */
const LONG_PROSE = 32;
const LONG_CODE = 64;
const long = (cell) =>
  textOf(cell.replace(/`[^`]*`/g, "")).length > LONG_PROSE || textOf(cell).length > LONG_CODE;

/**
 * A Markdown table in the frame that site.css lays it out in. The table is as wide as the reading
 * column. On a phone, a table of three columns or more with a long cell is stacked, because its
 * columns would hold a few words a line: each row becomes a block, its first cell on top and the
 * others below it, each beside its column's name. Any other table keeps its columns, and scrolls
 * sideways when they do not fit.
 */
const frame = (markdown, head, rows) => {
  const stacks = head.length > 2 && rows.some((row) => row.some(long));
  const names = head
    .map((name, at) => `--rc-column-${at + 1}:${JSON.stringify(textOf(name))}`)
    .join(";")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  const attributes = stacks ? ` data-stacks style="${names}"` : "";
  return `<div class="rc-table"${attributes}>\n\n${markdown}\n\n</div>`;
};

export const table = (head, rows) => {
  const cells = rows.map((row) => row.map(cell));
  const markdown = [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`]
    .concat(cells.map((row) => `| ${row.join(" | ")} |`))
    .join("\n");
  return frame(markdown, head, cells);
};

/** The same frame around every table of a document, outside fenced code. */
export const frameTables = (text) =>
  text
    .split(/^((?:```|~~~)[\s\S]*?^(?:```|~~~)[^\n]*$)/m)
    .map((part, at) =>
      at % 2 === 1
        ? part
        : part.replace(/^\|.*\|[ \t]*\n\|[ :|-]+\|[ \t]*(?:\n\|.*\|[ \t]*)+$/gm, (markdown) => {
            const [head, , ...rows] = markdown.split("\n").map((line) =>
              line
                .trim()
                .slice(1, -1)
                .split(/(?<!\\)\|/)
                .map((text) => text.trim()),
            );
            return frame(markdown, head, rows);
          }),
    )
    .join("");

export const dimension = ({ value, unit }) =>
  unit === "rem" ? `${value}rem (${value * 16}px)` : `${value}${unit}`;

/** "focus-visible" becomes "Focus visible". */
export const readable = (key) => `${key[0].toUpperCase()}${key.slice(1).replaceAll("-", " ")}`;

/** "a", "a and b", "a, b, and c"; or with "or". */
export const list = (items, conjunction = "and") =>
  items.length < 3
    ? items.join(` ${conjunction} `)
    : `${items.slice(0, -1).join(", ")}, ${conjunction} ${items.at(-1)}`;

/**
 * A plate: specimens in a frame, drawn with the theme's custom properties alone. Starlight's
 * "not-content" keeps the page's own spacing between paragraphs out of them.
 */
export const stage = (specimens, attributes = "") =>
  `<div class="rc-stage not-content"${attributes && ` ${attributes}`}>${specimens}</div>`;

/**
 * The same specimens on a plate per color mode, then on one at compact density. Each plate
 * sets data-theme (and data-density) and nothing else, so specimens styled only with the theme
 * stylesheet's custom properties show every mode, and that a mode works on a nested element.
 */
export const platesInEveryMode = (specimens) =>
  MODES.map((mode) => `### ${MODE_LABEL[mode]}\n\n${stage(specimens, `data-theme="${mode}"`)}`)
    .concat(
      `### Compact density\n\n${stage(specimens, 'data-theme="light" data-density="compact"')}`,
    )
    .join("\n\n");
