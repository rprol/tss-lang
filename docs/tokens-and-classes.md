---
title: Tokens and classes
parent: Language
nav_order: 1
---

# Tokens and classes

## Tokens

Tokens are named, typed design values, grouped under a name. Each one is written `name: type = value;`, or `name = value;` when [the group has a type](#one-type-for-a-whole-group).

<!-- check -->
```scss
tokens Theme {
  primary: color = #3b82f6;
  space: length = 8px;
  gutter: length = Theme.space * 3;
  speed: time = 150ms;
  ratio: number = 1.5;
  wide: percentage = 80%;
  family: string = "Inter";
  shadow: any = 0 1px 2px rgba(0, 0, 0, 0.2);
}

class Box {
  padding: Theme.gutter;
  box-shadow: Theme.shadow;
}
```

```css
.box {
  padding: 24px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}
```

Tokens are compile-time constants: a reference like `Theme.space` is replaced by its value. The types are:

| Type | Accepts | Example |
|:--|:--|:--|
| `color` | any CSS color | `#3b82f6`, `red`, `oklch(70% 0.1 250)` |
| `length` | any CSS length | `8px`, `1.5rem`, `0` |
| `number` | a plain number | `1.5`, `600` |
| `percentage` | a percentage | `80%` |
| `time` | a duration | `150ms`, `0.2s` |
| `string` | a quoted string | `"Inter"` |
| `any` | anything (not checked) | `0 1px 2px black` |

### One type for a whole group

When every token in a group has the same type, write it once after the group name and leave it out of the members. A member can still give its own type, which overrides the group's:

<!-- check -->
```scss
tokens Space: length {
  sm = 4px;
  md = 8px;
  lg = Space.md * 2;
}

tokens Motion: time {
  fast = 120ms;
  slow = 300ms;
  ease: string = "ease-out";
}

class Panel {
  padding: Space.md Space.lg;
  transition: opacity Motion.slow;
}
```

```css
.panel {
  padding: 8px 16px;
  transition: opacity 300ms;
}
```

A token needs a type from one place or the other:

<!-- check -->
```scss
tokens Space {
  sm = 4px;
}
```

```text
2:3 error Token "Space.sm" needs a type: write "sm: length = …;", or give the whole group one: "tokens Space: length { … }".
```

### Checking

A token's value is checked against its type. Tokens can use other tokens, but not themselves:

<!-- check -->
```scss
tokens Theme {
  accent: color = 12px;
  a: length = Theme.b;
  b: length = Theme.a;
}
```

```text
2:19 error Token "Theme.accent" is a color, but "12px" is not a color.
3:15 error Token "Theme.a" refers to itself: Theme.a → Theme.b → Theme.a.
```

Names that are also keywords, like `color`, work as token names and property names.

## Classes

A class compiles to a CSS rule. Its name is kebab-cased: `DangerButton` becomes `.danger-button`.

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }

class IconButton {
  display: inline-flex;
  padding: Space.sm Space.md;
}
```

```css
.icon-button {
  display: inline-flex;
  padding: 4px 8px;
}
```

### Inheritance

`extends` copies the parent's declarations at compile time; the child overrides them. States, media queries and variants are inherited too (see [States and queries](states-and-media.md) and [Variants](variants.md)).

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }

class Button {
  padding: Space.sm;
  cursor: pointer;
}

class BigButton extends Button {
  padding: Space.md;
}
```

```css
.button {
  padding: 4px;
  cursor: pointer;
}

/* extends Button */
.big-button {
  padding: 8px;
  cursor: pointer;
}
```

A class can't extend itself, directly or through others.

## Values

A value is a sequence of parts: token references (`Group.member`), numbers with units, colors, strings, keywords, CSS functions, commas, `/`, and the operators `*`, `+` and `-`.

- `a * b` is computed when at most one side has a unit: `8px * 2` is `16px`. Two units, like `2px * 3px`, are an error.
- `+`, `-` and `/` outside parentheses are kept as written, so `calc(100% - 2rem)` and `font: 16px/1.5 serif` work. To compute with them, use parentheses: see [Programming](programming.md#math-in-values).
- CSS functions are kept, with tokens replaced inside them.
- `var()` values are not checked: their value is only known in the browser.
- `!important` is allowed at the end of a value.

<!-- check -->
```scss
tokens Theme { gutter: length = 24px; brand: color = #2563eb; }

class Layout {
  width: calc(100% - Theme.gutter * 2);
  font: 16px/1.5 system-ui;
  color: var(--override, Theme.brand) !important;
}
```

```text
5:9 warning Hard-coded typography "16px 1.5" in font. Consider a length token.
```

The warning is a [token recommendation](type-checking.md#token-recommendations): it doesn't stop the build.

## Comments

`// line comments` and `/* block comments */` are allowed everywhere. They don't appear in the output.
