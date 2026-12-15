---
title: Changelog
parent: Reference
nav_order: 3
---

<!-- Generated from CHANGELOG.md by `npm run docs:update`. Edit that file instead. -->

# Changelog

## 0.4.0

The first public release.

### Language

- Typed tokens (`color`, `length`, `number`, `percentage`, `time`, `string`, `any`), typed one by one or once per group (`tokens Space: length { md = 8px; }`), with references between tokens and compile-time multiplication.
- Classes compiled to kebab-case selectors, with `extends`.
- Interfaces, themes as CSS custom properties switched with `data-theme`, and class contracts.
- Exhaustive variants selected with data attributes, inherited case by case; `type` aliases.
- Nested rules with `&`, flattened; `@media` with nesting; bodies merge through inheritance.
- `let`, typed functions, mixins applied in source order, `for` loops over token groups, lists and ranges that generate classes.

### Checks

- Every declaration validated against the CSS grammar, first by declared token type, then by value.
- Theme, contract, variant, selector and media-query checks; cycles, duplicates and unresolved names, all with "Did you mean" suggestions.
- Token recommendations for hard-coded colors, spacing, radii, typography, motion and depth.
- Generated classes checked with their real values, once per source line.

### Tools

- `tssc` with `-o`, `--check` and `--dts` (class names, theme names and variant data attributes as TypeScript types).
- `compileString` and `formatDiagnostic` JavaScript API.
- `tss-language-server` (LSP over stdio): diagnostics, go-to-definition, completion.
- VS Code extension with TextMate grammar and snippets.
