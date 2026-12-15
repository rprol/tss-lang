---
title: Language
nav_order: 4
has_children: true
---

# The language

TSS is CSS with types and a few building blocks on top. Everything a TSS file declares is either compiled away (tokens, interfaces, types, functions, mixins) or becomes plain CSS (classes and themes).

| Page | What it covers |
|:--|:--|
| [Tokens and classes](tokens-and-classes.md) | typed design values, classes, inheritance, values and comments |
| [Type checking](type-checking.md) | how values, names and tokens are checked, and token recommendations |
| [Themes and contracts](themes-and-contracts.md) | interfaces, themes as custom properties, and classes that implement interfaces |
| [Variants](variants.md) | exhaustive, typed variants selected with data attributes |
| [Fields](fields.md) | typed values passed from markup as custom properties |
| [States and queries](states-and-media.md) | nested rules, pseudo-classes and pseudo-elements, `@media`, `@container` and `@supports` |
| [Global styles](global-styles.md) | base styles for elements in a `global` block |
| [Animations and fonts](animations-and-fonts.md) | `@keyframes` and `@font-face`, with typed values |
| [Programming](programming.md) | `let`, expressions, functions, mixins and loops |
| [Layout library](layout-library.md) | built-in `stack`, `cluster`, `sidebar`, `autoGrid` and `masonry` mixins |
| [Imports](imports.md) | sharing tokens, themes, mixins and classes between files |
| [Cascade layers](layers.md) | `@layer` with an order declared once and checked |
