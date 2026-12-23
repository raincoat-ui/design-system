---
"@raincoat-ui/tokens": minor
---

Tokens and component spec values can now be deprecated, and renamed tokens keep their old name.

- A token, or a group of tokens, takes `$deprecated` with a message that says what to use
  instead. Swift and Kotlin mark it as deprecated, so Xcode and Android Studio warn where it is
  used, and the theme stylesheet notes it in a comment. Token sources kept outside this
  repository can use it too: `raincoat-tokens lint` checks the message and refuses tokens that
  refer to a deprecated one.
- `tokens/renames.json` maps a renamed token's old id to its new one. The old name keeps working
  everywhere, as a deprecated alias of the new token, and Xcode and Android Studio offer to
  change it to the new name.
- A component spec can deprecate a property, or some of its values with `deprecated-values`.
  The generated Swift and Kotlin types mark those values as deprecated, and the TypeScript types
  note them and list them in a `<TYPE>_DEPRECATIONS` map.

Nothing is deprecated yet, so nothing changes in what apps see today.
