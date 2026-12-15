import { describe, expect, it } from 'vitest';
import { allMessages, compile, css, diag, messages } from './helpers.js';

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

describe('states and nesting', () => {
    it('composes selectors from the CST, keeping whitespace meaningful', async () => {
        const out = await css('class B { & .d { color: red; } &.c { color: blue; } & > .icon { color: green; } }');
        expect(out).toContain('.b .d {');
        expect(out).toContain('.b.c {');
        expect(out).toContain('.b > .icon {');
    });

    it('composes comma lists as a cross product and flattens', async () => {
        const out = await css('class B { &:hover, &:focus { & .x, & .y { color: red; } } }');
        expect(out).toContain('.b:hover .x, .b:hover .y, .b:focus .x, .b:focus .y {\n  color: red;\n}');
    });

    it('merges bodies through inheritance by selector', async () => {
        const out = await css('class A { &:hover { color: red; background: blue; } } class B extends A { &:hover { color: green; } }');
        expect(out).toContain('.b:hover {\n  color: green;\n  background: blue;\n}');
    });

    it('checks pseudo names and colons', async () => {
        expect(messages(await compile('class B { &::hover { color: red; } }'))).toEqual(['"hover" is a pseudo-class: write ":hover" with one colon.']);
        expect(messages(await compile('class B { &:selection { color: red; } }'))).toEqual(['"selection" is a pseudo-element: write "::selection" with two colons.']);
        expect(messages(await compile('class B { &:hovr { color: red; } }'))).toEqual(['Unknown pseudo-class ":hovr". Did you mean ":hover"?']);
    });

    it('accepts legacy pseudo-elements, vendor prefixes and pseudo names inside quotes or brackets', async () => {
        const result = await compile('class B { &:before { content: ""; } &::-webkit-scrollbar { width: 4px; } &[title=":foo"] { color: red; } &:not([data-x]) { color: red; } }');
        expect(diag(result)).toEqual([]);
    });

    it('warns when ::before has no content in the class chain', async () => {
        expect(messages(await compile('class B { &::before { color: red; } }')))
            .toEqual(['"::before" has no "content" in "B", so it won\'t show. Add content: "";']);
        expect(diag(await compile('class A { &::before { content: ""; } } class B extends A { &::before { color: red; } }'))).toEqual([]);
        expect(diag(await compile('class B { &::before { content: ""; } &:hover::before { color: red; } }'))).toEqual([]);
    });
});

describe('media', () => {
    it('prints plain rules first, then one block per query, and keeps nested media nested', async () => {
        const out = await css(`tokens Bp { md: length = 768px; }
class B {
  @media (width >= Bp.md) { color: red; &:hover { color: blue; } @media (hover: hover) { color: green; } }
  color: black;
  @media (width >= Bp.md) { background: white; }
}`);
        expect(out).toBe(`.b {
  color: black;
}

@media (width >= 768px) {
  .b {
    color: red;
    background: white;
  }

  .b:hover {
    color: blue;
  }

  @media (hover: hover) {
    .b {
      color: green;
    }
  }
}
`);
    });

    it('checks features, values and operators', async () => {
        const check = async (q: string) => messages(await compile(`tokens T { t: time = 1s; } class B { @media ${q} { color: red; } }`));
        expect(await check('(widht >= 1px)')).toEqual(['Unknown media feature "widht". Did you mean "width"?']);
        expect(await check('(min-width: T.t)')).toEqual(['min-width needs a length, but T.t is a time.']);
        expect(await check('(min-hover: hover)')).toEqual(['"min-hover" is not allowed: "hover" is not a range feature. Use "(hover: …)".']);
        expect(await check('(hover >= hover)')).toEqual(['"hover" can\'t use ">=": it is not a range feature. Write "(hover: hover)".']);
        expect(await check('(min-width)')).toEqual(['"min-width" needs a value, like "(min-width: 600px)".']);
        expect(await check('(prefers-reduced-motion: reduc)')).toEqual(['Unknown value "reduc" for "prefers-reduced-motion". Did you mean "reduce"?']);
        expect(await check('scren')).toEqual(['Unknown media type "scren". Did you mean "screen"?']);
    });

    it('accepts valid queries', async () => {
        for (const q of ['screen and (min-width: 400px), print', 'not print', '(orientation: landscape)', '(aspect-ratio: 16/9)', '(resolution >= 2dppx)', '(width >= 1px) and (height <= 2px)', 'only screen']) {
            expect(diag(await compile(`class B { @media ${q} { color: red; } }`)), q).toEqual([]);
        }
    });

    it('rejects CSS variables in media queries', async () => {
        expect(messages(await compile('interface P { w: length; } theme T implements P { w = 1px; } class B { @media (width >= P.w) { color: red; } }')))
            .toEqual(['Media queries can\'t use CSS variables, so "P.w" won\'t work here. Use a token.']);
    });
});

describe('token recommendations', () => {
    const TOKENS = `
tokens Space { sm: length = 4px; md: length = 8px; }
interface Palette { text: color; }
default theme Light implements Palette { text = #111; }
`;
    const lint = async (decls: string) => {
        const result = await compile(TOKENS + `class A { ${decls} }`);
        expect(result.errors).toEqual([]);
        expect(result.css).toBeDefined();
        return allMessages(result);
    };

    it('names tokens with the exact value', async () => {
        expect(await lint('padding: 4px 8px;')).toEqual(['Hard-coded spacing "4px 8px" in padding. Use a token: Space.sm is 4px, Space.md is 8px.']);
        expect(await lint('color: #111;')).toEqual(['Hard-coded color "#111" in color. Use a token: Palette.text is #111.']);
    });

    it('suggests a token type otherwise', async () => {
        expect(await lint('gap: 12px;')).toEqual(['Hard-coded spacing "12px" in gap. Consider a length token.']);
        expect(await lint('transition: color 150ms;')).toEqual(['Hard-coded motion "150ms" in transition. Consider a time token.']);
        expect(await lint('border-radius: 3px;')).toEqual(['Hard-coded radius "3px" in border-radius. Consider a length token.']);
        expect(await lint('font-weight: 600;')).toEqual(['Hard-coded typography "600" in font-weight. Consider a number token.']);
        expect(await lint('z-index: 3;')).toEqual(['Hard-coded depth "3" in z-index. Consider a number token.']);
    });

    it('covers named colors and color functions in any property', async () => {
        expect(await lint('border: 1px solid tomato;')).toEqual(['Hard-coded color "tomato" in border. Consider a color token.']);
        expect(await lint('outline-color: rgb(0 0 0 / 50%);')).toEqual(['Hard-coded color "rgb(0 0 0 / 50%)" in outline-color. Consider a color token.']);
    });

    it('gives one depth warning for shadows, without a color warning', async () => {
        expect(await lint('box-shadow: 0 1px 2px red;')).toEqual(['Hard-coded depth "0 1px 2px red" in box-shadow. Consider a token.']);
    });

    it('never warns for neutral values', async () => {
        expect(await lint('margin: 0 auto; padding: 0; width: 50%; color: transparent; background: currentColor; font-family: system-ui, sans-serif; grid-template-columns: 1fr 2fr; display: none; font-weight: bold; line-height: normal; color: inherit;')).toEqual([]);
    });

    it('never warns inside tokens and themes, or for token references', async () => {
        expect(await lint('padding: Space.sm; color: Palette.text; margin: Space.md * 2;')).toEqual([]);
    });
});
