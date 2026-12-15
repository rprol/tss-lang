/**
 * Every .tss in examples/ and tests/fixtures/ is compiled and compared with
 * snapshot files: diagnostics, CSS and .d.ts.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileString } from '../out/index.js';

const dirs = ['examples', 'tests/fixtures'];
const files = dirs.flatMap(dir => readdirSync(dir).filter(f => f.endsWith('.tss')).map(f => join(dir, f)));

describe('fixtures', () => {
    it.each(files)('%s', async file => {
        const result = await compileString(readFileSync(file, 'utf8'), basename(file));
        const base = join('__snapshots__', file.replace(/[\\/]/g, '__').replace(/\.tss$/, ''));
        const diagnostics = result.diagnostics.map(d => `${d.line}:${d.column} ${d.severity} ${d.message}`).join('\n');
        await expect(diagnostics + '\n').toMatchFileSnapshot(`${base}.diagnostics.txt`);
        if (result.css !== undefined) await expect(result.css).toMatchFileSnapshot(`${base}.css`);
        if (result.dts !== undefined) await expect(result.dts).toMatchFileSnapshot(`${base}.d.ts.txt`);
    });

    it.runIf(existsSync('examples/demo.tss'))('demo.tss has zero diagnostics', async () => {
        const result = await compileString(readFileSync('examples/demo.tss', 'utf8'), 'demo.tss');
        expect(result.diagnostics).toEqual([]);
        expect(result.css).toBeTruthy();
    });

    it.each(files.filter(f => f.endsWith('-errors.tss')))('%s fails', async file => {
        const result = await compileString(readFileSync(file, 'utf8'), basename(file));
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.css).toBeUndefined();
    });
});
