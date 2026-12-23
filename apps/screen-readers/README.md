# Screen readers

Goes through the [reference apps](../../docs/roadmap.md) with real screen readers, as a person would
who cannot see the screen, and writes down every word that is heard. It is the instrument of the
[accessibility audit](../../docs/maintaining/accessibility-audit.md).

| Screen reader | Where it runs                                     | What moves it                                                                  |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| NVDA          | Chrome and Firefox on Windows                     | [Guidepup](https://www.guidepup.dev/), which presses the keys a person presses |
| VoiceOver     | Safari on a Mac                                   | Guidepup                                                                       |
| VoiceOver     | The iOS 27.2 simulator (the first one that works) | `XCUIVoiceOverService`, from Xcode 27.2                                        |
| TalkBack      | An Android 16 emulator with Google Play           | Swipes and double taps on a touchscreen made with `uinput`                     |

Run it with the workflow [screen readers](../../.github/workflows/screen-readers.yml): under Actions,
choose it, then **Run workflow**. Each job keeps a transcript, `heard-…`, with one line for each
thing that was done and what was heard after it. On a pull request it runs only when the walk itself
changes, and nothing waits for it.

It judges little. A job fails when a walk breaks off, or when a fault that an audit found is back.
Whether everything else that was said is right is read from the transcript, next to the component's
spec.

What it cannot tell:

- **How it sounds.** It has the words, not the voice: not how a name is pronounced, or how long
  something takes to listen to.
- **What a real device does.** The simulator and the emulator run the real screen readers, but on no
  phone, and with no other maker's changes to Android.
- **What it is like for a person.** It does what the protocol says, in the order it says it. A person
  who uses a screen reader every day does other things.

`web/screens.mjs`, `android/screens.mjs`, and `ios/VoiceOverAudit/Audit.swift` say what is done on
each screen. It takes over the keyboard and the screen reader's settings, so the web part refuses to
run outside CI.
