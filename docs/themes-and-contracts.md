---
title: Themes and contracts
parent: Language
nav_order: 3
---

# Themes and contracts

## Interfaces

An interface lists typed members. A **theme** gives them values; a **class** can promise to declare them (a contract).

## Themes

A theme implements an interface. Its members become CSS custom properties, named after the interface and the member: `Palette.bg` is `--palette-bg`, and using it in a value gives `var(--palette-bg)`.

The default theme (marked `default`, otherwise the first one) is set on `:root` and on `[data-theme="<name>"]`; the others only on their `data-theme` attribute. Switch themes by setting `data-theme` on any element, usually `<html>`.

<!-- check -->
```scss
interface Palette { bg: color; text: color; }

default theme Light implements Palette { bg = white; text = #111; }
theme Dark implements Palette { bg: color = #000; text = #eee; }

class Page {
  background: Palette.bg;
  color: Palette.text;
}
```

```css
:root, [data-theme="light"] {
  --palette-bg: white;
  --palette-text: #111;
}

[data-theme="dark"] {
  --palette-bg: #000;
  --palette-text: #eee;
}

.page {
  background: var(--palette-bg);
  color: var(--palette-text);
}
```

A member may repeat its type (`bg: color = #000;`); it must match the interface.

### Automatic dark mode

Mark one theme `dark` to also apply it when the visitor's system prefers a dark color scheme and the page hasn't chosen a theme with `data-theme`:

<!-- check -->
```scss
interface Palette { bg: color; text: color; }

default theme Light implements Palette { bg = white; text = #111; }
dark theme Dark implements Palette { bg = #111; text = #eee; }

class Page {
  background: Palette.bg;
  color: Palette.text;
}
```

```css
:root, [data-theme="light"] {
  --palette-bg: white;
  --palette-text: #111;
}

[data-theme="dark"] {
  --palette-bg: #111;
  --palette-text: #eee;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    --palette-bg: #111;
    --palette-text: #eee;
  }
}

.page {
  background: var(--palette-bg);
  color: var(--palette-text);
}
```

An explicit `data-theme` always wins, so a theme switch keeps working: `data-theme="light"` shows the light theme even on a dark system. Leave `data-theme` off the page to follow the system. The [live demo](demo/index.html) works this way.

The dark theme can't also be the default, and an interface has at most one dark theme.

### Theme checks

<!-- check -->
```scss
interface Palette { bg: color; text: color; }

theme Light implements Palette { bg = white; text = #111; }
theme Dark implements Palette { bg: length = #000; bgg = red; }
default theme Sepia implements Palette { bg = beige; text = 12px; }
default theme Night implements Palette { bg = black; text = white; }
```

```text
4:7 error Theme "Dark" does not implement "Palette": missing text (color).
4:37 error bg is declared as length here, but Palette.bg is a color.
4:52 error "Palette" has no member "bgg", so theme "Dark" can't set it. Did you mean "bg"?
5:61 error Theme "Sepia" sets text to "12px", but Palette.text is a color.
6:1 error Only one theme can be the default for "Palette", but "Sepia" is already the default.
```

Using a member of an interface that no theme implements is a warning, because the custom property would have no value:

<!-- check -->
```scss
interface Brand { logo: color; }
class Logo { color: Brand.logo; }
```

```text
2:21 warning Brand.logo is used, but no theme implements "Brand", so it has no value.
```

## Contracts

A class can implement interfaces. Each member names a CSS property the class must declare, itself or through a parent:

- A member with a primitive type (`border-radius: length`) requires every part of the value to have that type.
- A member typed with a token group or a themed interface (`background: Palette`) requires every part of the value to be a token from that group. Keywords like `solid` are allowed next to them.

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }
interface Palette { bg: color; }
theme Light implements Palette { bg = white; }

interface Surface { background: Palette; padding: Space; border-radius: length; }

class Card implements Surface {
  background: Palette.bg;
  padding: Space.md Space.sm;
  border-radius: 0;
}
```

```css
:root, [data-theme="light"] {
  --palette-bg: white;
}

.card {
  background: var(--palette-bg);
  padding: 8px 4px;
  border-radius: 0;
}
```

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }
interface Palette { bg: color; }
theme Light implements Palette { bg = white; }

interface Surface { background: Palette; padding: Space; border-radius: length; }

class Card implements Surface {
  background: #fff;
  padding: Space.md 3px;
}

class Panel implements Surface {
  background: Palette.bg;
  padding: Space.sm;
  border-radius: 50%;
}
```

```text
7:7 error Class "Card" does not implement "Surface": missing border-radius.
8:15 error background must use tokens from "Palette", not "#fff".
9:12 error padding must use tokens from "Space", not "3px".
15:18 error border-radius in "Panel" must be a length (contract "Surface"), but "50%" is not.
```

A contract member is a rule for classes, not a value, so `Surface.padding` can't be used in a declaration.
