#!/usr/bin/env node
// Goes through the Android reference app with TalkBack on, by touch, as a person would who cannot
// see it, and writes down everything that TalkBack says:
//
//   node android/listen.mjs <results> [screen ...]
//
// An emulator with TalkBack has to be running (a system image with Google Play has it), with the
// reference app and the speech engine of engine/ installed. It writes down what it hears, and checks
// only what an audit found wrong before.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { recorder } from "../record.mjs";
import { shell, talkBack, wait } from "./device.mjs";
import { screens } from "./screens.mjs";

const [results, ...wanted] = process.argv.slice(2);
if (!results) {
  console.error("usage: listen.mjs <results> [screen ...]");
  process.exit(2);
}
const APP = "io.github.raincoatui.reference/.MainActivity";
mkdirSync(results, { recursive: true });
const record = recorder(results, "talkback", "TalkBack, Android");
const device = await talkBack();
let pictures = 0;
let failed = 0;

const person = {
  section: record.section,
  wait,
  note: (did, text) => record.step({ did, heard: [], note: text }),
  /** Does something, and writes down what TalkBack says after it. */
  async step(did, action, { quiet, most, note } = {}) {
    await device.heard({ quiet: 100 });
    await action();
    return record.step({ did, heard: await device.heard({ quiet, most }), note });
  },
  next: () => person.step("swipe right", () => device.swipe([25, 50], [75, 50])),
  previous: () => person.step("swipe left", () => device.swipe([75, 50], [25, 50])),
  act: (options) =>
    person.step("double tap", () => device.doubleTap(), { quiet: 2500, ...options }),
  back: () => person.step("back", () => shell("input keyevent BACK"), { quiet: 2500 }),
  key: (name, options) =>
    person.step(`key ${name}`, () => shell(`input keyevent ${name}`), { quiet: 1500, ...options }),
  type: (text) =>
    person.step(`type “${text}”`, () => shell(`input text ${text.replaceAll(" ", "%s")}`), {
      quiet: 1500,
    }),
  listen: (seconds) =>
    person.step(`listen for ${seconds} s`, () => wait(seconds * 1000), { quiet: 500 }),
  picture(name) {
    pictures += 1;
    device.picture(join(results, `${String(pictures).padStart(2, "0")}-${name}.png`));
  },
  /** Opens a screen of the app with TalkBack already on, as a person has it. */
  open: (screen) =>
    person.step(`open “${screen}”`, () => shell(`am start -S -W -n ${APP} -e screen ${screen}`), {
      quiet: 3000,
    }),
  /** Item by item to the end: TalkBack stays there once, and then goes round to the start. */
  async walk({ most = 80 } = {}) {
    const said = [];
    let silent = 0;
    for (let count = 0; count < most; count++) {
      const { heard } = await person.next();
      const words = heard.join(" ");
      silent = words ? 0 : silent + 1;
      if (silent === 3) return;
      // Round to the start of what is on the screen, after the silence at the end. A card whose
      // picture has scrolled away is heard again without it.
      if (words && said.at(-1) === "" && said.some((before) => before.endsWith(words))) return;
      said.push(words);
    }
  },
  /** Item by item to the one whose words start with these. */
  async to(name, { most = 60 } = {}) {
    for (let count = 0; count < most; count++) {
      const { heard } = await person.next();
      if (heard.some((phrase) => phrase.startsWith(name))) return heard;
    }
    throw new Error(`Swiping did not reach “${name}”`);
  },
  /** Checks something for a fault that was fixed once. */
  check(right, what) {
    if (!right) failed += 1;
    person.note(right ? "as it should be" : "WRONG", what);
  },
};

try {
  await wait(15000); // TalkBack says that it is on, and may open its own introduction
  record.section("Versions");
  person.note("Android", shell("getprop ro.build.fingerprint"));
  person.note("TalkBack", device.version);
  record.step({ did: "TalkBack comes on", heard: await device.heard() });
  person.picture("talkback-on");
  shell("input keyevent HOME");
  await wait(2000);
  for (const [name, visit] of Object.entries(screens)) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    try {
      await visit(person);
    } catch (error) {
      failed += 1;
      person.note(`${name} broke off`, error.message);
      person.picture(`${name}-broke-off`);
      console.error(error);
    }
  }
} finally {
  device.close();
}
process.exit(failed > 0 ? 1 : 0);
