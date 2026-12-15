---
title: Animations and fonts
parent: Language
nav_order: 6.6
---

# Animations and fonts
{: .no_toc }

`@keyframes` and `@font-face` are written as in CSS, with typed values and tokens.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## Keyframes

Each keyframe starts with `from`, `to`, or percentages, separated by commas. Its declarations are checked like a class's, and can use tokens:

<!-- check -->
```scss
tokens Motion: time { fast = 150ms; slow = 600ms; }
tokens Lift: length { small = 4px; }

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(Lift.small); }
  to { opacity: 1; transform: none; }
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

class Toast {
  animation: fadeIn Motion.slow ease-out both;
}

class Dot {
  animation: pulse Motion.slow * 2 ease-in-out infinite;
}
```

```css
@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.6;
  }
}

.toast {
  animation: fadeIn 600ms ease-out both;
}

.dot {
  animation: pulse 1200ms ease-in-out infinite;
}
```

The keyframes name is output as written: `@keyframes fadeIn` is used as `animation: fadeIn …`. Keyframes come after the global rules and before the classes; with [imports](imports.md), a `motion.tss` file can hold the keyframes that several files use.

### Animation names

A name in `animation` or `animation-name` that no `@keyframes` declares gets a warning, with a suggestion when a name is close:

<!-- check -->
```scss
tokens Motion: time { slow = 600ms; }
@keyframes fadeIn { to { opacity: 1; } }

class Toast { animation: fadeIm Motion.slow ease-out; }
```

```text
4:26 warning Unknown animation "fadeIm". Did you mean "fadeIn"?
```

It is a warning, not an error, so keyframes kept in a plain CSS file still work.

### Keyframe checks

Stops must be `from`, `to` or percentages from 0% to 100%, and `!important` is not allowed, since browsers ignore it in keyframes.

## Font faces

`@font-face` takes the descriptors of CSS: `font-family` and `src` are required, and every value is checked against the descriptor's grammar.

<!-- check -->
```scss
@font-face {
  font-family: "Inter";
  src: url("/fonts/inter.woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131;
}

tokens Font { body: any = "Inter", system-ui, sans-serif; }

global {
  body { font-family: Font.body; }
}
```

```css
@font-face {
  font-family: "Inter";
  src: url("/fonts/inter.woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131;
}

body {
  font-family: "Inter", system-ui, sans-serif;
}
```

Font faces come first in the output, after the themes. Write `url()` with a quoted path, and `unicode-range` with ranges like `U+0400-04FF`; the wildcard form `U+4??` is not supported.

<!-- check -->
```scss
@font-face {
  font-family: "Inter";
  font-wieght: bold;
  font-display: fast;
}
```

```text
1:1 error @font-face needs a "src": where the font file is, like src: url("/fonts/inter.woff2") format("woff2");.
3:3 error Unknown @font-face descriptor "font-wieght". Did you mean "font-weight"?
4:17 error Invalid value "fast" for "font-display" in @font-face.
```
