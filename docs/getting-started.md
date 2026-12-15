---
title: Getting started
nav_order: 2
---

# Getting started

## Install

TSS needs Node.js 22 (22.22.2 or later), 24 (24.15.0 or later) or 26 and newer, the same versions as Langium, which it is built on. Install the compiler in your project:

```sh
npm install --save-dev tss-lang
```

## A first file

Create `styles.tss`, then compile it with `npx tssc styles.tss`. This writes `styles.css` next to it (the source is on top, the output below):

<!-- check -->
```scss
tokens Space: length { sm = 8px; }

interface Palette { bg: color; text: color; }
default theme Light implements Palette { bg = white; text = #111; }
theme Dark implements Palette { bg = #111; text = white; }

class Card {
  padding: Space.sm * 2;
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
  --palette-text: white;
}

.card {
  padding: 16px;
  background: var(--palette-bg);
  color: var(--palette-text);
}
```

Use the classes in HTML as usual. Class names are kebab-cased: `Card` becomes `.card`, `DangerButton` becomes `.danger-button`.

```html
<html data-theme="dark">
  <div class="card">…</div>
</html>
```

## The command line

`tssc` prints every error and warning with its position and the source line, and exits with code 1 when there are errors. Warnings, like [token recommendations](type-checking.md#token-recommendations), never stop the build.

```text
styles.tss:8:3 - error: Unknown CSS property "colour". Did you mean "color"?
8 |   colour: Palette.text;
  |   ~~~~~~
```

Add it to your `package.json` scripts:

```json
{
  "scripts": {
    "css": "tssc src/styles.tss -o dist/styles.css --dts"
  }
}
```

Every option, exit codes and CI use are on the [Command line](command-line.md) page.

## Types for your markup

With `--dts`, `tssc` also writes `styles.tss.d.ts`: the class names, the theme names and the data attributes of [variants](variants.md), so TypeScript can check your components.

## Editor

Install the VS Code extension for highlighting, diagnostics as you type, go-to-definition and completion. Other editors can use the language server. See [Editor support](editor.md).

## Next

- [Tutorial](tutorial.md): build a small design system step by step.
- [Tokens and classes](tokens-and-classes.md): the core of the language.
- [Type checking](type-checking.md): what the compiler checks.
