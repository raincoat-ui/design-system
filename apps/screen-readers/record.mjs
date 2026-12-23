// What a screen reader said, written down in two forms: JSON lines for programs, and Markdown for a
// person to read. Each line is one thing that was done, what was heard after it, and, on the web,
// where keyboard focus was.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** One spoken phrase on one line, without the characters that only separate phrases. */
export function clean(phrase) {
  return phrase.replace(/\s+/g, " ").trim();
}

/** The Markdown of one step. */
export function markdown({ did, heard, focus, note }) {
  const said = heard.length > 0 ? heard.map((phrase) => `“${phrase}”`).join(" · ") : "*(silence)*";
  const where = focus === undefined ? "" : ` — focus: ${focus ?? "none"}`;
  return `- **${did}**${note ? ` (${note})` : ""}: ${said}${where}\n`;
}

/** Writes to <folder>/<name>.jsonl and <folder>/<name>.md, and to the log of the job. */
export function recorder(folder, name, title) {
  const lines = join(folder, `${name}.jsonl`);
  const page = join(folder, `${name}.md`);
  mkdirSync(dirname(lines), { recursive: true });
  writeFileSync(lines, "");
  writeFileSync(page, `# ${title}\n`);
  return {
    section(text) {
      appendFileSync(lines, `${JSON.stringify({ section: text })}\n`);
      appendFileSync(page, `\n## ${text}\n\n`);
      console.log(`\n== ${text}`);
    },
    step(entry) {
      const step = { ...entry, heard: entry.heard.map(clean).filter(Boolean) };
      appendFileSync(lines, `${JSON.stringify(step)}\n`);
      const text = markdown(step);
      appendFileSync(page, text);
      console.log(text.trimEnd());
      return step;
    },
  };
}
