---
"@raincoat-ui/react": patch
---

VoiceOver in Safari no longer calls a required Input invalid before anyone has typed in it. The field now has `aria-invalid="false"` until it is invalid.
