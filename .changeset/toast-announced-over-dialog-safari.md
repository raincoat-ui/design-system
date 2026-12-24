---
"@raincoat-ui/react": patch
---

VoiceOver in Safari announces a toast that is shown over an open dialog, alert dialog, or sheet. These no longer have `aria-modal`, which kept it silent about everything outside them. The page behind is hidden from assistive technology as before.
