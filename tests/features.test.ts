import { describe, expect, it } from 'vitest';
import { compile, css, diag, messages } from './helpers.js';

const THEME = `
tokens Theme {
  primary: color = #3b82f6;
  space: length = 8px;
  gutter: length = Theme.space * 3;
}
`;

describe('tokens and classes', () => {
    it('compiles classes to kebab-case selectors with folded math', async () => {
        const out = await css(THEME + 'class DangerButton { padding: Theme.space Theme.space * 2; margin: Theme.gutter; }');
        expect(out).toContain('.danger-button {\n  padding: 8px 16px;\n  margin: 24px;\n}');
    });

    it('copies parent declarations and lets the child override them', async () => {
        const out = await css(THEME + `
class Button { padding: Theme.space; color: Theme.primary; }
class DangerButton extends Button { color: red; }`);
        expect(out).toContain('/* extends Button */\n.danger-button {\n  padding: 8px;\n  color: red;\n}');
    });

    it('rejects multiplying two units', async () => {
        expect(messages(await compile('class A { width: 2px * 3px; }'))).toEqual(['Cannot multiply px by px: one side must be a plain number.']);
    });

    it('suggests property names', async () => {
        expect(messages(await compile('class A { colour: red; }'))).toEqual(['Unknown CSS property "colour". Did you mean "color"?']);
    });

    it('checks the type by declared type before the value', async () => {
        expect(messages(await compile(THEME + 'class A { width: Theme.primary; }'))).toEqual(['Type mismatch in "width": Theme.primary is a color.']);
        expect(messages(await compile('class A { padding: 12pxx; }'))).toEqual(['Invalid value "12pxx" for "padding".']);
    });

    it('passes var() and calc() through', async () => {
        const out = await css('class A { color: var(--brand); width: calc(100% - 2rem); }');
        expect(out).toContain('color: var(--brand);');
        expect(out).toContain('width: calc(100% - 2rem);');
    });

    it('checks token values against their type', async () => {
        expect(messages(await compile('tokens T { c: color = 12px; }'))).toEqual(['Token "T.c" is a color, but "12px" is not a color.']);
    });

    it('reports cycles', async () => {
        expect(messages(await compile('tokens T { a: length = T.b; b: length = T.a; }'))).toEqual(['Token "T.a" refers to itself: T.a → T.b → T.a.']);
        expect(messages(await compile('class A extends B { color: red; } class B extends A { color: red; }')))
            .toEqual(['Class "A" extends itself: A → B → A.']);
    });

    it('reports duplicates', async () => {
        expect(messages(await compile('class A { color: red; } class A { color: red; }'))).toEqual(['Duplicate name "A": the class on line 1 already uses it.']);
    });

    it('gives friendly unresolved-reference messages', async () => {
        expect(messages(await compile(THEME + 'class A { margin: Theme.spcae; }'))).toEqual(['"Theme" has no member "spcae". Did you mean "Theme.space"?']);
        expect(messages(await compile(THEME + 'class A { margin: Thme.space; }'))).toEqual(['Unknown token "Thme.space". Did you mean "Theme.space"?']);
        expect(messages(await compile('class Base { color: red; } class A extends Bsae { color: red; }'))).toEqual(['Unknown class "Bsae". Did you mean "Base"?']);
    });

    it('hints at the token syntax for the old order', async () => {
        const result = await compile('tokens T {\n  color primary = red;\n}');
        expect(diag(result)).toEqual(['2:9 error Expected ":" but found "primary". Tokens are written "name: type = value", e.g. "primary: color = …;".']);
    });

    it('keyword names work as property and token names', async () => {
        const out = await css('tokens T { color: color = red; } class A { color: T.color; }');
        expect(out).toContain('color: red;');
    });
});
