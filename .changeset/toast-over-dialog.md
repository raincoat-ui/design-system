---
"@raincoat-ui/swift": patch
"@raincoat-ui/android": patch
---

On iOS and Android, a toast shown while a dialog or a sheet is open is drawn above it, where it can
be read and used, as on the web. Before, it was drawn on the screen behind, and could close unseen.
A toast already on the screen moves above a dialog that opens, and back when the dialog closes,
with the time it has left.

- On Android, the toast host and the dialog find each other through the `RaincoatTheme` around
  them.
- On iOS, present the dialog from inside the view that has `raincoatToastHost()`. A swipe on the
  toast closes the toast, not the sheet. Nothing can be drawn over the system alert that
  `raincoatAlertDialog` shows, so a toast's time stops while one is open.
