# Contributing

Thanks for helping. This file explains how the repository is laid out and how to change it safely.

## Setup

```sh
npm ci
npm test
```

Node.js 22 (22.22.2+), 24 (24.15.0+) or 26+ is required (the range of Langium, which TSS is built on).

## Layout

```
src/index.ts             public API (compileString, formatDiagnostic, createTssServices, types)
src/compiler.ts          compileString: fresh services per call, so sources never see each other
src/cli/main.ts          tssc
src/language/
  tss.langium            grammar (Langium)
  tss-module.ts          services wiring
  tss-scope.ts           exports top-level names, and members as "Group.member"
  tss-linker.ts          friendly unresolved-reference messages
  tss-validator.ts       value/type/theme/contract/variant/selector/media checks, parse errors
  program-validator.ts   let/function/mixin/use/for checks, checks of expanded code
  design-lint.ts         token recommendations (warnings)
  evaluate.ts            compile-time evaluator with typed runtime values
  model.ts               inheritance, body merging, variants, themes, selectors, loops, mixins
  generator.ts           AST → CSS and .d.ts
  types.ts               TSS types, samples, matching, names and suggestions
  css-knowledge.ts       properties, pseudo-classes, pseudo-elements, media features
  main.ts                language server entry
editors/vscode/          VS Code extension
examples/                demo.tss + index.html, syntax.tss, one *-errors.tss per feature area
tests/                   vitest suites, fixtures and snapshots
docs/                    the documentation site (Jekyll)
scripts/docs-examples.mjs  checks the examples and links in docs/
scripts/textmate-grammar.mjs  generates the VS Code highlighting grammar
```

`src/language/generated/` is produced by `langium generate` (part of `npm run build`) and is not committed.

## Tests

`npm test` builds and runs every suite:

| Suite | What it checks |
|:--|:--|
| `fixtures.test.ts` | every `.tss` in `examples/` and `tests/fixtures/` against snapshot files (diagnostics, CSS, `.d.ts`); `demo.tss` has no diagnostics; every `*-errors.tss` fails |
| `features.test.ts` | each feature, including guards against false positives |
| `units.test.ts` | kebab-case, arithmetic, selector splitting and composition, suggestions |
| `lsp.test.ts` | the language server over stdio: diagnostics, definitions, completion |
| `grammar.test.ts` | the TextMate grammar: blocks close, no `invalid` scopes, key scopes |
| `quiet.test.ts` | compiling prints nothing |
| `docs.test.ts` | the examples and links in `docs/` |

When an output changes on purpose, run `npm run test:update` and review the snapshot diff before committing. A new feature needs a focused test in `features.test.ts`, and usually a fixture or a line in an example.

## Docs

The site in `docs/` is built by GitHub Pages (Jekyll, the just-the-docs theme). Use ` ```scss ` fences for TSS code.

A TSS example preceded by `<!-- check -->` (or `<!-- check dts -->`) is compiled by the tests, and must be followed by its expected output: a ` ```css `, ` ```text ` (diagnostics as `line:col severity message`) or ` ```ts ` block. An example preceded by `<!-- file tokens.tss -->` is a file that the checked examples after it on the same page can import. Write the example, then fill in or refresh the outputs:

```sh
npm run docs:update   # fills in the expected outputs
npm run docs:check    # what the tests run
```

Read the updated outputs before committing: they are what readers will trust. Relative links and `#anchors` are checked too. In Markdown tables, use double-backtick code spans for code that contains backticks, and `<code>…&#124;…</code>` for pipes.

Some pages are generated, and `docs:update` rewrites them; edit their sources instead:

| Generated | From |
|:--|:--|
| `docs/changelog.md` | `CHANGELOG.md` |
| `docs/demo/index.html`, `docs/demo/demo.css` | `examples/index.html`, `examples/demo.tss` |

Pages are grouped in the sidebar with `parent:` and ordered with `nav_order:` in their front matter. Theme overrides go in `docs/_sass/custom/custom.scss`.

To preview the site exactly as GitHub Pages builds it (needs Docker):

```sh
docker run --rm -v "$PWD/docs:/github/workspace/docs:ro" -v "$PWD/_site:/github/workspace/_site" \
  -w /github/workspace -e GITHUB_WORKSPACE=/github/workspace -e INPUT_SOURCE=./docs -e INPUT_DESTINATION=./_site \
  ghcr.io/actions/jekyll-build-pages:v1.0.13
mkdir -p .preview && ln -sfn "$PWD/_site" .preview/tss-lang
python3 -m http.server -d .preview   # open http://localhost:8000/tss-lang/
```

Or with Ruby 3: `cd docs && bundle install && bundle exec jekyll serve`. The CI job `Documentation site` runs the same build on every push.

## Changing the grammar

1. Edit `src/language/tss.langium`, then `npm run build` (it runs `langium generate`).
2. Update the highlighting so it follows: edit `scripts/textmate-grammar.mjs` (never the generated `editors/vscode/syntaxes/tss.tmLanguage.json`), run `npm run grammar:textmate`, and add a scope check to `tests/grammar.test.ts`. The tests fail if the JSON is out of date.
3. Check for new parser ambiguities:

   ```sh
   TSS_GRAMMAR_DEBUG=1 npx vitest run tests/quiet.test.ts
   ```

   In debug mode Chevrotain logs grammar ambiguities, so this test fails; read the log. The only expected one is in `ValuePart`: `rem(24)` could also read as `rem` followed by `(24)`, and the parser correctly picks the function call. Without `TSS_GRAMMAR_DEBUG`, the parser runs in production mode and logs nothing.

Error messages are plain sentences that name the thing and suggest a fix, with "Did you mean" for names. Never show grammar rule names to users.

## The VS Code extension

```sh
cd editors/vscode
npm ci
npm run build      # dist/extension.js and dist/server.js
npm run smoke      # loads the extension with a stubbed vscode, talks LSP to the server
npm run package    # tss-language.vsix
```

To try it, open `editors/vscode` in VS Code and press F5, or install the `.vsix`. The server is bundled from `src/language/main.ts`; css-tree is aliased to its prebuilt bundle because its ESM entry loads data files at run time.

`vscode-languageserver` must stay on the range that Langium depends on (see `node_modules/langium/package.json`), or TypeScript reports duplicate types; `vscode-languageclient` uses the same major version.
