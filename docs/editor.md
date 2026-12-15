---
title: Editor support
parent: Tools
nav_order: 3
---

# Editor support

## VS Code

The TSS extension adds syntax highlighting, diagnostics as you type, go-to-definition (tokens, theme members, classes, interfaces, mixins and types, across [imported files](imports.md)), hover information, completion and snippets.

Hovering a name shows:

| Name | Hover |
|:--|:--|
| a token | its type and value, with the computed value when it is an expression: `Space.sm * 2` → `8px` |
| a theme member | its custom property, and its value in each theme |
| a class | its CSS class name, parent, contracts and layer, and the CSS it compiles to, inheritance included |
| a token group, interface or theme | its members, or the themes that implement it |
| a function, mixin, type or `let` | its signature |
| a `@keyframes` name | its keyframes |
| an `import` | the names the imported file declares |

Snippets:

| Snippet | Inserts |
|:--|:--|
| `tokens` | a token group with one typed token |
| `tokens:` | a token group with one type for all its tokens |
| `tok` | one typed token |
| `class` | a class |
| `classx` | a class that extends another |
| `global` | a global block with one rule |
| `keyframes` | `@keyframes` with `from` and `to` |
| `font-face` | `@font-face` with a WOFF2 file |
| `layer` | an `@layer` block |

Until it is on the Marketplace, install the `.vsix` from the [GitHub releases](https://github.com/rprol/tss-lang/releases): in VS Code, open the Extensions view, choose **…** › **Install from VSIX…**, and pick `tss-language.vsix`. Or from a terminal:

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

To compile TSS from your own code, see the [JavaScript API](api.md).
