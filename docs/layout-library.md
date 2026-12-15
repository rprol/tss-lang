---
title: Layout library
parent: Language
nav_order: 7
---

# Layout library

Five layout mixins are built in: every file can `use` them without declaring them. They are written in TSS, so their arguments are type-checked like your own mixins. A mixin of the same name in your file takes precedence.
{: .fs-5 .fw-300 }

| Mixin | Parameters | Lays out |
|:--|:--|:--|
| [`stack`](#stack) | `space: length = 1rem` | children in a column |
| [`cluster`](#cluster) | `space: length = 1rem`, <code>justify: "start" &#124; "center" &#124; "end" &#124; "space-between" = "start"</code> | children in a wrapping row |
| [`sidebar`](#sidebar) | `width: length = 16rem`, `space: length = 1rem`, `contentMin: percentage = 50%` | a fixed side next to a flexible main area |
| [`autoGrid`](#autogrid) | `size: length = 16rem`, `space: length = 1rem` | as many columns as fit |
| [`masonry`](#masonry) | `count: number = 3`, `space: length = 1rem` | items packed into columns by height |

## stack

Children in a column, with space between them.

<!-- check -->
```scss
tokens Space: length { md = 16px; }

class Form { use stack(Space.md); }
```

```css
.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
```

## cluster

Children in a row that wraps, centered on the cross axis: toolbars, tags, button groups.

<!-- check -->
```scss
tokens Space: length { sm = 8px; }

class Toolbar { use cluster(Space.sm, "space-between"); }
```

```css
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
```

## sidebar

A side of a fixed width next to a main area that takes the rest. When the main area would get narrower than `contentMin` of the container, the two stack, without a media query.

<!-- check -->
```scss
tokens Space: length { lg = 24px; }
tokens Width: length { nav = 240px; }

class Layout { use sidebar(Width.nav, Space.lg); }
```

```css
.layout {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}

.layout > :first-child {
  flex-basis: 240px;
  flex-grow: 1;
}

.layout > :last-child {
  flex-basis: 0;
  flex-grow: 999;
  min-inline-size: 50%;
}
```

The first child is the side, the last child the main area: `<div class="layout"><nav>…</nav><main>…</main></div>`.

## autoGrid

As many columns of at least `size` as fit the container, and one column when it is narrower than `size`.

<!-- check -->
```scss
tokens Space: length { md = 16px; }
tokens Width: length { card = 240px; }

class Cards { use autoGrid(Width.card, Space.md); }
```

```css
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
  gap: 16px;
}
```

## masonry

Items of different heights packed into `count` columns. Browsers with CSS grid lanes (`display: grid-lanes`) place items in reading order across the columns; the others fall back to a multi-column layout, which fills one column after the other.

<!-- check -->
```scss
tokens Space: length { md = 16px; }

class Gallery { use masonry(3, Space.md); }
```

```css
.gallery {
  columns: 3;
  column-gap: 16px;
}

.gallery > * {
  break-inside: avoid;
  margin-block-end: 16px;
}

@supports (display: grid-lanes) {
  .gallery {
    display: grid-lanes;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
    columns: auto;
  }

  .gallery > * {
    margin-block-end: 0;
  }
}
```

## Arguments are checked

<!-- check -->
```scss
class Toolbar {
  use cluster(red);
  use cluster(1rem, "middle");
  use stak;
}
```

```text
2:15 error Argument "space" of cluster() must be a length, but got "red".
3:21 error Argument "justify" of cluster() must be "start" | "center" | "end" | "space-between", but got "middle".
4:7 error Unknown mixin "stak". Did you mean "stack"?
```

The library's source is in [`src/language/builtins.ts`](https://github.com/YOUR-GITHUB-USER/tss-lang/blob/main/src/language/builtins.ts).
