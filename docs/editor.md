---
title: Editor and API
nav_order: 9
---

# Editor support and API

## VS Code

The TSS extension adds syntax highlighting, diagnostics as you type, go-to-definition (tokens, theme members, classes, interfaces, mixins and types), completion and snippets (`tokens`, `tok`, `class`, `classx`).

Until it is on the Marketplace, install the `.vsix` from the [GitHub releases](https://github.com/YOUR-GITHUB-USER/tss-lang/releases): in VS Code, open the Extensions view, choose **…** › **Install from VSIX…**, and pick `tss-language.vsix`. Or from a terminal:

```sh
code --install-extension tss-language.vsix
```

To build it yourself, see `editors/vscode` in the repository: `npm install && npm run package`.

## Other editors

The `tss-lang` package includes a language server that speaks the Language Server Protocol over stdio:

```sh
npm install --global tss-lang
tss-language-server --stdio
```

Configure your editor to start it for `*.tss` files. For example, in Neovim:

```lua
vim.filetype.add({ extension = { tss = 'tss' } })
vim.lsp.config('tss', { cmd = { 'tss-language-server', '--stdio' }, filetypes = { 'tss' } })
vim.lsp.enable('tss')
```

In Helix (`languages.toml`):

```toml
[language-server.tss]
command = "tss-language-server"
args = ["--stdio"]

[[language]]
name = "tss"
scope = "source.tss"
file-types = ["tss"]
comment-token = "//"
language-servers = ["tss"]
```

The TextMate grammar in `editors/vscode/syntaxes/tss.tmLanguage.json` works in editors that read TextMate grammars, like Sublime Text.

## JavaScript API

```ts
import { compileString, formatDiagnostic } from 'tss-lang';

const result = await compileString(source, 'styles.tss');

for (const d of result.diagnostics) {
  console.error(formatDiagnostic(d, 'styles.tss', source, { color: true }));
}
if (result.errors.length === 0) {
  // result.css and result.dts are set only when there are no errors
  await writeFile('styles.css', result.css!);
}
```

`compileString(source, fileName?)` returns a promise of:

| Field | Type | Meaning |
|:--|:--|:--|
| `diagnostics` | `TssDiagnostic[]` | every error and warning, sorted by position |
| `errors` | `TssDiagnostic[]` | the errors |
| `warnings` | `TssDiagnostic[]` | the warnings |
| `css` | <code>string &#124; undefined</code> | the CSS, when there are no errors |
| `dts` | <code>string &#124; undefined</code> | the `.d.ts` text, when there are no errors |

A `TssDiagnostic` has `severity` (`"error"`, `"warning"` or `"info"`), `message`, and 1-based `line`, `column`, `endLine` and `endColumn`.

Each call uses fresh language services, so sources never see each other. `formatDiagnostic(diagnostic, fileName?, source?, { color? })` formats a diagnostic like `tssc` does; with the source, it adds the line and a marker.

`createTssServices(context)` creates the Langium services, to embed TSS in your own language tooling.
