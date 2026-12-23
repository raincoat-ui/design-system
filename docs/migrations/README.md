# Migration notes

When a release removes or changes something that apps use, a note here says what to do instead.
Name each note after the release it is for, such as `1.0.0.md`, and write it for the people who
upgrade: what changed, and what to write now, on each platform.

`pnpm deprecations:check` looks for a note that mentions each removed token, component, property,
or value by its id in backticks, as the check prints it, for example:

```md
- `radius.none` is removed. Use `radius.sm`.
- `dialog/dialog.size=lg` is removed. Use `md`, and let wide content scroll.
```

Before 1.0 a release may remove anything that has such a note. From 1.0 the deprecation policy
also applies: see [ADR 0008](../adr/0008-lockstep-versioning.md) and
[ADR 0020](../adr/0020-deprecation-tooling.md).
