---
title: States and queries
parent: Language
nav_order: 5
---

# States, nesting and queries

## Nested rules

Inside a class, `&` stands for the enclosing selector. Nested rules are flattened into plain CSS.

<!-- check -->
```scss
interface Palette { fg: color; accent: color; }
theme Light implements Palette { fg = #111; accent = #2563eb; }
tokens Space { sm: length = 4px; }

class Link {
  color: Palette.fg;
  &:hover, &:focus-visible { color: Palette.accent; }
  &::after { content: "→"; margin-left: Space.sm; }
  & > .icon { margin-right: Space.sm; }
  & .label { text-decoration: underline; }
  &.active { font-weight: bold; }
}
```

```css
:root, [data-theme="light"] {
  --palette-fg: #111;
  --palette-accent: #2563eb;
}

.link {
  color: var(--palette-fg);
}

.link:hover, .link:focus-visible {
  color: var(--palette-accent);
}

.link::after {
  content: "→";
  margin-left: 4px;
}

.link > .icon {
  margin-right: 4px;
}

.link .label {
  text-decoration: underline;
}

.link.active {
  font-weight: bold;
}
```

Whitespace matters, as in CSS: `& .label` is a descendant, `&.active` is the same element with another class. Comma lists combine as a cross product:

<!-- check -->
```scss
class Menu {
  &:hover, &:focus-within {
    & .item, & .icon { opacity: 1; }
  }
}
```

```css
.menu:hover .item, .menu:hover .icon, .menu:focus-within .item, .menu:focus-within .icon {
  opacity: 1;
}
```

## Inheritance

Bodies merge through inheritance by selector and media query: a subclass can override one state and inherit the others.

<!-- check -->
```scss
interface Palette { fg: color; accent: color; }
theme Light implements Palette { fg = #111; accent = #2563eb; }

class Link {
  &:hover { color: Palette.accent; text-decoration: underline; }
}

class NavLink extends Link {
  &:hover { color: Palette.fg; }
}
```

```css
:root, [data-theme="light"] {
  --palette-fg: #111;
  --palette-accent: #2563eb;
}

.link:hover {
  color: var(--palette-accent);
  text-decoration: underline;
}

/* extends Link */
.nav-link:hover {
  color: var(--palette-fg);
  text-decoration: underline;
}
```

## Selector checks

Pseudo-classes and pseudo-elements must exist, with the right number of colons (the old one-colon forms like `:before` are accepted). A `::before` or `::after` without `content` anywhere in the class chain is a warning, because it won't show.

<!-- check -->
```scss
class Bad {
  &::hover { cursor: pointer; }
  &:selection { cursor: pointer; }
  &:hovr { cursor: pointer; }
  &::after { cursor: pointer; }
  & > > .icon { cursor: pointer; }
}
```

```text
2:3 error "hover" is a pseudo-class: write ":hover" with one colon.
3:3 error "selection" is a pseudo-element: write "::selection" with two colons.
4:3 error Unknown pseudo-class ":hovr". Did you mean ":hover"?
5:3 warning "::after" has no "content" in "Bad", so it won't show. Add content: "";
6:3 error Invalid selector "& > > .icon": two combinators in a row.
```

## Media queries

`@media` works inside a class and inside nested rules, and can use tokens. Plain rules print first, then one `@media` block per query, in order of first use. Nested `@media` stays nested.

<!-- check -->
```scss
tokens Breakpoint { md: length = 768px; }
tokens Space { sm: length = 4px; md: length = 8px; }

class Panel {
  @media (width >= Breakpoint.md) {
    padding: Space.md;
    &:hover { opacity: 0.9; }
    @media (hover: hover) { cursor: pointer; }
  }
  padding: Space.sm;
}
```

```css
.panel {
  padding: 4px;
}

@media (width >= 768px) {
  .panel {
    padding: 8px;
  }

  .panel:hover {
    opacity: 0.9;
  }

  @media (hover: hover) {
    .panel {
      cursor: pointer;
    }
  }
}
```

Queries are made of features in parentheses, `(name: value)` or `(name >= value)` (also `<=`, `>`, `<` and `=`), the words `and`, `not`, `only`, `or`, the media types `all`, `screen` and `print`, and commas.

