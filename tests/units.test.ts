import { describe, expect, it } from 'vitest';
import { kebab, splitSelectorList, composeSelectors, normalizeSelector } from '../out/language/model.js';
import { add, divide, EvalError, multiply } from '../out/language/evaluate.js';
import { closest, levenshtein, num, render, text } from '../out/language/types.js';

describe('kebab', () => {
    it.each([
        ['Button', 'button'],
        ['DangerButton', 'danger-button'],
        ['HTTPError', 'http-error'],
        ['Card2Col', 'card2-col'],
        ['p-sm', 'p-sm'],
        ['icon_button', 'icon-button']
    ])('%s → %s', (input, expected) => expect(kebab(input)).toBe(expected));
});

describe('multiply', () => {
    it('keeps the unit of the one side that has one', () => {
        expect(render(multiply(num(8, 'px'), num(2)))).toBe('16px');
        expect(render(multiply(num(3), num(1.5, 'rem')))).toBe('4.5rem');
        expect(render(multiply(num(0.1), num(3)))).toBe('0.3');
    });
    it('rejects two units', () => {
        expect(() => multiply(num(8, 'px'), num(2, 'px'))).toThrow('Cannot multiply px by px: one side must be a plain number.');
    });
    it('uses calc() for CSS variables', () => {
        expect(render(multiply(text('var(--x)'), num(2)))).toBe('calc(var(--x) * 2)');
    });
    it('rejects keywords', () => {
        expect(() => multiply(text('auto'), num(2))).toThrow(EvalError);
    });
});

describe('add and divide', () => {
    it('adds the same unit, keeps x + 0, and uses calc() for mixed units', () => {
        expect(render(add(num(1, 'px'), num(2, 'px'), '+'))).toBe('3px');
        expect(render(add(num(1, 'px'), num(0), '+'))).toBe('1px');
        expect(render(add(num(100, '%'), num(2, 'rem'), '-'))).toBe('calc(100% - 2rem)');
        expect(() => add(num(1), num(2, 'px'), '+')).toThrow('give the plain number a unit');
    });
    it('divides by the same unit to a plain number, and rejects zero', () => {
        expect(render(divide(num(16, 'px'), num(8, 'px')))).toBe('2');
        expect(render(divide(num(8, 'px'), num(2)))).toBe('4px');
        expect(() => divide(num(1, 'px'), num(0))).toThrow('Division by zero');
    });
});

describe('selectors', () => {
    it('normalizes whitespace', () => {
        expect(normalizeSelector('  &   >\n .x ')).toBe('& > .x');
    });
    it('splits at top-level commas only', () => {
        expect(splitSelectorList('&:hover, &:is(.a, .b), &[title="a,b"]')).toEqual(['&:hover', '&:is(.a, .b)', '&[title="a,b"]']);
    });
    it('composes as a cross product', () => {
        expect(composeSelectors(['.a', '.b'], ['&:hover', '& .x'])).toEqual(['.a:hover', '.a .x', '.b:hover', '.b .x']);
        expect(composeSelectors(['&:hover'], ['& .x'])).toEqual(['&:hover .x']);
    });
});

describe('names', () => {
    it('measures edit distance', () => {
        expect(levenshtein('colour', 'color')).toBe(1);
        expect(levenshtein('', 'abc')).toBe(3);
    });
    it('suggests within max(2, len/4) edits', () => {
        expect(closest('colour', ['color', 'background'])).toBe('color');
        expect(closest('xyz', ['color'])).toBeUndefined();
        expect(closest('backgrund-colr', ['background-color'])).toBe('background-color');
    });
});
