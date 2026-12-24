// What a person does on each screen of the web reference app, from the audit's protocol
// (docs/maintaining/accessibility-audit.md): read it from top to bottom, go through its headings,
// use it with the keyboard alone, and then what is particular to its component.

/** The parts that are the same on every screen. */
async function readAll(person, name, path) {
  person.section(`${name}: read from top to bottom`);
  await person.open(path);
  await person.topOfPage();
  await person.walk();
  person.section(`${name}: headings`);
  await person.headings();
  person.section(`${name}: Tab`);
  await person.open(path);
  await person.tab();
}

const LAST_ACTION = "document.querySelector('[data-testid=last-action]').textContent";
const TOASTS =
  "[...document.querySelectorAll('[data-slot=toast]')].map((toast) => toast.textContent).join() || 'none'";

export const screens = {
  async button(person) {
    await readAll(person, "Button", "/");
    person.section("Button: a loading button");
    await person.open("/");
    await person.tabTo("Send invite");
    await person.press("Space", { listen: 1500 });
    await person.press("Enter", { listen: 1500 });
    person.section("Button: activate");
    await person.open("/");
    await person.tabTo("Save changes");
    await person.press("Space", { listen: 1500 });
  },

  async input(person) {
    await readAll(person, "Input", "/input");
    person.section("Input: send an empty form, then correct it");
    await person.open("/input");
    await person.tabTo("Send");
    await person.press("Enter", { listen: 2500 });
    await person.type("Ana Lima");
    await person.press("Tab", { listen: 1500 });
    await person.type("ana@example.com");
    await person.press("Shift+Tab", { listen: 1000 });
    await person.tabTo("Send");
    await person.press("Enter", { listen: 2500 });
    person.section("Input: a read-only field");
    await person.open("/input");
    await person.tabTo("Account number");
    await person.type("1");
    await person.press("Shift+End", { listen: 1000, did: "Shift+End, to select its text" });
  },

  async card(person) {
    await readAll(person, "Card", "/card");
    person.section("Card: activate a card");
    await person.open("/card");
    await person.tabTo("Start a return");
    await person.press("Enter", { listen: 1500 });
  },

  async dialog(person) {
    await readAll(person, "Dialog", "/dialog");
    const inside = async (button, title) => {
      person.section(`Dialog: ${title}`);
      await person.open("/dialog");
      await person.tabTo(button);
      await person.press("Enter", { listen: 4000, did: `Enter, on “${button}”` });
    };
    for (const [button, title] of [
      ["Rename", "a dialog with a form"],
      ["Delete address", "an alert dialog"],
      ["Share", "a bottom sheet"],
      ["Filters", "an end sheet"],
    ]) {
      await inside(button, title);
      person.section(`Dialog: ${title}, with Tab`);
      for (let count = 0; count < 5; count++) await person.press("Tab");
      person.section(`Dialog: ${title}, read inside`);
      await person.topOfDialog();
      await person.walk({ most: 14 });
      person.section(`Dialog: ${title}, Escape`);
      await person.press("Escape", { listen: 1500 });
      // NVDA uses up the first Escape to leave a field, and the second one is the dialog's.
      if (
        (await person.ask("document.querySelectorAll('[role=dialog],[role=alertdialog]').length")) >
        0
      ) {
        await person.press("Escape", { listen: 1500, did: "Escape again" });
      }
      person.note(
        "the line on the page",
        await person.ask("document.querySelector('[data-testid=status]').innerText"),
      );
    }
    await inside("Terms of use", "long content");
    await person.topOfDialog();
    await person.walk({ most: 5 });
    await person.press("Escape", { listen: 1500 });
  },

  async tabs(person) {
    await readAll(person, "Tabs", "/tabs");
    person.section("Tabs: select with the arrow keys");
    await person.open("/tabs");
    await person.tabTo("Details");
    await person.press("ArrowRight", { listen: 1500 });
    await person.press("End", { listen: 1500 });
    await person.press("ArrowRight", { listen: 1500, did: "ArrowRight, past the last tab" });
    await person.press("ArrowRight", { listen: 1500 });
    await person.press("Tab", { did: "Tab, to the panel" });
    await person.press("Tab");
    person.section("Tabs: after selecting, the next item is the panel");
    await person.open("/tabs");
    await person.tabTo("Details");
    await person.press("ArrowRight", { listen: 1500 });
    if (person.readerName === "nvda") await person.press("Escape", { did: "Escape, to read on" });
    await person.next();
    await person.next();
    await person.next();
    person.section("Tabs: a tab off the edge");
    await person.tabTo("Tổng quan");
    await person.press("End", { listen: 1500 });
    person.note(
      "the last tab in view",
      await person.ask(
        "(()=>{const t=document.activeElement.getBoundingClientRect(),l=document.activeElement.closest('[role=tablist]').getBoundingClientRect();return String(t.left>=l.left-1&&t.right<=l.right+1)})()",
      ),
    );
    person.section("Tabs: manual activation");
    await person.tabTo("Note");
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowRight"]) {
      await person.press(key, { listen: 2000 });
    }
    await person.press("Space", { listen: 1500 });
  },

  async toast(person) {
    await readAll(person, "Toast", "/toast");
    const start = async (title, button) => {
      person.section(`Toast: ${title}`);
      await person.open("/toast");
      await person.tabTo(button);
      await person.press("Enter", { listen: 3500, did: `Enter, on “${button}”` });
    };
    person.section("Toast: without an action");
    await person.open("/toast");
    await person.tabTo("Archive message");
    await person.pressAndListen(9, "press “Archive message”, and listen for 9 s");
    person.note("the toasts now", await person.ask(TOASTS));
    await start("with an action, reached with F8", "Delete address");
    await person.press("F8", { listen: 1500 });
    await person.press("Tab", { listen: 1000 });
    await person.press("Tab", { listen: 1000 });
    await person.press("Shift+Tab", { listen: 1000 });
    await person.press("Enter", { listen: 2000 });
    person.note("the line on the page", await person.ask(LAST_ACTION));
    person.section("Toast: two in a row");
    await person.open("/toast");
    await person.tabTo("Copy two links");
    await person.pressAndListen(15, "press “Copy two links”, and listen for 15 s");
    person.note("the toasts now", await person.ask(TOASTS));
    person.section("Toast: over an open dialog");
    await person.open("/toast");
    await person.tabTo("Edit address");
    await person.press("Enter", { listen: 2500, did: "Enter, on “Edit address”" });
    await person.tabTo("Save draft");
    await person.press("Enter", { listen: 3500, did: "Enter, on “Save draft”" });
    person.note("the toasts now", await person.ask(TOASTS));
    // Without F8, as on a touch screen: whether the reading cursor gets from the dialog to it.
    await person.walk({ most: 6 });
    await person.press("F8", { listen: 1500 });
    await person.press("Tab", { listen: 1000 });
    await person.press("Enter", { listen: 2000 });
    person.note("the line on the page", await person.ask(LAST_ACTION));
  },

  async typography(person) {
    await readAll(person, "Typography", "/typography");
  },
};
