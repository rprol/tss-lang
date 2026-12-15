---
title: FAQ
nav_order: 8
---

# Frequently asked questions
{: .no_toc }

1. TOC
{:toc}

## Why another style language?

Most style languages make CSS shorter to write. TSS makes it harder to get wrong. A design system has rules: spacing comes from the spacing scale, colors from the palette, a button has exactly these sizes, a card always has a background. In CSS and Sass those rules live in documentation and code review. In TSS they are types, and the compiler checks them on every build and as you type.

## How is it different from Sass?

Sass has variables, mixins, functions and loops, and so does TSS. The differences:

| | Sass | TSS |
|:--|:--|:--|
| Values | untyped: `$space: red` is fine until a browser ignores it | typed: every token, parameter and theme member has a type, checked against each CSS property it is used in |
| Property names | not checked | checked, with suggestions |
| Themes | build your own with maps and custom properties | built in: interfaces, themes, `data-theme` |
| Variants | by convention (`.button--sm`) | declared, exhaustive, with TypeScript types |
| Design rules | lint plugins | contracts and token recommendations in the compiler |
| CSS coverage | all of CSS | classes, states, `@media`, `@container`, `@supports` and themes; see [what's not supported yet](#what-isnt-supported-yet) |

## How is it different from CSS-in-JS?

TSS compiles ahead of time to a plain `.css` file. There is no runtime, nothing to install in the browser, and it works with any framework or none. It shares the good part of typed CSS-in-JS, checked names and values, without tying styles to a JavaScript framework.

## How is it different from utility classes, like Tailwind?

Utility frameworks put the design system in class names in markup. TSS keeps it in a stylesheet with named components (`Card`, `Button`), and the design system lives in typed tokens. Both use a fixed scale of values; TSS checks that you stay on it with [token recommendations](type-checking.md#token-recommendations). [Loops](programming.md#loops) can generate utility classes too, if you want some.

## Does it need a runtime?

No. The output is plain CSS. Tokens, interfaces, types, functions and mixins are compiled away; themes become custom properties.

## Which browsers does the output support?

The output uses custom properties (`var()`), `:not()`, attribute selectors and, if you write them, media range queries like `(width >= 720px)`. All current browsers support these. Media range syntax needs Chrome 104, Firefox 63 or Safari 16.4 and later; for older browsers, write `(min-width: 720px)` instead, which TSS accepts too.

## Can I use it with React, Vue, Svelte or plain HTML?

Yes: it's CSS with class names. With `--dts`, TypeScript knows the class names, theme names and variant attributes:

```tsx
import type { ButtonData } from './styles.tss';

function Button({ size, ...props }: { size?: ButtonData['data-size'] }) {
  return <button className="button" data-size={size} {...props} />;
}
```

## Can I use it with Vite, webpack or another bundler?

There is no bundler plugin yet. Run `tssc` before the bundler (`"build": "tssc src/styles.tss -o src/styles.css && vite build"`) and import the generated CSS, or use the [watch script](api.md#watch-and-rebuild) during development.

## What isn't supported yet?

TSS covers classes, states, nesting, `@media`, `@container`, `@supports` and themes. These parts of CSS are not supported yet:

- `@keyframes`, `@font-face`, `@layer` and `@import`
- `style()` container queries and `selector()` feature tests
- global selectors like `body` or `h1` at the top level (inside a class, `& h1 { … }` works)
- ids, and several files that share tokens (`import`)

Keep those in a small plain CSS file next to the TSS output, and refer to them by name: `animation: spin Motion.slow linear infinite;` uses a `@keyframes spin` from that file. Some of them are on the [roadmap](roadmap.md).

## Why data attributes for variants, and not class names?

`data-size="sm"` makes the variant a value with a name, which is what TypeScript can type: `"data-size"?: "sm" | "md" | "lg"`. A selector like `.button[data-size="sm"]` has the same specificity as two classes, so variants override the base class without `!important`.

## Why are classes kebab-cased?

TSS class names are type-like names (`DangerButton`), and CSS class names are conventionally kebab-case (`.danger-button`). Generated classes with a template name keep the name you give them: `` `swatch-${name}` ``.

## Why is my hard-coded value a warning?

[Token recommendations](type-checking.md#token-recommendations) flag colors, spacing, radii, type, motion and shadows that are written as literals, because those usually belong in a token. They are warnings, so they never stop the build. Values like `0`, `auto`, `100%` and keywords are never flagged.

## Is it ready for production?

TSS is at version 0.x: the language can still change between minor versions, and the [changelog](changelog.md) lists every change. The output is plain CSS, so whatever you ship keeps working even if you stop using TSS: keep the generated `.css` and carry on.

## How do I report a bug or ask for a feature?

Open an issue on [GitHub](https://github.com/YOUR-GITHUB-USER/tss-lang/issues), with the TSS source, what you expected and what happened. Contributions are welcome: see [CONTRIBUTING.md](https://github.com/YOUR-GITHUB-USER/tss-lang/blob/main/CONTRIBUTING.md).
