#!/usr/bin/env node
// Goes through the web reference app with a real screen reader, as a person would who cannot see it,
// and writes down everything that is heard:
//
//   node web/listen.mjs <nvda|voiceover> <chrome|firefox|safari> <folder of the built app> <results> [screen ...]
//
// It reports and does not judge: whether what is heard is right is read from the transcript, next to
// the component's spec (docs/maintaining/accessibility-audit.md). It takes over the keyboard and the
// screen reader's settings, so it runs on the machines of CI and not on a person's own.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as guidepup from "@guidepup/guidepup";
import { recorder } from "../record.mjs";
import { servePage } from "./page.mjs";
import { screens } from "./screens.mjs";

const [readerName, browserName, app, results, ...wanted] = process.argv.slice(2);
if (!results || !["nvda", "voiceover"].includes(readerName)) {
  console.error("usage: listen.mjs <nvda|voiceover> <browser> <built app> <results> [screen ...]");
  process.exit(2);
}
if (!process.env.CI) {
  console.error(
    "This takes over the keyboard and the screen reader's settings. It runs in CI only.",
  );
  process.exit(2);
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const driver = readerName === "nvda" ? guidepup.nvda : guidepup.voiceOver;
const SENDS_KEYS = ["press", "next", "previous", "act", "perform", "nextHeading"];

/** Whether macOS refused a key because System Events, which passes it on, had just quit. */
const isRefused = (error) =>
  Boolean(error) &&
  (/Connection is invalid\. \(-609\)/.test(error.message) || isRefused(error.cause));

/** The driver, which gives a refused key once more. System Events is back by then. */
const reader = new Proxy(driver, {
  get(_target, name) {
    const member = driver[name];
    if (typeof member !== "function") return member;
    if (!SENDS_KEYS.includes(name)) return member.bind(driver);
    return async (...given) => {
      try {
        return await member.apply(driver, given);
      } catch (error) {
        if (!isRefused(error)) throw error;
        console.log(`macOS refused a key (${name}), which is given once more`);
        await wait(2000);
        return member.apply(driver, given);
      }
    };
  },
});
/** NVDA's own key commands. */
const keys = guidepup.nvda.keyboardCommands;
/**
 * VoiceOver's, as the keys a person presses. The driver has commands of its own for them, which
 * first bring VoiceOver to the front: the page then gets no more keys.
 */
const VOICEOVER = {
  top: "Control+Option+Shift+Home",
  goInto: "Control+Option+Shift+ArrowDown",
  nextHeading: "Control+Option+Command+h",
};

/** How each browser is started, with a profile of its own that asks no questions. */
const browsers = {
  chrome(url) {
    const program = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const profile = mkdtempSync(join(tmpdir(), "chrome-"));
    return [
      program,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync",
      "--start-maximized",
      url,
    ];
  },
  firefox(url) {
    const program = "C:\\Program Files\\Mozilla Firefox\\firefox.exe";
    const profile = mkdtempSync(join(tmpdir(), "firefox-"));
    const preferences = {
      "browser.aboutwelcome.enabled": false,
      "browser.shell.checkDefaultBrowser": false,
      "browser.startup.homepage_override.mstone": "ignore",
      "datareporting.policy.dataSubmissionEnabled": false,
      "termsofuse.bypassNotification": true,
      "trailhead.firstrun.didSeeAboutWelcome": true,
    };
    writeFileSync(
      join(profile, "user.js"),
      Object.entries(preferences)
        .map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`)
        .join(""),
    );
    return [program, "-no-remote", "-profile", profile, url];
  },
  safari: (url) => ["/usr/bin/open", "-a", "Safari", url],
};

const page = await servePage(resolve(app));
const record = recorder(results, `${readerName}-${browserName}`, `${readerName}, ${browserName}`);

/** Everything heard since the last time this was asked. */
async function heard() {
  const phrases = [...(await reader.spokenPhraseLog())];
  await reader.clearSpokenPhraseLog();
  return phrases;
}

const FULL = { capture: true };

/** Whether what has focus is a control that uses the arrow keys itself. */
const TAKES_ARROWS = `Boolean(document.activeElement?.matches(
  "input:not([type=checkbox],[type=radio],[type=button]), textarea, select, [role=tab]",
))`;

const MISSED = "the page did not get this key";

/** Every screen starts with its main part. */
const IN_MAIN = /\bmain\b/;

/** What VoiceOver says on a dialog as a whole, and not on something inside of it. */
const ON_DIALOG = /(?<!inside of a )web (alert )?dialog( with \d+ items)?([.,]|$)/;

/** What a scenario can do. Every one of these is written down with what was heard. */
const person = {
  readerName,
  wait,
  section: record.section,
  /** Does something, and writes down what is said, also what is said up to `listen` ms later. */
  async step(did, action, { listen = 0, note, key } = {}) {
    await heard();
    if (key) await page.run("window.__keys.splice(0).length");
    await action();
    if (listen > 0) await reader.capture(() => wait(listen), FULL);
    const missed = key && !(await page.run("window.__keys.splice(0).length > 0"));
    return record.step({
      did,
      heard: await heard(),
      focus: await page.focus(),
      note: missed ? MISSED : note,
    });
  },
  press(key, options = {}) {
    const real = readerName === "voiceover" ? key.replace(/^(Shift\+)?Tab$/, "Alt+$1Tab") : key;
    return this.step(options.did ?? key, () => reader.press(real, FULL), { ...options, key });
  },
  type(text, options) {
    return this.step(`type “${text}”`, () => reader.type(text, { capture: false }), {
      listen: 1500,
      ...options,
    });
  },
  /**
   * Presses the button that has focus, and listens all the way for this long. `press` stops
   * listening for a moment when the key has been said, and misses what comes just then. So this
   * one presses the button from inside the page, while the reader is listened to throughout.
   */
  pressAndListen(seconds, did) {
    const run = async () => {
      await page.run("document.activeElement.click(), 0");
      await wait(seconds * 1000);
    };
    return this.step(did, () => reader.capture(run, FULL));
  },
  next: () => person.step("next", () => reader.next(FULL)),
  previous: () => person.step("previous", () => reader.previous(FULL)),
  /** Activates what the screen reader is on. */
  act: (options) => person.step("activate", () => reader.act(FULL), options),
  listen: (seconds) =>
    person.step(`listen for ${seconds} s`, () => reader.capture(() => wait(seconds * 1000), FULL)),
  ask: (code) => page.run(code),
  note: (did, text) => record.step({ did, heard: [], note: text }),

  /** To the start of the page, or of the dialog over it, with the reading cursor. */
  async top() {
    if (readerName === "nvda") {
      // Out of a field or a tab first, where the arrow keys are the control's. NVDA keeps that
      // Escape for itself. Anywhere else it would go to the page, and close a dialog.
      if (await page.run(TAKES_ARROWS)) {
        await reader.perform(keys.exitFocusMode, { capture: false });
      }
      await reader.press("Control+Home", FULL);
    } else {
      await reader.press(VOICEOVER.top, FULL);
    }
    return record.step({ did: "to the top", heard: await heard(), focus: await page.focus() });
  },

  /** To the start of the page, to read it from there. */
  async topOfPage() {
    const { heard: phrases } = await this.top();
    if (readerName === "voiceover" && !IN_MAIN.test(phrases.join(" "))) await intoThePage();
  },

  /** To the start of the open dialog. VoiceOver can stop at the dialog as a whole, and goes in. */
  async topOfDialog() {
    const { heard: phrases } = await this.top();
    if (readerName === "voiceover" && phrases.some((phrase) => ON_DIALOG.test(phrase))) {
      await this.step("into the dialog", () => reader.press(VOICEOVER.goInto, FULL));
    }
  },

  /** From where the reading cursor is, item by item, until it stays where it is. */
  async walk({ most = 120, back = false } = {}) {
    let last;
    let same = 0;
    for (let count = 0; count < most && same < 2; count++) {
      const { heard: phrases } = back ? await this.previous() : await this.next();
      const words = phrases.join(" ");
      same = words === last ? same + 1 : 0;
      last = words;
    }
  },

  /** Through the page's headings, until there are no more. */
  async headings(most = 30) {
    await this.topOfPage();
    let last;
    for (let count = 0; count < most; count++) {
      const { heard: phrases } = await this.step("next heading", () =>
        readerName === "voiceover"
          ? reader.press(VOICEOVER.nextHeading, FULL)
          : reader.nextHeading(FULL),
      );
      const words = phrases.join(" ");
      if (/no (more|next) heading|not found/i.test(words) || words === last) return;
      last = words;
    }
  },

  /** With Tab through everything that takes focus, until the first of them comes round again. */
  async tab({ most = 40 } = {}) {
    let first;
    for (let count = 0; count < most; count++) {
      const { focus } = await this.press("Tab");
      if (first !== undefined && focus === first) return;
      if (focus === null && count > 0) {
        // In the browser's own controls. Back into the page, where the next screen starts.
        await this.press("Shift+Tab");
        return;
      }
      first ??= focus;
    }
  },

  /** With Tab to the control of this name, as a person without a mouse gets there. */
  async tabTo(name, { most = 40 } = {}) {
    let missed = 0;
    for (let count = 0; count < most && missed < 4; count++) {
      if ((await page.focus())?.includes(name)) return;
      const { note } = await this.press("Tab");
      // With NVDA, Tab goes on through the browser's own controls and comes round to the page.
      missed = readerName === "voiceover" && note === MISSED ? missed + 1 : 0;
      if (missed === 1) await keyboardToPage();
    }
    throw new Error(`Tab did not reach “${name}”`);
  },

  async open(path) {
    await page.go(path);
    await wait(1500);
    if (readerName === "voiceover") await keyboardToPage();
    await heard();
    // The keyboard starts at the top of the page, not in the browser's own controls.
    await page.run("document.body.tabIndex = -1, document.body.focus(), document.body.blur(), 0");
  },
};

/** VoiceOver back into the page, when it is on the window around it: a new page can leave it there. */
async function intoThePage() {
  await heard();
  await reader.press(VOICEOVER.top, FULL);
  let words = (await heard()).join(" ");
  if (IN_MAIN.test(words)) return;
  for (let count = 0; count < 10 && !/web content/.test(words); count++) {
    await reader.next(FULL);
    words = (await heard()).join(" ");
  }
  await reader.press(VOICEOVER.goInto, FULL);
  record.step({ did: "back into the page, which VoiceOver had left", heard: await heard() });
}

/** Whether the page gets the keys that are pressed. Nothing uses this one. */
async function hasKeyboard() {
  await page.run("window.__keys.splice(0).length");
  await reader.press("F13", { capture: false });
  await wait(300);
  return page.run("window.__keys.splice(0).length > 0");
}

/** The keyboard back into the page, if something else has come to the front. */
async function keyboardToPage() {
  if (await hasKeyboard()) return;
  await toFront();
  record.step({
    did: "Safari to the front again, for the keyboard",
    heard: await heard(),
    focus: await page.focus(),
    note: (await hasKeyboard()) ? undefined : "the page still gets no keys",
  });
}

/** Brings the browser's window to the front, where the keys go. */
async function toFront() {
  if (readerName === "voiceover") {
    await guidepup.macOSActivate("Safari");
    await wait(1000);
    return;
  }
  for (let attempt = 0; attempt < 10; attempt++) {
    await reader.perform(keys.reportTitle, FULL);
    const title = await reader.lastSpokenPhrase();
    console.log(`In front: ${title}`);
    if (/raincoat reference app/i.test(title)) return;
    await reader.press("Alt+Escape", { capture: false });
    await wait(500);
  }
  throw new Error("The browser did not come to the front");
}

/**
 * Turns the screen reader on. A machine that has only just been set up can be too slow to answer the
 * driver, which gives up after a few seconds.
 */
async function start() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await reader.start({ capture: true });
    } catch (error) {
      if (attempt === 5) throw error;
      console.log(`The screen reader did not start (try ${attempt}): ${error.message}`);
      await wait(20_000);
    }
  }
}

let failed = 0;
await start();
try {
  const [program, ...options] = browsers[browserName](`${page.url}/`);
  const opened = page.opened();
  spawn(program, options, { detached: true, stdio: "ignore" }).unref();
  await opened;
  await wait(3000);
  await toFront();
  record.section("Versions");
  record.step({
    did: "browser",
    heard: [],
    note: await page.run("navigator.userAgent"),
  });
  if (readerName === "voiceover") {
    // Into the page: VoiceOver starts on the window around it.
    await person.step("into the page", () => reader.press(VOICEOVER.goInto, FULL));
  }
  for (const [name, visit] of Object.entries(screens)) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    try {
      await visit(person);
    } catch (error) {
      // One screen that went wrong does not keep the others from being heard.
      failed += 1;
      record.step({ did: `${name} broke off`, heard: [], note: error.message });
      console.error(error);
    }
  }
} finally {
  await reader.stop();
  page.close();
}
process.exit(failed > 0 ? 1 : 0);
