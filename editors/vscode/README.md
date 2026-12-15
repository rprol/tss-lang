# TSS for Visual Studio Code

Language support for [TSS (Typed Style Sheets)](https://YOUR-GITHUB-USER.github.io/tss-lang/), a typed, object-oriented style language that compiles to plain CSS.

## Features

- Syntax highlighting for tokens, interfaces, themes, classes, variants, states, `@media`, mixins, functions, `let` and loops.
- Diagnostics as you type: unknown properties and tokens (with "Did you mean"), type mismatches, invalid values, theme and contract checks, exhaustive variants, selectors, media queries and token recommendations.
- Go to definition for tokens, theme members, classes, interfaces, mixins and types.
- Completion of token names, classes and keywords.
- Snippets: `tokens`, `tok`, `class`, `classx`.

## Example

```scss
tokens Space { sm: length = 4px; md: length = 8px; }

class Button {
  padding: Space.sm Space.md;
  &:hover { opacity: 0.9; }
}
```

## Compiling

The extension checks your files; to produce CSS, use the compiler from npm:

```sh
npm install --save-dev tss-lang
npx tssc styles.tss -o styles.css
```

## License

MIT
