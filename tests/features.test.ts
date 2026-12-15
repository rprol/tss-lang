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

const PALETTE = `
interface Palette { bg: color; text: color; }
default theme Light implements Palette { bg = white; text = #111; }
theme Dark implements Palette { bg: color = #000; text = #eee; }
`;

describe('themes', () => {
    it('compiles themes to custom properties', async () => {
        const out = await css(PALETTE + 'class A { color: Palette.text; }');
        expect(out).toContain(':root, [data-theme="light"] {\n  --palette-bg: white;\n  --palette-text: #111;\n}');
        expect(out).toContain('[data-theme="dark"] {\n  --palette-bg: #000;');
        expect(out).toContain('color: var(--palette-text);');
    });

    it('uses the first theme as default when none is marked', async () => {
        const out = await css('interface P { c: color; } theme A implements P { c = red; } theme B implements P { c = blue; }');
        expect(out).toContain(':root, [data-theme="a"] {');
        expect(out).toContain('[data-theme="b"] {');
    });

    it('reports missing, unknown and mistyped theme members', async () => {
        expect(messages(await compile('interface P { a: color; b: color; } theme T implements P { a = red; }')))
            .toEqual(['Theme "T" does not implement "P": missing b (color).']);
        expect(messages(await compile('interface P { bg: color; } theme T implements P { bg = red; bgg = red; }')))
            .toEqual(['"P" has no member "bgg", so theme "T" can\'t set it. Did you mean "bg"?']);
        expect(messages(await compile('interface P { bg: color; } theme T implements P { bg = 4px; }')))
            .toEqual(['Theme "T" sets bg to "4px", but P.bg is a color.']);
        expect(messages(await compile('interface P { bg: color; } theme T implements P { bg: length = red; }')))
            .toEqual(['bg is declared as length here, but P.bg is a color.']);
    });

    it('type-checks theme members used in values', async () => {
        expect(messages(await compile(PALETTE + 'class A { width: Palette.bg; }'))).toEqual(['Type mismatch in "width": Palette.bg is a color.']);
    });

    it('warns when no theme implements a used interface', async () => {
        const result = await compile('interface P { c: color; } class A { color: P.c; }');
        expect(diag(result)).toEqual(['1:44 warning P.c is used, but no theme implements "P", so it has no value.']);
        expect(result.css).toContain('color: var(--p-c);');
    });
});

describe('contracts', () => {
    const SURFACE = PALETTE + `
tokens Space { sm: length = 4px; md: length = 8px; }
interface Surface { background: Palette; padding: Space; border-radius: length; }
`;
    it('accepts a class that follows the contract, including inherited declarations', async () => {
        const out = await css(SURFACE + `
class Base { border-radius: 4px; }
class Card extends Base implements Surface { background: Palette.bg; padding: Space.md Space.sm; }`);
        expect(out).toContain('.card {');
    });

    it('reports missing members and wrong values', async () => {
        expect(messages(await compile(SURFACE + 'class C implements Surface { background: Palette.bg; padding: Space.md; }')))
            .toEqual(['Class "C" does not implement "Surface": missing border-radius.']);
        expect(messages(await compile(SURFACE + 'class C implements Surface { background: #fff; padding: Space.md; border-radius: 2px; }')))
            .toEqual(['background must use tokens from "Palette", not "#fff".']);
        expect(messages(await compile(SURFACE + 'class C implements Surface { background: Palette.bg; padding: Space.md; border-radius: 50%; }')))
            .toEqual(['border-radius in "C" must be a length (contract "Surface"), but "50%" is not.']);
    });

    it('allows keywords next to group tokens', async () => {
        const out = await css(PALETTE + 'interface Bordered { border: Palette; } class C implements Bordered { border: solid Palette.text; }');
        expect(out).toContain('border: solid var(--palette-text);');
    });

    it('rejects contract members as values', async () => {
        expect(messages(await compile(SURFACE + 'class C { margin: Surface.padding; }'))).toEqual(['"Surface.padding" is a rule for classes, not a value.']);
    });
});

describe('variants', () => {
    const BUTTON = `
type Size = "sm" | "md" | "lg";
class Button {
  padding: 4px;
  variants {
    size: Size = "md" { sm { padding: 2px; } md { padding: 4px; } lg { padding: 8px; } }
    shape: "rounded" | "pill" { rounded { border-radius: 4px; } pill { border-radius: 999px; } }
  }
}`;
    it('selects with data attributes; the default also matches no attribute', async () => {
        const out = await css(BUTTON);
        expect(out).toContain('.button[data-size="sm"] {\n  padding: 2px;\n}');
        expect(out).toContain('.button:not([data-size]), .button[data-size="md"] {\n  padding: 4px;\n}');
        expect(out).toContain('.button[data-shape="pill"] {');
    });

    it('lets subclasses inherit variants and override single cases', async () => {
        const out = await css(BUTTON + '\nclass Big extends Button { variants { size { lg { padding: 16px; } } } }');
        expect(out).toContain('.big[data-size="lg"] {\n  padding: 16px;\n}');
        expect(out).toContain('.big[data-size="sm"] {\n  padding: 2px;\n}');
    });

    it('requires a case for every option', async () => {
        expect(messages(await compile('class B { variants { s: "a" | "b" { a { } } } }')))
            .toEqual(['Variant "s" needs a case for every option: missing "b". Add "b { }".']);
    });

    it('reports unknown cases and invalid defaults', async () => {
        expect(messages(await compile('class B { variants { s: "small" | "large" = "large" { small { } large { } larg { } } } }')))
            .toEqual(['Variant "s" has no option "larg". Did you mean "large"?']);
        expect(messages(await compile('class B { variants { s: "a" | "b" = "c" { a { } b { } } } }')))
            .toEqual(['Default "c" is not an option of variant "s".']);
    });

    it('writes .d.ts types', async () => {
        const result = await compile(BUTTON + PALETTE);
        expect(result.dts).toContain('export type Size = "sm" | "md" | "lg";');
        expect(result.dts).toContain('export type ClassName = "button";');
        expect(result.dts).toContain('export type PaletteTheme = "light" | "dark";');
        expect(result.dts).toContain('export interface ButtonData {\n  "data-size"?: Size;\n  "data-shape"?: "rounded" | "pill";\n}');
    });
});
