---
title: Tutorial
nav_order: 3
---

# Tutorial: a small design system
{: .no_toc }

This tutorial builds the core of the [live demo](demo/index.html) step by step: spacing and radius tokens, a light and a dark theme, a button with states and sizes, a card with a contract, a responsive grid and generated color swatches. Each step is a complete file you can paste into `styles.tss` and compile with `npx tssc styles.tss`.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## 1. Tokens

Start with the design values. A token group has a name and, when all its tokens share a type, one type for all of them. Classes use tokens by name:

<!-- check -->
```scss
tokens Space: length { xs = 4px; sm = 8px; md = 16px; lg = 24px; }
tokens Radius: length { sm = 6px; md = 12px; }

class Button {
  display: inline-flex;
  gap: Space.xs;
  padding: Space.sm Space.md;
  border-radius: Radius.sm;
}
```

```css
.button {
  display: inline-flex;
  gap: 4px;
  padding: 8px 16px;
  border-radius: 6px;
}
```

Tokens are compile-time constants: they are replaced by their values, and don't appear in the CSS.

The compiler knows what each token is. A typo in a name, or a length where a color belongs, is an error with a suggestion:

<!-- check -->
```scss
tokens Space: length { xs = 4px; sm = 8px; md = 16px; }

class Button {
  padding: Space.sm Space.mdd;
  color: Space.md;
}
```

```text
4:21 error "Space" has no member "mdd". Did you mean "Space.md"?
5:10 error Type mismatch in "color": Space.md is a length.
```

## 2. Themes

Colors change with the theme, so they are not tokens but members of an **interface**. Each **theme** implements the interface; the `default` theme applies when no theme is selected. Themes compile to CSS custom properties, and members to `var()`:

<!-- check -->
```scss
tokens Space: length { sm = 8px; md = 16px; }

interface Palette { accent: color; onAccent: color; }

default theme Light implements Palette { accent = #2563eb; onAccent = white; }
theme Dark implements Palette { accent = #60a5fa; onAccent = #0b1120; }

class Button {
  padding: Space.sm Space.md;
  background: Palette.accent;
  color: Palette.onAccent;
}
```

```css
:root, [data-theme="light"] {
  --palette-accent: #2563eb;
  --palette-on-accent: white;
}

[data-theme="dark"] {
  --palette-accent: #60a5fa;
  --palette-on-accent: #0b1120;
}

.button {
  padding: 8px 16px;
  background: var(--palette-accent);
  color: var(--palette-on-accent);
}
```

Switch themes with a `data-theme` attribute on any element, usually `<html>`: `<html data-theme="dark">`. A theme that forgets a member, or sets one to the wrong type, is an error. See [Themes and contracts](themes-and-contracts.md).

## 3. States and a mixin

Nested rules start with `&`, which stands for the class. A **mixin** is a reusable block, applied with `use`; here, a focus ring that every interactive element shares:

<!-- check -->
```scss
interface Palette { accent: color; focus: color; }
default theme Light implements Palette { accent = #2563eb; focus = #93c5fd; }

mixin focusRing {
  &:focus-visible {
    outline: 2px solid Palette.focus;
    outline-offset: 2px;
  }
}

class Button {
  background: Palette.accent;
  cursor: pointer;
  use focusRing;
  &:hover { filter: brightness(1.1); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
}
```

