---
title: Command line
parent: Tools
nav_order: 1
---

# Command line

`tssc` compiles one `.tss` file to CSS. It is installed with the package:

```sh
npm install --save-dev tss-lang
npx tssc styles.tss
```

## Usage

```text
Usage: tssc <file.tss> [-o out.css] [--check] [--dts]

  -o, --out <file>  write the CSS to <file> (default: <file>.css next to the input)
  --check           only check the file, write nothing
  --dts             also write <file>.tss.d.ts with class, theme and variant types
  -h, --help        show this help
```

| Command | Writes |
|:--|:--|
| `tssc styles.tss` | `styles.css` |
| `tssc styles.tss -o dist/app.css` | `dist/app.css` (the folder must exist) |
| `tssc styles.tss --dts` | `styles.css` and `styles.tss.d.ts` |
| `tssc styles.tss -o dist/app.css --dts` | `dist/app.css` and `styles.tss.d.ts`, next to the source |
| `tssc styles.tss --check` | nothing |

The `.d.ts` file always goes next to the source, so that `import type { ButtonData } from './styles.tss'` finds it. See [Types for your markup](variants.md#types-for-your-markup).

## Output

Errors and warnings go to standard error, each with its position, the source line and a marker under the problem:

```text
styles.tss:2:20 - warning: Hard-coded spacing "12px" in padding. Consider a length token.
2 | class A { padding: 12px; margin: S.a; }
  |                    ~~~~

Wrote styles.css.
```

In a terminal the output is colored; set `NO_COLOR=1` to turn that off. When standard error is not a terminal (in CI, or piped to a file), it is never colored.

## Exit codes

| Code | When |
|:--|:--|
| `0` | no errors. Warnings, like [token recommendations](type-checking.md#token-recommendations), never fail the build. |
| `1` | one or more errors (nothing is written), an unreadable input file, or a wrong option |

With errors, `tssc` writes no files and ends with a count:

```text
styles.tss:5:3 - error: Unknown CSS property "colour". Did you mean "color"?
5 |   colour: Palette.accent;
  |   ~~~~~~

1 error, 1 warning.
```

## In npm scripts

```json
{
  "scripts": {
    "css": "tssc src/styles.tss -o dist/styles.css --dts",
    "lint:css": "tssc src/styles.tss --check"
  }
}
```

`tssc` compiles one file per call, with the files it [imports](imports.md): their problems are printed with their own file name, and their CSS is part of the output. To ship several stylesheets, call it once per entry file:

```json
{
  "scripts": {
    "css": "tssc src/app.tss -o dist/app.css && tssc src/admin.tss -o dist/admin.css"
  }
}
```

To recompile on every change, use the [watch script](api.md#watch-and-rebuild) from the API page, or a file watcher such as `nodemon`:

```sh
npx nodemon --watch src -e tss --exec "tssc src/styles.tss -o dist/styles.css"
```

## In CI

`tssc --check` is fast and writes nothing, so it fits a CI step or a pre-commit hook. In GitHub Actions:

```yaml
- run: npm ci
- run: npx tssc src/styles.tss --check
```
