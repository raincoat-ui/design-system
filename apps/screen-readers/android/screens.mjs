// What a person does on each screen of the Android reference app with TalkBack on, from the audit's
// protocol (docs/maintaining/accessibility-audit.md).

async function readAll(person, name, screen) {
  person.section(`${name}: read from top to bottom`);
  await person.open(screen);
  person.picture(screen);
  await person.walk();
}

export const screens = {
  async input(person) {
    await readAll(person, "Input", "input");
    person.section("Input: send an empty form, then correct it");
    await person.open("input");
    await person.to("Send");
    await person.act({ quiet: 4000 });
    person.picture("input-errors");
    await person.type("Ana Lima");
    await person.next();
    await person.next();
    await person.previous();
  },

  async card(person) {
    await readAll(person, "Card", "card");
    person.section("Card: activate a card");
    await person.open("card");
    const [first] = await person.to("Order 1042");
    person.check(first.startsWith("Order 1042"), "a card is read title first, before its picture");
    await person.to("Start a return");
    await person.act();
  },

  async dialog(person) {
    await readAll(person, "Dialog", "dialog");
    for (const [button, title] of [
      ["Rename file", "a dialog with a form"],
      ["Delete address", "an alert dialog"],
      ["Share", "a bottom sheet"],
      ["Filters", "an end sheet"],
      ["Terms of use", "long content"],
    ]) {
      person.section(`Dialog: ${title}`);
      await person.open("dialog");
      await person.to(button);
      await person.act({ quiet: 4000 });
      person.picture(`dialog-${title.replaceAll(" ", "-")}`);
      await person.walk({ most: 9 });
      await person.back();
      person.picture(`dialog-${title.replaceAll(" ", "-")}-after-back`);
      // Where TalkBack is after closing: one item on from the button that opened the dialog.
      await person.next();
      await person.previous();
    }
  },

  async tabs(person) {
    await readAll(person, "Tabs", "tabs");
    person.section("Tabs: select a tab, and read on to its panel");
    await person.open("tabs");
    await person.to("Reviews");
    await person.act();
    await person.next();
    await person.next();
    person.section("Tabs: a tab off the edge");
    await person.to("Vận chuyển");
    await person.next();
    person.picture("tabs-off-the-edge");
    await person.act();
  },

  async toast(person) {
    await readAll(person, "Toast", "toast");
    person.section("Toast: without an action");
    await person.open("toast");
    await person.to("Archive message");
    await person.act({ quiet: 4000 });
    person.picture("toast");
    await person.listen(8);
    person.picture("toast-later");
    person.section("Toast: with an action");
    await person.open("toast");
    await person.to("Delete address");
    await person.act({ quiet: 4000 });
    person.picture("toast-action");
    await person.walk({ most: 10 });
    await person.to("Undo", { most: 12 });
    await person.act();
    person.section("Toast: two in a row");
    await person.open("toast");
    await person.to("Copy two links");
    await person.act({ quiet: 4000 });
    await person.listen(12);
    person.section("Toast: over an open dialog");
    await person.open("toast");
    await person.to("Edit address");
    await person.act({ quiet: 4000 });
    await person.to("Save draft", { most: 8 });
    await person.act({ quiet: 4000 });
    person.picture("toast-over-dialog");
    await person.walk({ most: 9 });
  },

  async typography(person) {
    await readAll(person, "Typography", "typography");
  },

  // The last, because the emulator is slow at first, and what is said on the first screen can get lost.
  async button(person) {
    await readAll(person, "Button", "button");
    person.section("Button: a loading button, a disabled one, and one that works");
    await person.open("button");
    await person.to("Save changes");
    await person.act();
    await person.to("Publish");
    await person.act();
    await person.next();
    await person.act();
  },
};
