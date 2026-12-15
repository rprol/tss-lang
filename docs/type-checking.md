---
title: Type checking
parent: Language
nav_order: 2
---

# Type checking

TSS checks every declaration against the CSS grammar of its property (from [css-tree](https://github.com/csstree/csstree)), and every token reference against its declared type. Errors stop the build; warnings don't.

## Properties

Unknown properties are errors, with a suggestion when a known property is close:

<!-- check -->
```scss
class A { backgrond-color: transparent; }
```

```text
1:11 error Unknown CSS property "backgrond-color". Did you mean "background-color"?
```

Custom properties (`--name`) and vendor-prefixed properties are accepted.

## Types before values

A declaration is checked in two steps.

1. **By declared type.** Each token is replaced by a sample of its type (a `color` becomes `red`, a `length` becomes `1px`, and so on). If that doesn't fit the property, the message names the token and its type. This catches a color used as a width even when the color's value happens to be valid somewhere else.
2. **By value.** Then the real value is checked.

<!-- check -->
```scss
tokens Theme { primary: color = #3b82f6; space: length = 8px; }

class A {
  width: Theme.primary;
  padding: 12pxx;
  margin: Theme.space * Theme.space;
}
```

```text
4:10 error Type mismatch in "width": Theme.primary is a color.
5:12 error Invalid value "12pxx" for "padding".
6:23 error Cannot multiply px by px: one side must be a plain number.
```

Values containing `var()` pass through unchecked, because their value is only known in the browser.

## Names

Every name gets a "Did you mean" suggestion when a close one exists: properties, tokens and their members, classes, interfaces, mixins, theme members, variant cases, pseudo-classes, media features and media keywords.

<!-- check -->
```scss
tokens Space { md: length = 8px; }
class Base { padding: Space.md; }

class A extends Bsae { margin: Spcae.md; padding: Space.mdd; }
```

```text
4:17 error Unknown class "Bsae". Did you mean "Base"?
4:32 error Unknown token "Spcae.md". Did you mean "Space.md"?
4:51 error "Space" has no member "mdd". Did you mean "Space.md"?
```

## Cycles and duplicates

Tokens that refer to themselves, classes that extend themselves, mixins that use themselves and functions that call themselves are errors, and so are two definitions with the same name.

<!-- check -->
```scss
class A extends B { cursor: pointer; }
class B extends A { cursor: default; }
class A { cursor: wait; }
```

```text
1:17 error Class "A" extends itself: A → B → A.
3:7 error Duplicate name "A": the class on line 1 already uses it.
```

## Syntax errors

Syntax errors are reported in plain words, at most one per line. Writing a token the other way around gets a hint:

<!-- check -->
```scss
tokens Theme {
  color primary = red;
}
```

```text
2:9 error The type goes after the name: write "primary: color = …;".
```

## Token recommendations

Hard-coded design values are warnings: the file still compiles, but the compiler suggests a token. When a token (or a value of the default theme) has exactly that value, it is named:

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }
interface Palette { text: color; }
default theme Light implements Palette { text = #111; }

class Card {
  padding: 4px 8px;
  color: #111;
  gap: 12px;
}
```

```text
6:12 warning Hard-coded spacing "4px 8px" in padding. Use a token: Space.sm is 4px, Space.md is 8px.
7:10 warning Hard-coded color "#111" in color. Use a token: Palette.text is #111.
8:8 warning Hard-coded spacing "12px" in gap. Consider a length token.
```

There are six categories:

| Category | Where | What counts |
|:--|:--|:--|
| color | any property | hex colors, named colors like `tomato`, color functions like `rgb()` |
| spacing | `padding`, `margin`, `gap`, `inset`, `top`, `right`, `bottom`, `left` (and their longhands) | lengths |
| radius | `border-radius` and its longhands | lengths |
| typography | `font-size`, `font-family`, `font-weight`, `line-height`, `font` | lengths, numbers, quoted family names |
| motion | `transition`, `animation` (and their longhands) | durations |
| depth | `z-index`, `box-shadow`, `text-shadow` | numbers and the whole shadow (one warning, no separate color warning) |

Neutral values never warn: `0`, `auto`, `none`, `normal`, `inherit`, percentages, `fr`, `transparent`, `currentColor`, generic font families like `sans-serif`, and plain keywords. Literals inside `tokens`, `theme` and `let` never warn, and neither do loop variables, parameters, `let` values and function calls.

<!-- check -->
```scss
class Quiet {
  margin: 0 auto;
  width: 50%;
  color: currentColor;
  font-family: system-ui, sans-serif;
  grid-template-columns: 1fr 2fr;
}
```

```css
.quiet {
  margin: 0 auto;
  width: 50%;
  color: currentColor;
  font-family: system-ui, sans-serif;
  grid-template-columns: 1fr 2fr;
}
```

## Layout checks

Some declarations only work for certain kinds of boxes: `gap` needs a flex or grid container, `grid-template-columns` a grid, `flex-wrap` a flex container, and `width` has no effect on an inline box. When a class declares `display` and none of its `display` values (in states, media queries and variants too) lets a declaration work, the declaration gets a warning:

<!-- check -->
```scss
tokens Space: length { md = 16px; }

class Panel {
  display: block;
  gap: Space.md;
  flex-wrap: wrap;
}

class Tag {
  display: inline;
  width: 8rem;
}
```

```text
5:3 warning gap has no effect: "Panel" is never a flex or grid container (it has display: block). Use display: flex or grid, or remove gap.
6:3 warning flex-wrap has no effect: "Panel" is never a flex container (it has display: block).
11:3 warning width has no effect: "Tag" has display: inline. Use inline-block to give it a size.
```

A class that doesn't declare `display` is never checked, because markup can combine it with a class that does: `<div class="panel stack">`. A `display` that changes in a media query counts, so this is fine:

<!-- check -->
```scss
tokens Space: length { md = 16px; }
tokens Bp: length { md = 720px; }

class Layout {
  display: block;
  gap: Space.md;
  @media (width >= Bp.md) { display: grid; }
}
```

```css
.layout {
  display: block;
  gap: 16px;
}

@media (width >= 720px) {
  .layout {
    display: grid;
  }
}
```

## Error message style

Messages are plain sentences. They name the thing, say what is wrong and suggest a fix; they never mention the compiler's internal names. Diagnostics are sorted by position.
