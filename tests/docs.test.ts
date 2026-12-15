/**
 * The examples in docs/ compile to their documented output, and every
 * relative link and #anchor in the docs resolves.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error: plain JavaScript module without types
import { checkDocs, slug } from '../scripts/docs-examples.mjs';

describe('docs', () => {
    it('examples match their documented output, and links resolve', async () => {
        const { problems, examples } = await checkDocs();
        expect(problems).toEqual([]);
        expect(examples).toBeGreaterThan(30);
    });

    it('makes heading ids like kramdown', () => {
        expect(slug('Token recommendations')).toBe('token-recommendations');
        expect(slug('Math in `values`')).toBe('math-in-values');
        expect(slug('Types for your markup')).toBe('types-for-your-markup');
    });
});
