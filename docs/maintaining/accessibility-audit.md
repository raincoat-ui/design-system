# The manual accessibility audit

The tests check what assistive technology is told: names, roles, states, focus, touch targets, and
contrast, on every platform, on every pull request. They cannot check what a person hears and
whether it makes sense. This audit does, and only a person can do it, with the assistive technology
itself, on real devices.

Do it before a stable release, and again for each component whose behavior changed since.

**Status: not done yet.** Nobody has gone through it. Milestone 4 needs it
([roadmap](../roadmap.md)).

## What to use

| Platform | Assistive technology                            | Where                                     |
| -------- | ----------------------------------------------- | ----------------------------------------- |
| iOS      | VoiceOver; Full Keyboard Access with a keyboard | An iPhone: the simulator has no VoiceOver |
| Android  | TalkBack; Switch Access or a keyboard           | A phone with Android 13 or later          |
| Web      | VoiceOver with Safari on a Mac                  | The Vite reference app                    |
| Web      | NVDA with Firefox or Chrome on Windows          | The Vite reference app                    |

Use the reference apps, which show every state of every component. `<screen>` is `button`, `input`,
`card`, `dialog`, `tabs`, `toast`, or `typography`.

- **iOS:** run `apps/reference-ios` from Xcode, with the launch argument `-screen <screen>` in the
  scheme.
- **Android:** `./gradlew publishAllPublicationsToStagingRepository`, then
  `./gradlew -p apps/reference-android installDebug`, then
  `adb shell am start -S -n io.github.raincoatui.reference/.MainActivity -e screen <screen>`.
- **Web:** `pnpm web:build`, then `pnpm --filter @raincoat-ui/reference-web-vite build` and
  `preview`. The screen is the path: `/dialog`. The Button's is `/`.

## On every screen

1. With the screen reader on and the display covered or off, move through the whole screen, forward
   and back. Everything is reached once, in the order it is read, and what is heard is enough to
   use it.
2. Move by heading. Every title is there.
3. With a keyboard alone, reach and use every control. It is always visible where focus is.
4. At the largest text size (on the web, 400% zoom), read and use everything. Nothing is cut off,
   covered, or out of reach.
5. Turn on, one after another, increased contrast, dark mode, and reduced motion. Everything is
   still legible, and nothing slides or scales with reduced motion.
6. Change the device's language to Arabic. The order is mirrored, and swiping forward follows it.

## For each component

What should be heard or happen comes from the component's spec (`specs/components/<id>/spec.yaml`,
under `accessibility`).

**Button**

- The label and "button". An icon alone has a name that says what it does.
- A loading button says it is in progress, keeps focus, and does nothing when activated.
- A disabled button says it is dimmed or disabled.

**Input**

- The label, the value, and then the description.
- A field in error says so, with its message. After a failed submit, focus is in the first field in
  error, and it is clear what to correct.
- A read-only field can be read and its text selected, and it is clear that it cannot be edited.
- Type with an input method: Vietnamese Telex, and Japanese or Chinese. The Enter that ends a
  composition does not submit.

**Card**

- A card that opens something is one stop, named by its title, a link on the web and iOS and a
  button on Android. The rest of its text is read after it.
- The buttons in a static card are reached one by one. A list of cards says how many there are.

**Dialog, alert dialog, and sheet**

- On opening, the title is read. In an alert dialog, focus is on Cancel.
- Nothing behind can be reached, by swiping, by touch, or by keyboard.
- It closes by Escape, the scrub gesture (iOS), or back (Android), and focus returns to the button
  that opened it.
- Escape and back cancel an alert dialog, and a tap outside does nothing.
- With a form and the on-screen keyboard open, every field and button can still be reached.

**Tabs**

- Each tab says that it is a tab, whether it is selected, and its position, such as "2 of 4".
- After selecting a tab, the next element is its panel's content.
- A tab that is off the edge comes into view when it is reached.

**Toast**

- The message is announced once, without cutting off what is being read, and focus does not move.
- A toast with an action stays until it is answered, and its action can be reached: on the web with
  F8.
- A toast without an action does not close while it is being read.
- Shown over an open dialog, it is announced, and it and the dialog can both be used.

**Typography**

- Each heading says that it is one, with its level on the web and iOS.
- Text that is cut short on screen is read in full.

## Recording it

Open an issue titled `Accessibility audit of <version>`. For each platform and assistive
technology, note the device, its system version, and who did it, and list each component as passed
or with what was wrong. File every fault as an issue of its own, labelled `accessibility`, with what
was heard and what should have been. A fault that stops someone from finishing a task counts as
high severity, and holds the release.

Then replace the status above with the date, the version, and a link to the issue.
