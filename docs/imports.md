---
title: Imports
parent: Language
nav_order: 9
---

# Imports
{: .no_toc }

`import "tokens.tss";` shares tokens, themes, mixins and classes between files. Names are checked across files, in the compiler and in the editor.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## Importing a file

Imports go at the top of a file. The path is relative to the importing file and ends in `.tss`:

<!-- file tokens.tss -->
```scss
// tokens.tss
tokens Space: length { sm = 8px; md = 16px; }

interface Palette { surface: color; text: color; }
default theme Light implements Palette { surface = #ffffff; text = #1f2937; }

mixin padded(space: length = Space.md) {
  padding: space;
}
```

<!-- check -->
```scss
// card.tss
import "tokens.tss";

class Card {
  use padded(Space.sm);
  background: Palette.surface;
  color: Palette.text;
}
```

```css
:root, [data-theme="light"] {
  --palette-surface: #ffffff;
  --palette-text: #1f2937;
}

.card {
  padding: 8px;
  background: var(--palette-surface);
  color: var(--palette-text);
}
```

Every top-level name of the imported file can be used: token groups, interfaces, themes, types, classes (to `extends`), `let`, functions and mixins. There is nothing to export.

## What a file sees

A file sees its own names, the names of the files it imports, and the names of the files those import. Other files in the folder are invisible until imported, even when the editor has them open:

<!-- check -->
```scss
class Card {
  padding: Space.sm;
}
```

```text
2:12 error Unknown token "Space.sm".
```

The [layout library](layout-library.md) is visible everywhere, and a mixin of the same name in your files takes precedence over it.

A name can be declared only once among a file and everything it imports:

<!-- check -->
```scss
import "tokens.tss";

tokens Space: length { lg = 32px; }
```

```text
3:8 error "Space" is already declared in "tokens.tss", which this file imports. Rename one of them.
```

## The CSS output

The output of a file includes the CSS of the files it imports, each once, before its own. Token groups, interfaces, types, `let`, functions and mixins produce no CSS by themselves; themes and classes do.

So compile one entry file per stylesheet you ship, and let it import the rest:

```scss
// app.tss: compile this one with `tssc app.tss`
import "tokens.tss";
import "buttons.tss";
import "cards.tss";
```

If `buttons.tss` and `cards.tss` both import `tokens.tss`, its themes are output once. If you compile `buttons.tss` and `cards.tss` to two separate CSS files instead, each contains the themes; that works, but the page downloads them twice.
{: .note }

The `.d.ts` file follows the output: `ClassName` and the `Theme`, `Data` and `Style` types cover the imported classes and themes too.

## Checks

Problems in an imported file are reported in that file, and stop the output of every file that imports it.

| Message | What to do |
|:--|:--|
| `Can't find "x.tss" next to this file. Did you mean "y.tss"?` | Fix the path: it is relative to the importing file. |
| `Imports name a .tss file: write "import "x.tss";".` | Write the `.tss` extension. |
| `"x.tss" is already imported on line 2.` | Remove the second import. |
| `Import cycle: a.tss → b.tss → a.tss. Move what these files share into a file that imports neither.` | Files can't import each other, directly or through other files. |
| `"Space" is declared in both "a.tss" and "b.tss". Rename one of them.` | Two imported files declare the same name. |
| `Imports go at the top of the file, before everything else.` | Move the import above the first declaration. |

## In the editor

The editor resolves imports between the `.tss` files of the open folder:

- go to definition and hover work across files;
- hovering an import lists what the file declares;
- when you change a file, the files that import it are checked again.

## On the command line and in code

`tssc` reads imported files from disk; their problems are printed with their own file name:

```text
$ tssc card.tss
tokens.tss:1:39 - error: "Space" has no member "sx". Did you mean "Space.sm"?
1 | tokens Space: length { sm = 8px; md = Space.sx * 2; }
  |                                       ~~~~~~~~

1 error.
```

`compileString` reads them from disk too, relative to its `fileName`. To read them from somewhere else, pass `readFile`; see [Imported files](api.md#imported-files).
