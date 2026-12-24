#!/usr/bin/env node
// For one run only: hears how VoiceOver in Safari takes several ways for focus to move into a dialog,
// and whether the button behind stays in reach, so that the one that works is chosen by ear. The ways are tried from inside the
// page, on the app as it is built. It is removed with the next commit.
//
//   node web/compare.mjs <folder of the built app> <results>
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { macOSActivate, voiceOver as reader } from "@guidepup/guidepup";
import { recorder } from "../record.mjs";
import { servePage } from "./page.mjs";

const [app, results] = process.argv.slice(2);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const FULL = { capture: true };
const page = await servePage(resolve(app));
const record = recorder(results, "compare", "VoiceOver, Safari: ways to open a dialog");

async function step(did, action, listen = 0) {
  await reader.clearSpokenPhraseLog();
  await page.run("window.__keys.splice(0).length");
  await action();
  if (listen > 0) await reader.capture(() => wait(listen), FULL);
  const heard = [...(await reader.spokenPhraseLog())];
  const keys = await page.run("window.__keys.splice(0).join(' ')");
  return record.step({ did, heard, focus: await page.focus(), note: `keys: ${keys || "none"}` });
}
const press = (key, listen, did = key) => step(did, () => reader.press(key, FULL), listen);

/** Runs in the page: one way for focus to move into a dialog. The app itself moves it at once. */
function prepare({ first, after, again }) {
  Object.defineProperty(navigator, "userAgent", { value: "AppleWebKit/537.36 Chrome/143.0.0.0" });
  const DIALOG = "[role=dialog],[role=alertdialog]";
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...options) {
    const dialog = this.closest(DIALOG);
    if (!dialog || window.__opened) return focus.apply(this, options);
    window.__opened = true;
    if (again) focus.apply(this, options);
    if (first === "nothing") document.activeElement.blur();
    if (first === "dialog") focus.call(dialog);
    setTimeout(() => {
      if (again) this.blur();
      focus.apply(this, options);
    }, after);
  };
  return 0;
}

const WAYS = {
  "0.15 s later, the button behind first": { after: 150 },
  "0.15 s later, nothing first": { after: 150, first: "nothing" },
  "0.15 s later, the dialog first": { after: 150, first: "dialog" },
  "0.3 s later, the dialog first": { after: 300, first: "dialog" },
  "at once, and once more after 0.15 s": { after: 150, again: true },
};

/** Opens a dialog from its button, which the keyboard reaches, and hears what is said. */
async function open(path, button, way) {
  await page.go(path);
  await wait(1500);
  await macOSActivate("Safari");
  await keyboardToPage();
  await page.run(`(${prepare})(${JSON.stringify(way)})`);
  // To the control beside it, from inside the page, and from there with the keyboard.
  const back = await page.run(`(() => {
    const controls = [...document.querySelectorAll("main button")];
    const index = controls.findIndex((control) => control.textContent === ${JSON.stringify(button)});
    (controls[index - 1] ?? controls[index + 1]).focus();
    return index === 0;
  })()`);
  for (let count = 0; count < 4 && !(await page.focus())?.includes(button); count++) {
    await press(back ? "Alt+Shift+Tab" : "Alt+Tab", 0, back ? "Shift+Tab" : "Tab");
  }
  await press("Enter", 4000, `Enter, on “${button}”`);
}

/** Whether a key that nothing uses reaches the page. */
async function hasKeyboard() {
  await page.run("window.__keys.splice(0).length");
  await reader.press("F13", { capture: false });
  await wait(300);
  return page.run("window.__keys.splice(0).length > 0");
}

/** The keyboard back into the page, when a command of VoiceOver's took it out. */
async function keyboardToPage() {
  if (await hasKeyboard()) return;
  for (let count = 0; count < 20 && !(await page.focus()); count++) await reader.next(FULL);
  record.step({
    did: "the keyboard back into the page",
    heard: [],
    focus: await page.focus(),
    note: String(await hasKeyboard()),
  });
}

await reader.start({ capture: true });
let failed = 0;
const attempt = async (name, run) => {
  record.section(name);
  try {
    await run();
  } catch (error) {
    failed += 1;
    record.step({ did: "broke off", heard: [], note: error.message });
  }
};
try {
  const opened = page.opened();
  spawn("/usr/bin/open", ["-a", "Safari", `${page.url}/dialog`], { stdio: "ignore" }).unref();
  await opened;
  await wait(3000);
  await macOSActivate("Safari");
  await wait(1000);
  await reader.interact(FULL);

  for (let round = 1; round <= 3; round++) {
    for (const [name, way] of Object.entries(WAYS)) {
      for (const button of ["Delete address", "Rename", "Share"]) {
        await attempt(`${button}, ${name}, ${round}`, async () => {
          await open("/dialog", button, way);
          if (button === "Delete address") {
            // To the first thing on the page: the button behind has to be hidden.
            await press("Control+Option+Shift+Home");
            await step("previous", () => reader.previous(FULL));
          }
          await press("Escape", 1000);
        });
      }
    }
  }
} finally {
  await reader.stop();
  page.close();
}
process.exit(failed > 0 ? 1 : 0);
