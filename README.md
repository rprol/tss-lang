# TSS: Typed Style Sheets

[![Tests](https://github.com/rprol/tss-lang/actions/workflows/test.yml/badge.svg)](https://github.com/rprol/tss-lang/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/tss-lang.svg)](https://www.npmjs.com/package/tss-lang)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Docs](https://img.shields.io/badge/docs-GitHub%20Pages-informational.svg)](https://rprol.github.io/tss-lang/)

TSS is a typed, object-oriented style language that compiles to plain CSS, the way TypeScript compiles to JavaScript. Tokens, themes, classes and variants have types; the compiler checks them, and they vanish from the output.

```scss
tokens Space: length { sm = 4px; md = 8px; }

interface Palette { bg: color; accent: color; }
default theme Light implements Palette { bg = white; accent = #2563eb; }
theme Dark implements Palette { bg = #0b1120; accent = #60a5fa; }

type Size = "sm" | "md";

class Button {
  padding: Space.sm Space.md * 2;
  background: Palette.accent;
  &:hover { opacity: 0.9; }
  variants {
    size: Size = "md" { sm { padding: Space.sm; } md { } }
  }
}

class DangerButton extends Button { border-color: Palette.accent; }
```

compiles to

```css
:root, [data-theme="light"] {
  --palette-bg: white;
  --palette-accent: #2563eb;
}

[data-theme="dark"] {
  --palette-bg: #0b1120;
  --palette-accent: #60a5fa;
}

.button {
  padding: 4px 16px;
  background: var(--palette-accent);
}

.button:hover {
  opacity: 0.9;
}

.button[data-size="sm"] {
  padding: 4px;
}

/* extends Button */
.danger-button {
  padding: 4px 16px;
  background: var(--palette-accent);
  border-color: var(--palette-accent);
}
…
```

and mistakes are caught with plain messages:

```text
styles.tss:12:3 - error: Unknown CSS property "colour". Did you mean "color"?
styles.tss:13:10 - error: Type mismatch in "width": Palette.accent is a color.
styles.tss:14:12 - warning: Hard-coded spacing "12px" in padding. Consider a length token.
```

## Install

```sh
npm install --save-dev tss-lang
npx tssc styles.tss            # writes styles.css
npx tssc styles.tss --dts      # also writes styles.tss.d.ts
npx tssc styles.tss --check    # only check
```

Requires Node.js 22 (22.22.2+), 24 (24.15.0+) or 26+.

## Features

- **Typed tokens** (`color`, `length`, `number`, `percentage`, `time`, `string`, `any`), typed one by one or per group, checked against the CSS grammar of every property, by declared type and by value.
- **Classes** with `extends`, compiled to kebab-case selectors.
- **Themes** as CSS custom properties, switched with `data-theme`, with an automatic `dark theme`.
- **Contracts**: classes implement interfaces of required, typed properties.
- **Exhaustive variants** selected with data attributes, with `.d.ts` types.
- **Fields**: typed values passed from markup as custom properties.
- **Global styles** for elements, in a `global { … }` block checked like classes.
- **`@keyframes` and `@font-face`**, with typed values and checked animation names.
- **Cascade layers**: `@layer` with an order declared once and checked.
- **States, nesting, `@media`, `@container` and `@supports`**, flattened, with checked selectors and queries.
- **Layout checks** for declarations that can't work with the class's `display`, and a built-in **layout library** (`stack`, `cluster`, `sidebar`, `autoGrid`, `masonry`).
- **Token recommendations** for hard-coded colors, spacing, radii, typography, motion and depth.
- **Programming**: `let`, typed functions, mixins and loops that generate classes.
- **Imports**: `import "tokens.tss";` shares tokens, themes and mixins between files, checked across files.
- **"Did you mean"** suggestions for every name.
- **Editor support**: diagnostics as you type, hover information, go-to-definition and completion, in VS Code or any editor with a language server client.

Read the [documentation](https://rprol.github.io/tss-lang/), or open [`examples/demo.tss`](examples/demo.tss) and [`examples/index.html`](examples/index.html) (`npm run example` compiles it).

## Editor

- **VS Code**: install `tss-language.vsix` from the [releases](https://github.com/rprol/tss-lang/releases).
- **Other editors**: run `tss-language-server --stdio` (in the `tss-lang` package) as the language server for `*.tss` files.

## API

```ts
import { compileString, formatDiagnostic } from 'tss-lang';

const { diagnostics, errors, warnings, css, dts } = await compileString(source, 'styles.tss');
for (const d of diagnostics) console.error(formatDiagnostic(d, 'styles.tss', source));
```

`css` and `dts` are set only when there are no errors.

## Development

```sh
npm ci
npm test              # build + all test suites
npm run test:update   # update snapshots
npm run docs:check    # check the examples and links in docs/
npm run example       # compile examples/demo.tss
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the layout and workflow, and [PUBLISHING.md](PUBLISHING.md) for releases.

## License

[MIT](LICENSE)
