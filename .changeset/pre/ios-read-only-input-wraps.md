---
"@raincoat-ui/swift": patch
---

On iOS, a read-only Input whose value wraps, as a long one does at the largest text sizes, keeps
its line height and the space above and below it. Before, its lines were drawn with no space
between them and almost none around them. A field whose value fits on one line looks as it did.
