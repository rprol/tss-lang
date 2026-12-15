---
title: Roadmap
nav_order: 11
---

# Roadmap

Ideas for the next versions. Nothing here works yet.

## A layout mixin library

Ready-made, typed layout primitives:

- `stack(gap)`: vertical rhythm with `gap`.
- `cluster(gap, justify)`: wrapping rows of items.
- `sidebar(width, gap)`: a fixed-width side next to a flexible main area.
- `autoGrid(min)`: `repeat(auto-fill, minmax(min, 1fr))`.
- `masonry(columns)`: `display: grid-lanes`, with an `@supports` fallback to columns for browsers without it.

```scss
class Gallery { use masonry(3); }
```

## Imports

`import "tokens.tss";` to share tokens, themes and mixins between files, with checks across files in the editor.

## Data fields

Typed data passed from markup, for values that are not variants (`data-progress` as a percentage, for example), with types in the `.d.ts`.

## Container queries

`@container` with the same checks as `@media`, and typed container names.

## Hover information

Show a token's value and type, a theme member's values in each theme, and a class's merged declarations when hovering in the editor.

## Automatic dark mode

Generate a `prefers-color-scheme: dark` block from a theme marked as the dark default, alongside `data-theme`.

## Layout checks

Warnings for declarations that have no effect in context, like `gap` without `display: flex` or `grid`, or `width` on an inline element.
