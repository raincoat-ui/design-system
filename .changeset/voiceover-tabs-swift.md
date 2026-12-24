---
"@raincoat-ui/swift": patch
---

VoiceOver reads a tab as a tab, with its position in the row, such as "2 of 3". It used to read it as a button.

In a UI test, `app.buttons["Photos"]` now also finds the label inside a tab that has an icon, and fails because two elements match. Use `app.buttons["Photos"].firstMatch`.
