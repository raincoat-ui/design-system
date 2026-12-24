#!/usr/bin/env node
// For one run only: hears how VoiceOver in Safari takes several ways to open a dialog, and to show a
// toast over it, so that the one that works is chosen by ear. The ways are tried from inside the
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

/** Runs in the page: one way for a dialog to open. */
function prepare({ modal, offAfter, offAtToast, sayAgain, late, again }) {
  const isDialog = (element) => /^(alert)?dialog$/.test(element.getAttribute("role") ?? "");
  const dialogs = () => [...document.querySelectorAll("[role=dialog],[role=alertdialog]")];
  const off = () => {
    for (const dialog of dialogs()) dialog.removeAttribute("aria-modal");
  };
  if (modal) {
    // Before the dialog is in the page, as when React renders it.
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      set.call(this, name, value);
      if (name === "role" && isDialog(this)) set.call(this, "aria-modal", "true");
    };
  }
  if (late) {
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...options) {
      if (!this.closest("[role=dialog],[role=alertdialog]") || window.__opened) {
        return focus.apply(this, options);
      }
      window.__opened = true;
      setTimeout(() => focus.apply(this, options), late);
    };
  }
  let open = false;
  let toasted = false;
  new MutationObserver(() => {
    const opened = dialogs().length > 0;
    if (opened && !open) {
      if (offAfter) setTimeout(off, offAfter);
      if (again) {
        setTimeout(() => {
          const element = document.activeElement;
          element.blur();
          element.focus();
        }, again);
      }
    }
    open = opened;
    const toast = document.querySelector('[data-slot="toast"]') !== null;
    if (toast && !toasted) {
      if (offAtToast) off();
      if (sayAgain) {
        const status = document.querySelector('[data-slot="toast-announcer"]');
        const text = status.textContent;
        status.textContent = "";
        setTimeout(() => {
          status.textContent = text;
        }, sayAgain);
      }
    }
    toasted = toast;
  }).observe(document.documentElement, { childList: true, subtree: true });
  return 0;
}

const WAYS = {
  "without aria-modal": {},
  "with aria-modal": { modal: true },
  "aria-modal, gone after 1 s": { modal: true, offAfter: 1000 },
  "aria-modal, gone after 0.3 s": { modal: true, offAfter: 300 },
  "aria-modal, gone when a toast comes": { modal: true, offAtToast: true },
  "aria-modal, gone when a toast comes, which is said 0.3 s later": {
    modal: true,
    offAtToast: true,
    sayAgain: 300,
  },
  "without aria-modal, focus 0.15 s later": { late: 150 },
  "without aria-modal, focus 0.6 s later": { late: 600 },
  "without aria-modal, focus once more after 0.5 s": { again: 500 },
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
  await noteModal();
}

/** Writes down whether the open dialog has aria-modal now, to be sure of what was heard. */
async function noteModal() {
  const modal = await page.run(
    "document.querySelector('[role=dialog],[role=alertdialog]')?.getAttribute('aria-modal')",
  );
  record.step({ did: "aria-modal now", heard: [], note: String(modal) });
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
  spawn("/usr/bin/open", ["-a", "Safari", `${page.url}/toast`], { stdio: "ignore" }).unref();
  await opened;
  await wait(3000);
  await macOSActivate("Safari");
  await wait(1000);
  await reader.interact(FULL);

  for (const [name, way] of Object.entries(WAYS)) {
    await attempt(`Address, ${name}`, async () => {
      await open("/toast", "Edit address", way);
      await step("next", () => reader.next(FULL));
      await step("next", () => reader.next(FULL));
      for (let count = 0; count < 4 && !(await page.focus())?.includes("Save draft"); count++) {
        await press("Alt+Tab", 0, "Tab");
      }
      await press("Enter", 4000, "Enter, on “Save draft”");
      await noteModal();
      await press("F8", 1500);
      await press("Escape", 1500);
      await press("Escape", 1500);
    });
  }
  for (const button of ["Rename", "Delete address"]) {
    for (const [name, way] of Object.entries(WAYS)) {
      if (way.offAtToast) continue;
      await attempt(`${button}, ${name}`, async () => {
        await open("/dialog", button, way);
        await step("next", () => reader.next(FULL));
        await step("next", () => reader.next(FULL));
        await press("Escape", 1500);
      });
    }
  }

  await attempt("The keyboard after VoiceOver's own commands", async () => {
    const commands = reader.keyboardCommands;
    const ways = {
      "top, by the driver": () => reader.perform(commands.moveToAreaTop, FULL),
      "top, as keys": () => reader.press("Control+Option+Shift+Home", FULL),
      "next heading, by the driver": () => reader.perform(commands.findNextHeading, FULL),
      "next heading, as keys": () => reader.press("Control+Option+Command+h", FULL),
      "what has the keyboard, by the driver": () =>
        reader.perform(commands.describeItemWithKeyboardFocus, FULL),
      "what has the keyboard, as keys": () => reader.press("Control+Option+F4", FULL),
      next: () => reader.next(FULL),
    };
    for (const [name, run] of Object.entries(ways)) {
      await page.go("/toast");
      await wait(1500);
      await macOSActivate("Safari");
      await keyboardToPage();
      await page.run("document.querySelectorAll('main button')[1].focus(), 0");
      await wait(500);
      const before = await hasKeyboard();
      await step(name, run);
      const after = await hasKeyboard();
      await macOSActivate("Safari");
      await wait(500);
      const brought = await hasKeyboard();
      record.step({
        did: "the page has the keyboard",
        heard: [],
        note: `before ${before}, after ${after}, with Safari brought to the front ${brought}`,
      });
    }
  });
} finally {
  await reader.stop();
  page.close();
}
process.exit(failed > 0 ? 1 : 0);
