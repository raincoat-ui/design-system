#!/usr/bin/env node
// For one run only: hears whether VoiceOver in Safari says the tab or the tab panel that a key moves
// focus to, in the tabs as they are built and in plain HTML, with the next key at once and after a
// pause. It is removed with the next commit.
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
const record = recorder(
  results,
  "compare",
  "VoiceOver, Safari: from tab to tab, and from a tab to its panel",
);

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
function prepare({ group, plain }) {
  const list = [...document.querySelectorAll("[role=tablist]")].find(
    (element) => element.getAttribute("aria-label") === group,
  );
  let front = list.closest("[data-slot=tabs]");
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
      for (const tab of tabs) tab.tabIndex = tab === next ? 0 : -1;
      next.focus();
    });
    front.before(box);
    front = box;
  }
  const [button, behind] = ["In front", "Behind"].map((label) => {
    const element = document.createElement("button");
    element.textContent = label;
    return element;
  });
  front.before(button);
  front.after(behind);
  button.focus();
  return 0;
}

const PANEL = ["Tab", "Tab", "Tab"];
const ARROWS = ["Tab", "ArrowRight", "ArrowLeft", "ArrowRight", "ArrowLeft"];
/** Each set of tabs, the keys pressed in it, and how long it is quiet after each. */
const WAYS = [
  ["panel, as built, at once", { group: "Media" }, PANEL, 0],
  ["panel, plain HTML, at once", { group: "Media", plain: true }, PANEL, 0],
  ["panel, as built, after a pause", { group: "Media" }, PANEL, 2000],
  ["panel, as built, at once", { group: "Media" }, PANEL, 0],
  ["panel, plain HTML, at once", { group: "Media", plain: true }, PANEL, 0],
  ["arrows, as built, at once", { group: "Order" }, ARROWS, 0],
  ["arrows, plain HTML, at once", { group: "Order", plain: true }, ARROWS, 0],
];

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
    for (const [name, way, keys, pause] of WAYS) {
      await attempt(`${name}, ${round}`, async () => {
        await page.go("/tabs");
        await wait(1500);
        await macOSActivate("Safari");
        await keyboardToPage();
        await page.run(`(${prepare})(${JSON.stringify(way)})`);
        for (const key of keys) await press(key === "Tab" ? "Alt+Tab" : key, pause, key);
      });
    }
  }
} finally {
  await reader.stop();
  page.close();
}
process.exit(failed > 0 ? 1 : 0);
