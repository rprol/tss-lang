---
title: Home
layout: home
nav_order: 1
---

# TSS: Typed Style Sheets

TSS is a typed, object-oriented style language that compiles to plain CSS, the way TypeScript compiles to JavaScript. Design tokens, themes, classes and variants have types; the compiler checks them and they disappear from the output.

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }
tokens Palette { accent: color = #2563eb; }

class Button {
  padding: Space.sm Space.md * 2;
  color: Palette.accent;
  &:hover { color: Palette.accent; text-decoration: underline; }
}

class DangerButton extends Button {
  padding: Space.md;
}
```

```css
.button {
  padding: 4px 16px;
  color: #2563eb;
}

.button:hover {
  color: #2563eb;
  text-decoration: underline;
}

/* extends Button */
.danger-button {
  padding: 8px;
  color: #2563eb;
}

.danger-button:hover {
  color: #2563eb;
  text-decoration: underline;
}
```

Mistakes are caught before they reach a browser, with plain messages that name the problem and suggest a fix:

<!-- check -->
```scss
tokens Space { sm: length = 4px; }
tokens Palette { accent: color = #2563eb; }

class Button {
  colour: Palette.accent;
  width: Palette.accent;
  padding: Space.sml;
}
```

```text
5:3 error Unknown CSS property "colour". Did you mean "color"?
6:10 error Type mismatch in "width": Palette.accent is a color.
7:12 error "Space" has no member "sml". Did you mean "Space.sm"?
```

## What you get

- **Typed tokens**: `color`, `length`, `number`, `percentage`, `time`, `string`, checked against the CSS grammar of every property they are used in.
- **Classes with inheritance**: `extends` copies and overrides declarations, states and media queries at compile time.
- **Themes** compile to CSS custom properties, switched with `data-theme`.
- **Contracts**: interfaces that classes implement, so a card must have a background from the palette.
- **Exhaustive variants** selected with data attributes, with TypeScript types for them.
- **States, nesting and `@media`**, flattened to plain CSS, with checked selectors and media queries.
- **Token recommendations**: hard-coded colors, spacing, radii, type, motion and depth are flagged.
- **Programming**: `let`, functions, mixins and loops that generate classes.
- **Editor support**: a language server with diagnostics, go-to-definition and completion, and a VS Code extension.

## Next steps

- [Getting started](getting-started.md): install the compiler and compile a first file.
- [Tokens and classes](tokens-and-classes.md): the core of the language.
- [Reference](reference.md): every piece of syntax on one page.
