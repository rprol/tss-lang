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
- `dark theme`: applied automatically when the system prefers dark and the page chose no theme.
- Exhaustive variants selected with data attributes, inherited case by case; `type` aliases.
- Nested rules with `&`, flattened; `@media`, `@container` and `@supports` with nesting; bodies merge through inheritance.
- Global rules for elements (`global { body { … } }`), checked like classes and output before them.
- `@keyframes` and `@font-face` with typed values; warnings for animation names that no `@keyframes` declares.
- `@layer`: an order declared once (`@layer reset, components;`) and blocks of classes and global rules, checked against it.
- Fields: typed values passed from markup as custom properties (`fields { value: percentage = 0%; }`), typed in the `.d.ts` as `<Class>Style`.
- `let`, typed functions, mixins applied in source order, `for` loops over token groups, lists and ranges that generate classes.
- A built-in layout library: `stack`, `cluster`, `sidebar`, `autoGrid` and `masonry` mixins.
- `import "tokens.tss";` shares names between files; imported CSS is output once, before the importing file's.

### Checks

- Every declaration validated against the CSS grammar, first by declared token type, then by value.
- Theme, contract, variant, selector, media, container and feature-query checks; cycles, duplicates and unresolved names, all with "Did you mean" suggestions.
- Layout checks: warnings for declarations that can't have an effect with the class's `display` (`gap` on a block, `flex-wrap` on a grid).
- Import checks: missing files, cycles and names declared in two files.
- Token recommendations for hard-coded colors, spacing, radii, typography, motion and depth.
- Generated classes checked with their real values, once per source line.

### Tools

- `tssc` with `-o`, `--check` and `--dts` (class names, theme names and variant data attributes as TypeScript types).
- `compileString` and `formatDiagnostic` JavaScript API; imported files are read from disk or with `readFile`.
- `tss-language-server` (LSP over stdio): diagnostics, go-to-definition and hover across imported files, completion.
- VS Code extension with TextMate grammar and snippets.
