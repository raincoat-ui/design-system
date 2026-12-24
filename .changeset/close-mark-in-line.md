---
"@raincoat-ui/react": patch
"@raincoat-ui/swift": patch
"@raincoat-ui/android": patch
---

The close button of a Dialog and a Sheet is in line with the rest: its cross is centered on the title's first line and ends where the content below ends. Before, it sat a little low and short of the edge, and made the header taller than its title. Its cross is now the one a Toast has, with the same stroke, on the web, iOS, and Android.
