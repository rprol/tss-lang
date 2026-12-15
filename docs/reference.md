---
title: Reference
nav_order: 7
has_children: true
---

# Reference

## Syntax

| Construct | Syntax | Output |
|:--|:--|:--|
| Token group | `tokens Space { md: length = 8px; }` | nothing; `Space.md` is replaced by `8px` |
| Typed token group | `tokens Space: length { md = 8px; }` | the same; members may still write their own type |
| Token types | `color length number percentage time string any` | checked against each property |
| Interface | `interface Palette { bg: color; }` | nothing |
| Theme | <code>default theme Light implements Palette { bg = white; }</code> | `:root, [data-theme="light"] { --palette-bg: white; }` |
| Dark theme | `dark theme Dark implements Palette { … }` | also `@media (prefers-color-scheme: dark) { :root:not([data-theme]) { … } }` |
| Theme member | `Palette.bg` | `var(--palette-bg)` |
| Type alias | <code>type Size = "sm" &#124; "md";</code> | a type in the `.d.ts` |
| Class | `class DangerButton { … }` | `.danger-button { … }` |
| Inheritance | `class B extends A { … }` | A's declarations copied, then overridden |
| Contract | `class Card implements Surface { … }` | nothing; checks the class |
| Declaration | `padding: Space.md * 2;` | `padding: 16px;` |
| Nested rule | `&:hover, & > .icon { … }` | `.x:hover, .x > .icon { … }` |
| Media query | `@media (width >= Bp.md) { … }` | `@media (width >= 768px) { .x { … } }` |
| Container query | `@container card (width >= 400px) { … }` | `@container card (width >= 400px) { .x { … } }` |
| Feature query | `@supports (display: grid-lanes) { … }` | `@supports (display: grid-lanes) { .x { … } }` |
| Variants | <code>variants { size: Size = "md" { sm { … } md { } } }</code> | `.x[data-size="sm"]`, `.x:not([data-size]), .x[data-size="md"]` |
| Fields | `fields { value: percentage = 0%; }` | `var(--progress-value, 0%)` where `value` is used |
| let | `let scale: length[] = [4px, 8px];` | nothing; `scale[1]` is `8px` |
| Function | `function rem(px: number): length => (px / 16) * 1rem;` | nothing; `rem(24)` is `1.5rem` |
| Mixin | `mixin center(dir: "row" = "row") { … }` | nothing |
| use | `use center("column");` | the mixin's body, in place |
| Layout library | `use stack(1rem);`, `cluster`, `sidebar`, `autoGrid`, `masonry` | see [Layout library](layout-library.md) |
| Loop | ``for (name, size) in Space { class `p-${name}` { … } }`` | `.p-sm { … }`, `.p-md { … }` |
| Ranges | `1..=4` (inclusive), `0..3` (exclusive) | |
| Math in values | `(Space.md / 2)`, `(100% - 2rem)` | `4px`, `calc(100% - 2rem)` |
| Condition | `if n > 2 { 8px } else { 4px }` | |
| Comments | `// line`, `/* block */` | nothing |

## Keywords

`tokens`, `class`, `extends`, `implements`, `interface`, `theme`, `default`, `dark`, `type`, `variants`, `fields`, `let`, `function`, `mixin`, `use`, `for`, `in`, `if`, `else`, `@media`, `@container`, `@supports`. Most of them also work as names of properties, tokens and members (`color: Theme.color;`). Loop variables and parameters can't be type names like `color` or `length`.

## Design rules

These rules are checked by the compiler:

1. Every value is valid CSS for its property, and every token fits by its declared type.
2. Names resolve: properties, tokens, members, classes, interfaces, mixins, types, cases, pseudo-classes and media features. Close misses get a suggestion.
3. Tokens, classes, mixins and functions are not cyclic.
4. Themes implement every member of their interface, with the right types; one default per interface.
5. Classes keep their contracts: required properties, member types, tokens from the right group.
6. Variants are exhaustive, and their defaults are options.
7. Selectors, media queries and container queries are valid, and queried containers are declared; `::before` and `::after` have `content`.
8. Loops are bounded (1000 iterations), and generated classes have unique names.
9. Design values come from tokens: hard-coded colors, spacing, radii, typography, motion and depth are warnings.
10. Declarations have an effect: `gap` without a flex or grid `display`, a size on an inline box and similar are warnings.

## Output order

1. Themes: the default theme of each interface, then the others, then the dark theme's `prefers-color-scheme` block.
2. Classes in source order (loops generate theirs where the loop is). For each class: plain rules in order of first use, then variant rules, then one block per `@media`, `@container` or `@supports` query, in order of first use.
