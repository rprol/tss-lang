/**
 * Compiling every example and fixture prints nothing to the console.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileString } from '../out/index.js';

const files = ['examples', 'tests/fixtures'].flatMap(dir =>
    readdirSync(dir).filter(f => f.endsWith('.tss')).map(f => join(dir, f)));

describe('quiet', () => {
    afterEach(() => vi.restoreAllMocks());

    it('prints nothing while compiling', async () => {
        const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map(m => vi.spyOn(console, m));
        const write = vi.spyOn(process.stdout, 'write');
        const writeErr = vi.spyOn(process.stderr, 'write');
        for (const file of files) await compileString(readFileSync(file, 'utf8'), file);
        for (const spy of spies) expect(spy.mock.calls).toEqual([]);
        expect(write.mock.calls).toEqual([]);
        expect(writeErr.mock.calls).toEqual([]);
    });
});
