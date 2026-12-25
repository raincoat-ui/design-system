---
"@raincoat-ui/theme-base": patch
"@raincoat-ui/theme-ink": patch
"@raincoat-ui/tokens": patch
---

Theme stylesheets set `color-scheme` with each color mode, so what the browser draws itself, such as scroll bars, the parts of a date field, and the page behind an app that sets no background, is dark in the dark modes. Before, those stayed light. An app that sets `color-scheme` itself on the same element keeps its own value when its rule comes later.
