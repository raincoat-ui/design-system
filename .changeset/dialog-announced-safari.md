---
"@raincoat-ui/react": patch
---

VoiceOver in Safari says that a dialog, alert dialog, or sheet has opened. It mostly missed it, because focus moved in the same instant as the dialog appeared. In Safari, focus is now on the dialog itself for the first 0.3 seconds, and then moves to its title, Cancel, or the control you chose. In other browsers it moves there at once, as before, and so it does to a text field on a touch screen, for the on-screen keyboard to come up. A test that runs in Safari's engine, and looks at focus right after a dialog opens, has to wait for it.
