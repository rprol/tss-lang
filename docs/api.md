---
title: JavaScript API
parent: Tools
nav_order: 2
---

# JavaScript API

The `tss-lang` package is an ES module with TypeScript types. Use it to compile TSS in a build script, a dev server or a test.

```ts
import { compileString, formatDiagnostic } from 'tss-lang';
```

## compileString

```ts
compileString(source: string, fileName?: string): Promise<CompileResult>
```

Compiles TSS source text. `fileName` is only used in messages; it defaults to `input.tss`. The result:

| Field | Type | Meaning |
|:--|:--|:--|
| `diagnostics` | `TssDiagnostic[]` | every error and warning, sorted by position |
| `errors` | `TssDiagnostic[]` | the errors |
| `warnings` | `TssDiagnostic[]` | the warnings |
| `css` | <code>string &#124; undefined</code> | the CSS, set only when there are no errors |
| `dts` | <code>string &#124; undefined</code> | the `.d.ts` text, set only when there are no errors |

Each call uses fresh language services, so sources never see each other, and nothing is printed to the console.

## TssDiagnostic

| Field | Type | Meaning |
|:--|:--|:--|
| `severity` | <code>"error" &#124; "warning" &#124; "info"</code> | errors stop the output; warnings don't |
| `message` | `string` | a plain sentence, often with a suggestion: see [Diagnostics](diagnostics.md) |
| `line`, `column` | `number` | where the problem starts, 1-based |
| `endLine`, `endColumn` | `number` | where it ends, 1-based |

## formatDiagnostic

```ts
formatDiagnostic(d: TssDiagnostic, fileName?: string, source?: string, options?: { color?: boolean }): string
```

Formats a diagnostic the way `tssc` prints it. With `source`, it adds the line and a marker under the problem; with `color: true`, ANSI colors.

## Build script

A complete build script: compile, print problems, write the CSS and the types.

```js
// build-css.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { compileString, formatDiagnostic } from 'tss-lang';

const file = 'src/styles.tss';
const source = await readFile(file, 'utf8');
const result = await compileString(source, file);

for (const d of result.diagnostics) {
  console.error(formatDiagnostic(d, file, source, { color: process.stderr.isTTY }) + '\n');
}
if (result.errors.length) process.exit(1);

await writeFile('dist/styles.css', result.css);
await writeFile(`${file}.d.ts`, result.dts);
```

## Watch and rebuild

```js
// watch-css.mjs
import { watch } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { compileString, formatDiagnostic } from 'tss-lang';

const file = 'src/styles.tss';

async function build() {
  const source = await readFile(file, 'utf8');
  const result = await compileString(source, file);
  for (const d of result.diagnostics) console.error(formatDiagnostic(d, file, source, { color: true }) + '\n');
  if (result.css) {
    await writeFile('dist/styles.css', result.css);
    console.log(`${new Date().toLocaleTimeString()} built dist/styles.css`);
  }
}

await build();
watch(file, () => build().catch(console.error));
```

## In tests

Check that a stylesheet stays error-free, or that a component's classes exist:

```ts
// styles.test.ts (Vitest; Jest works the same way)
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { compileString } from 'tss-lang';

test('styles compile without errors or warnings', async () => {
  const result = await compileString(readFileSync('src/styles.tss', 'utf8'));
  expect(result.diagnostics.map(d => `${d.line}:${d.column} ${d.message}`)).toEqual([]);
  expect(result.css).toContain('.button {');
});
```

## Language services

`createTssServices(context)` creates the [Langium](https://langium.org) services behind the compiler and the language server, to embed TSS in your own language tooling:

```ts
import { EmptyFileSystem } from 'langium';
import { createTssServices } from 'tss-lang';

const { shared, Tss } = createTssServices(EmptyFileSystem);
```
