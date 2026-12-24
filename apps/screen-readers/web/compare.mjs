#!/usr/bin/env node
// For one run only: hears whether VoiceOver in Safari says the name of a tab that an arrow key moves
// focus to without selecting it, with the tabs as they are built, with a wait, and with plain HTML.
// It is removed with the next commit.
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
const record = recorder(results, "compare", "VoiceOver, Safari: arrow keys on tabs");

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

/** Runs in the page: puts a button in front of a set of tabs, and focus on it. */
function prepare({ group, after, plain }) {
  const list = [...document.querySelectorAll("[role=tablist]")].find(
    (element) => element.getAttribute("aria-label") === group,
  );
  let front = list.closest("[data-slot=tabs]");
  if (after) {
    let arrow = -1000;
    addEventListener(
      "keydown",
      ({ key }) => {
        if (key.startsWith("Arrow")) arrow = performance.now();
      },
      true,
    );
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...options) {
      if (performance.now() - arrow > 50) return focus.apply(this, options);
      setTimeout(() => focus.apply(this, options), after);
    };
  }
  if (plain) {
    const box = document.createElement("div");
    box.innerHTML = `<div role="tablist" aria-label="Plain">
      <button role="tab" aria-selected="true" aria-controls="plain-panel" tabindex="0">Note</button>
      <button role="tab" aria-selected="false" tabindex="-1">History</button></div>
      <div role="tabpanel" id="plain-panel" tabindex="0" aria-label="Note">A note</div>`;
    const tabs = [...box.querySelectorAll("button")];
    box.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow")) return;
      const next = tabs[1 - tabs.indexOf(event.target)];
      if (plain === "roving") for (const tab of tabs) tab.tabIndex = tab === next ? 0 : -1;
      next.focus();
    });
    front.before(box);
    front = box;
  }
  const button = document.createElement("button");
  button.textContent = "In front";
  front.before(button);
  button.focus();
  return 0;
}

const WAYS = {
  "as built, selected with Space": { group: "Order" },
  "as built, 0.15 s later": { group: "Order", after: 150 },
  "plain HTML": { group: "Order", plain: "roving" },
  "plain HTML, tabindex left alone": { group: "Order", plain: "fixed" },
  "as built, selected by focus": { group: "Product" },
};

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
  spawn("/usr/bin/open", ["-a", "Safari", `${page.url}/tabs`], { stdio: "ignore" }).unref();
  await opened;
  await wait(3000);
  await macOSActivate("Safari");
  await wait(1000);
  await reader.interact(FULL);

  for (let round = 1; round <= 4; round++) {
    for (const [name, way] of Object.entries(WAYS)) {
      await attempt(`${name}, ${round}`, async () => {
        await page.go("/tabs");
        await wait(1500);
        await macOSActivate("Safari");
        await keyboardToPage();
        await page.run(`(${prepare})(${JSON.stringify(way)})`);
        await press("Alt+Tab", 1500, "Tab");
        for (const key of ["ArrowRight", "ArrowLeft", "ArrowRight", "ArrowLeft"]) {
          await press(key, 2000);
        }
      });
    }
  }
} finally {
  await reader.stop();
  page.close();
}
process.exit(failed > 0 ? 1 : 0);
