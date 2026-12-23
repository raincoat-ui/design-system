# 0022. Performance budgets are size budgets, for each component

- Status: accepted
- Date: 2026-12-22

## Context

The Definition of Done asks each component to hold a performance budget from milestone 4. A budget
is worth having only if CI can enforce it: it must give the same answer for the same code, and
someone must be able to act on it.

Two things about a component's performance could be measured: how much it adds to an app, and how
long it takes to draw. Size is exact: the same commit gives the same bytes. Times on hosted runners
are not. In up to 14 recent pull request runs, the slowest run of each platform's test step took 11
to 34% longer than the fastest. Part of that is the changes themselves, but a step is a minute or
more of work, which evens out most of the noise that the drawing of one component would show. No
timing of a single component has been tried here.

## Decision

- `specs/budgets.yaml` gives the most that each part may add to an app, in bytes. The release
  rehearsal checks the web and Android on every pull request, from the files a release would ship,
  and the macOS job checks iOS.
- **Web:** the JavaScript of each entry point on its own, with its dependencies and without React,
  minified and compressed with gzip; and each stylesheet, compressed. This is what a visitor
  downloads.
- **Android:** the archive of each module. **iOS:** the code and constants of each module, built
  for release and Apple silicon. Both are the most a module can add: R8 and the linker drop what an app does not
  use.
- A budget starts about a tenth above the size. A size without a budget fails, so a new component
  or theme gets one in its first pull request, and so does a budget for something that is gone.
- Raising a budget is an ordinary edit in the pull request that needs it, which says what the size
  buys. It is a decision that someone sees, not a rule against growth.

## Consequences

- A dependency that doubles the size of a component cannot arrive unnoticed.
- Slow drawing is not caught. The components do little work of their own, and the tests that drive
  them on every platform fail only if they become slow enough to time out. If a component comes
  that does real work while it is used, such as a table or a date picker, its RFC decides how to
  measure that.
- About 8.5 kB of every web component is `tailwind-merge`, which lets an app's own classes win over
  the component's. An app pays for it once: all the components together are 41.9 kB, against 169.8
  kB for the sum of each alone.

## Rejected

- **Timings with a limit** in CI. A limit above the noise lets a real slowdown of the same size
  through, and one below it fails changes that did nothing.
- **size-limit** (MIT) for the web. It does the same for one platform with a bundler of its own;
  the web package's tests already bring Vite, and the comparison is the same for all three.
- **One budget for each platform.** It is easier to keep, but a component could double in size
  within the room that the others leave.