### Media query checks

- Features must exist: range features (`width`, `height`, `aspect-ratio`, `resolution`, `color`… and their `min-`/`max-` forms) and discrete features (`orientation`, `prefers-color-scheme`, `prefers-reduced-motion`, `hover`, `pointer`…) with their allowed keywords.
- Values are typed: a width needs a length.
- Theme members can't be used: media queries don't support CSS variables.
- `min-` and `max-` only work with range features, and need a value; range operators only work with range features.

<!-- check -->
```scss
tokens Motion { fast: time = 150ms; }
interface Palette { bg: color; }
theme Light implements Palette { bg = white; }

class Bad {
  @media (widht >= 1px) { cursor: pointer; }
  @media (min-width: Motion.fast) { cursor: pointer; }
  @media (hover >= hover) { cursor: pointer; }
  @media (min-hover: hover) { cursor: pointer; }
  @media (prefers-color-scheme: darkk) { cursor: pointer; }
  @media (min-width) { cursor: pointer; }
  @media (width >= Palette.bg) { cursor: pointer; }
  @media scren { cursor: pointer; }
}
```

```text
6:10 error Unknown media feature "widht". Did you mean "width"?
7:10 error min-width needs a length, but Motion.fast is a time.
8:10 error "hover" can't use ">=": it is not a range feature. Write "(hover: hover)".
9:10 error "min-hover" is not allowed: "hover" is not a range feature. Use "(hover: …)".
10:10 error Unknown value "darkk" for "prefers-color-scheme". Did you mean "dark"?
11:10 error "min-width" needs a value, like "(min-width: 600px)".
12:10 error Media queries can't use CSS variables, so "Palette.bg" won't work here. Use a token.
13:10 error Unknown media type "scren". Did you mean "screen"?
```

## Container queries

`@container` styles a class by the size of a containing element instead of the viewport. Give the container a name in the class that is the container, with `container` or `container-name`, then query it by name:

<!-- check -->
```scss
tokens Space: length { sm = 8px; md = 16px; }
tokens Width: length { card = 360px; }

class CardSlot {
  container: card / inline-size;
}

class Card {
  display: grid;
  gap: Space.sm;
  @container card (width >= Width.card) {
    grid-template-columns: 1fr 2fr;
    gap: Space.md;
  }
}
```

```css
.card-slot {
  container: card / inline-size;
}

.card {
  display: grid;
  gap: 8px;
}

@container card (width >= 360px) {
  .card {
    grid-template-columns: 1fr 2fr;
    gap: 16px;
  }
}
```

The name is optional: without it, the query applies to the nearest container. Container queries can be nested in `@media`, and the other way around.

### Container query checks

- The container name must be declared by some class in the file, with `container: name / …` or `container-name: name`.
- Features are the size features `width`, `height`, `inline-size`, `block-size` and `aspect-ratio` (also with `min-` and `max-`), and `orientation`. `style()` queries are not supported yet.
- As in media queries, values must have the right type, and can't use theme members, which are CSS variables.
- One condition per query: join features with `and` or `or`, not with commas.

<!-- check -->
```scss
class Slot { container: card / inline-size; }

class Card {
  @container crad (width >= 400px) { display: flex; }
  @container card (widht >= 400px) { display: flex; }
  @container card (hover: hover) { display: flex; }
}
```

```text
4:14 error No class declares the container "crad". Did you mean "card"?
5:19 error Unknown container feature "widht". Did you mean "width"?
6:19 error Unknown container feature "hover".
```

## Feature queries

`@supports` applies declarations only in browsers that support a feature. A declaration inside `@supports` that tests its own property is not checked, because detecting features the compiler may not know yet is the point:

<!-- check -->
```scss
tokens Space: length { md = 16px; }

class Gallery {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: Space.md;
  @supports (display: grid-lanes) {
    display: grid-lanes;
  }
}
```

```css
.gallery {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

@supports (display: grid-lanes) {
  .gallery {
    display: grid-lanes;
  }
}
```

The condition is checked for its shape: tests in parentheses with a value, `(display: grid)`, optionally joined with `and` or `or` and negated with `not`. `selector()` tests are not supported yet.