```css
:root, [data-theme="light"] {
  --palette-accent: #2563eb;
  --palette-focus: #93c5fd;
}

.button {
  background: var(--palette-accent);
  cursor: pointer;
}

.button:focus-visible {
  outline: 2px solid var(--palette-focus);
  outline-offset: 2px;
}

.button:hover {
  filter: brightness(1.1);
}

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

Pseudo-classes and pseudo-elements are checked: `&:hovr` gets "Did you mean ":hover"?". See [States and queries](states-and-media.md).

## 4. Variants and inheritance

A button comes in sizes. **Variants** declare the options as a type, and a case for each option; the compiler makes sure no option is forgotten. In HTML, a variant is a data attribute: `<button class="button" data-size="lg">`.

`extends` makes a new class from an existing one, copying its declarations, states and variants:

<!-- check -->
```scss
tokens Space: length { xs = 4px; sm = 8px; md = 16px; lg = 24px; }
interface Palette { accent: color; danger: color; }
default theme Light implements Palette { accent = #2563eb; danger = #dc2626; }

type Size = "sm" | "md" | "lg";

class Button {
  padding: Space.sm Space.md;
  background: Palette.accent;
  variants {
    size: Size = "md" {
      sm { padding: Space.xs Space.sm; }
      md { }
      lg { padding: Space.md Space.lg; }
    }
  }
}

class DangerButton extends Button {
  background: Palette.danger;
}
```

```css
:root, [data-theme="light"] {
  --palette-accent: #2563eb;
  --palette-danger: #dc2626;
}

.button {
  padding: 8px 16px;
  background: var(--palette-accent);
}

.button[data-size="sm"] {
  padding: 4px 8px;
}

.button[data-size="lg"] {
  padding: 16px 24px;
}

/* extends Button */
.danger-button {
  padding: 8px 16px;
  background: var(--palette-danger);
}

.danger-button[data-size="sm"] {
  padding: 4px 8px;
}

.danger-button[data-size="lg"] {
  padding: 16px 24px;
}
```

Forget a case and the compiler says which one to add:

<!-- check -->
```scss
tokens Space: length { xs = 4px; }
type Size = "sm" | "md" | "lg";

class Button {
  variants {
    size: Size = "md" {
      sm { padding: Space.xs; }
      md { }
    }
  }
}
```

```text
6:5 error Variant "size" needs a case for every option: missing "lg". Add "lg { }".
```

## 5. A card with a contract

An interface can also be a **contract** for classes: its members name CSS properties and what they must use. A class that `implements` it must set them all, from the right place. Here, every surface must take its background and text color from the palette, and its padding from `Space`:

<!-- check -->
```scss
tokens Space: length { md = 16px; lg = 24px; }
tokens Radius: length { md = 12px; }
interface Palette { surface: color; text: color; }
default theme Light implements Palette { surface = white; text = #0f172a; }

interface Surface {
  background: Palette;
  color: Palette;
  padding: Space;
}

class Card implements Surface {
  background: Palette.surface;
  color: Palette.text;
  padding: Space.lg;
  border-radius: Radius.md;
}
```

```css
:root, [data-theme="light"] {
  --palette-surface: white;
  --palette-text: #0f172a;
}

.card {
  background: var(--palette-surface);
  color: var(--palette-text);
  padding: 24px;
  border-radius: 12px;
}
```

Break the contract and the compiler says how:

<!-- check -->
```scss
tokens Space: length { md = 16px; }
interface Palette { surface: color; }
default theme Light implements Palette { surface = white; }
interface Surface { background: Palette; padding: Space; }

class Card implements Surface {
  background: #fff;
}
```

```text
6:7 error Class "Card" does not implement "Surface": missing padding.
7:15 error background must use tokens from "Palette", not "#fff".
```

## 6. A responsive grid

`@media` goes inside the class it changes. Media queries can use tokens, so breakpoints have names too:

<!-- check -->
```scss
tokens Space: length { md = 16px; }
tokens Breakpoint: length { md = 720px; }

class Grid {
  display: grid;
  gap: Space.md;
  @media (width >= Breakpoint.md) {
    grid-template-columns: repeat(3, 1fr);
  }
}
```

```css
.grid {
  display: grid;
  gap: 16px;
}

@media (width >= 720px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
```

## 7. Generated classes

A `for` loop over a theme interface visits each member. With a **template name** in backticks, each pass makes a class; here, one color swatch per palette color:

<!-- check -->
```scss
tokens Size: length { swatch = 48px; }
interface Palette { bg: color; accent: color; onAccent: color; }
default theme Light implements Palette { bg = white; accent = #2563eb; onAccent = white; }

class Swatch {
  width: Size.swatch;
  height: Size.swatch;
}

for (name, shade) in Palette {
  class `swatch-${name}` extends Swatch {
    background: shade;
  }
}
```

```css
:root, [data-theme="light"] {
  --palette-bg: white;
  --palette-accent: #2563eb;
  --palette-on-accent: white;
}

.swatch {
  width: 48px;
  height: 48px;
}

/* extends Swatch */
.swatch-bg {
  width: 48px;
  height: 48px;
  background: var(--palette-bg);
}

/* extends Swatch */
.swatch-accent {
  width: 48px;
  height: 48px;
  background: var(--palette-accent);
}

/* extends Swatch */
.swatch-on-accent {
  width: 48px;
  height: 48px;
  background: var(--palette-on-accent);
}
```

Loops also run over token groups, lists and ranges, and functions compute values. See [Programming](programming.md).

## 8. Use it in a page

Compile with types for your components:

```sh
npx tssc styles.tss --dts
```

This writes `styles.css`, and `styles.tss.d.ts` with the class names, theme names and variant attributes:

<!-- check dts -->
```scss
interface Palette { accent: color; }
default theme Light implements Palette { accent = #2563eb; }
theme Dark implements Palette { accent = #60a5fa; }

type Size = "sm" | "md" | "lg";

class Button {
  background: Palette.accent;
  variants {
    size: Size = "md" {
      sm { padding: 4px; }
      md { }
      lg { padding: 16px; }
    }
  }
}
```

```ts
// Generated by tssc from example.tss. Do not edit.

export type Size = "sm" | "md" | "lg";

export type ClassName = "button";

export type PaletteTheme = "light" | "dark";

export interface ButtonData {
  "data-size"?: Size;
}
```

Then use the classes and attributes in HTML:

```html
<html data-theme="light">
  <link rel="stylesheet" href="styles.css">
  <button class="button" data-size="lg">Save</button>
  <button class="danger-button" data-size="sm">Delete</button>
</html>
```

Switching to the dark theme is one attribute, which a script can toggle:

```js
document.documentElement.dataset.theme = 'dark';
```

## Where next

- The full [demo source](https://github.com/YOUR-GITHUB-USER/tss-lang/blob/main/examples/demo.tss) adds a type scale with a `rem()` function, badges with tone variants, and links with an animated arrow.
- The [Language](language.md) pages cover every feature in depth.
- [Diagnostics](diagnostics.md) lists every error and warning, and how to fix each one.
