import { describe, expect, it } from 'vitest';
import { allMessages, compile, css, diag, messages } from './helpers.js';
import { compileString } from '../out/index.js';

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

    it('gives a whole group one type, which members can override', async () => {
        const src = `
tokens Space: length { sm = 4px; lg = Space.sm * 4; }
tokens Motion: time { fast = 120ms; ease: string = "ease-out"; }
class A { padding: Space.sm Space.lg; transition: color Motion.fast; }`;
        expect(allMessages(await compile(src))).toEqual([]);
        expect(await css(src)).toContain('.a {\n  padding: 4px 16px;\n  transition: color 120ms;\n}');
        expect(messages(await compile('tokens Space: length { sm = red; }'))).toEqual(['Token "Space.sm" is a length, but "red" is not a length.']);
        expect(messages(await compile('tokens Space: length { sm = 4px; } class A { color: Space.sm; }'))).toEqual(['Type mismatch in "color": Space.sm is a length.']);
    });

    it('asks for a type when neither the token nor its group has one', async () => {
        expect(messages(await compile('tokens Brand { main = #f00; }'))).toEqual([
            'Token "Brand.main" needs a type: write "main: color = …;", or give the whole group one: "tokens Brand: color { … }".'
        ]);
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

    it('hints at "function" when a declaration uses "fn"', async () => {
        expect(diag(await compile('fn rem(px: number): length => px / 16 * 1rem;'))).toEqual([
            '1:1 error Functions are declared with "function": write "function rem(…)".'
        ]);
    });

    it('hints at the token syntax for the old order', async () => {
        const result = await compile('tokens T {\n  color primary = red;\n}');
        expect(diag(result)).toEqual(['2:9 error The type goes after the name: write "primary: color = …;".']);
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

describe('container and feature queries', () => {
    const SHELL = 'tokens Bp: length { md = 400px; }\nclass Shell { container: card / inline-size; }\n';

    it('compiles @container and @supports, nested in @media too', async () => {
        const out = await css(SHELL + `class Card {
  display: block;
  @container card (width >= Bp.md) { display: flex; }
  @supports (display: grid-lanes) { display: grid-lanes; }
  @media (width >= Bp.md) { @container (orientation: landscape) { display: grid; } }
}`);
        expect(out).toContain('@container card (width >= 400px) {\n  .card {\n    display: flex;\n  }\n}');
        expect(out).toContain('@supports (display: grid-lanes) {\n  .card {\n    display: grid-lanes;\n  }\n}');
        expect(out).toContain('@media (width >= 400px) {\n  @container (orientation: landscape) {\n    .card {\n      display: grid;\n    }\n  }\n}');
    });

    it('checks container names and features', async () => {
        expect(messages(await compile(SHELL + 'class A { @container crad (widht > 1px) { display: flex; } }'))).toEqual([
            'No class declares the container "crad". Did you mean "card"?',
            'Unknown container feature "widht". Did you mean "width"?'
        ]);
        expect(messages(await compile('class A { @container side (width > 1px) { display: flex; } }')))
            .toEqual(['No class declares the container "side". Declare it in a class with "container: side / inline-size;".']);
        expect(messages(await compile('class A { container-name: side; @container side (width > 1px) { display: flex; } }'))).toEqual([]);
    });

    it('checks the shape of @supports but not the features it tests', async () => {
        expect(messages(await compile('class A { @supports (display) { display: grid; } }')))
            .toEqual(['"(display)" needs a value in @supports: write "(display: …)".']);
        expect(messages(await compile('class A { @supports (display: grid) or (gap: 1px) and (x: y) { display: grid; } }')))
            .toEqual(['Invalid @supports condition "(display: grid) or (gap: 1px) and (x: y)": don\'t mix "and" and "or" without parentheses.']);
        expect(messages(await compile('class A { @supports not (anchor-name: --a) { color: redd; } }'))).toEqual(['Invalid value "redd" for "color".']);
    });

    it('explains unsupported at-rules and top-level selectors', async () => {
        expect(messages(await compile('@counter-style thumbs { }'))).toEqual(['"@counter-style" is not supported yet. Keep it in a plain CSS file next to the TSS output.']);
        expect(messages(await compile('body { margin: 0; }'))).toEqual([
            'Unexpected "body". Styles for elements go in a global block: global { body { … } }.'
        ]);
        expect(messages(await compile('@media (width > 1px) { }'))).toEqual(['"@media" goes inside a class: class Card { @media … { … } }.']);
    });
});

describe('layout checks', () => {
    const warnings = async (src: string) => (await compile(src)).diagnostics
        .filter(d => d.severity === 'warning' && !d.message.startsWith('Hard-coded')).map(d => d.message);

    it('warns about declarations the display values make useless', async () => {
        expect(await warnings('class A { display: block; gap: 1rem; flex-wrap: wrap; grid-template-columns: 1fr; vertical-align: middle; }')).toEqual([
            'gap has no effect: "A" is never a flex or grid container (it has display: block). Use display: flex or grid, or remove gap.',
            'flex-wrap has no effect: "A" is never a flex container (it has display: block).',
            'grid-template-columns has no effect: "A" is never a grid container (it has display: block).',
            'vertical-align has no effect: "A" has display: block, and it only applies to inline boxes and table cells.'
        ]);
        expect(await warnings('class B { display: inline; width: 10rem; }'))
            .toEqual(['width has no effect: "B" has display: inline. Use inline-block to give it a size.']);
    });

    it('considers every display of the class, and skips classes without one', async () => {
        expect(await warnings('class C { display: block; gap: 1rem; @media (width > 1px) { display: grid; } }')).toEqual([]);
        expect(await warnings('class D { gap: 1rem; flex-wrap: wrap; }')).toEqual([]);
        expect(await warnings('class E { display: block; column-gap: 1rem; columns: 2; }')).toEqual([]);
        expect(await warnings('class F { display: none; gap: 1rem; }')).toEqual([]);
    });

    it('reports inherited and mixin declarations once, where they are written', async () => {
        expect(await warnings('class A { display: block; gap: 1rem; } class G extends A { color: red; }'))
            .toEqual(['gap has no effect: "A" is never a flex or grid container (it has display: block). Use display: flex or grid, or remove gap.']);
        const result = await compile('mixin m { gap: 1rem; } class H { display: block; use m; }');
        expect(result.warnings.filter(w => !w.message.startsWith('Hard-coded')).map(w => `${w.line}:${w.column}`)).toEqual(['1:50']);
    });
});

describe('layout library', () => {
    it('provides layout mixins in every file', async () => {
        const out = await css('class Column { use stack(2rem); } class Cards { use autoGrid(12rem); }');
        expect(out).toContain('.column {\n  display: flex;\n  flex-direction: column;\n  gap: 2rem;\n}');
        expect(out).toContain('grid-template-columns: repeat(auto-fill, minmax(min(12rem, 100%), 1fr));');
    });

    it('falls back from grid lanes to columns in masonry', async () => {
        const out = await css('class Gallery { use masonry(4); }');
        expect(out).toContain('.gallery {\n  columns: 4;\n  column-gap: 1rem;\n}');
        expect(out).toContain('@supports (display: grid-lanes) {\n  .gallery {\n    display: grid-lanes;');
    });

    it('lets a mixin in the file take precedence, and checks arguments', async () => {
        expect(await css('mixin stack { display: grid; } class A { use stack; }')).toContain('.a {\n  display: grid;\n}');
        expect(messages(await compile('class B { use clusterr; use cluster(red); use cluster(1rem, "middle"); }'))).toEqual([
            'Unknown mixin "clusterr". Did you mean "cluster"?',
            'Argument "space" of cluster() must be a length, but got "red".',
            'Argument "justify" of cluster() must be "start" | "center" | "end" | "space-between", but got "middle".'
        ]);
    });

    it('compiles cleanly on its own', async () => {
        const { BUILTIN_SOURCE } = await import('../out/language/builtins.js');
        expect((await compile(BUILTIN_SOURCE)).diagnostics).toEqual([]);
    });
});

describe('fields', () => {
    const PROGRESS = `class Progress {
  fields { value: percentage = 0%; speed: time; }
  width: value;
  transition: width speed;
}
`;

    it('compiles fields to custom properties with their defaults as fallbacks', async () => {
        const out = await css(PROGRESS + 'class Big extends Progress { height: 2rem; }');
        expect(out).toContain('.progress {\n  width: var(--progress-value, 0%);\n  transition: width var(--progress-speed);\n}');
        expect(out).toContain('.big {\n  width: var(--progress-value, 0%);');
    });

    it('types fields for style objects in the .d.ts', async () => {
        const { dts } = await compile(PROGRESS);
        expect(dts).toContain('export interface ProgressStyle {\n  "--progress-value"?: `${number}%`;\n  "--progress-speed"?: `${number}ms` | `${number}s`;\n}');
    });

    it('checks field types, defaults, duplicates and placement', async () => {
        expect(messages(await compile(`class A {
  fields { value: percentage = red; value: length; }
  color: value;
  &:hover { fields { x: length; } }
}`))).toEqual([
            'The default of field "value" must be a percentage, but "red" is not.',
            'Duplicate field "value" in "A": it is already defined on line 2.',
            'Type mismatch in "color": value is a percentage (a field of "A").',
            'Fields must be written directly in the class body.'
        ]);
    });
});

describe('dark themes', () => {
    const PALETTE = 'interface P { bg: color; }\n';

    it('also applies a dark theme when the system prefers dark and no theme is chosen', async () => {
        const out = await css(PALETTE + 'default theme Light implements P { bg = white; }\ndark theme Dark implements P { bg = black; }');
        expect(out).toContain('[data-theme="dark"] {\n  --p-bg: black;\n}');
        expect(out).toContain('@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]) {\n    --p-bg: black;\n  }\n}');
    });

    it('keeps "dark" usable as a CSS value', async () => {
        expect(await css('class A { color-scheme: light dark; }')).toContain('color-scheme: light dark;');
    });

    it('rejects a dark default and two dark themes', async () => {
        expect(messages(await compile(PALETTE + 'dark theme Dark implements P { bg = black; }\ntheme Light implements P { bg = white; }')))
            .toEqual(['Theme "Dark" is the default for "P", so "dark" has no effect. Make another theme the default.']);
        expect(messages(await compile(PALETTE + 'default theme L implements P { bg = white; }\ndark theme D implements P { bg = black; }\ndark theme E implements P { bg = #222; }')))
            .toEqual(['Only one theme can be the dark theme for "P", but "D" already is.']);
    });
});

describe('contracts', () => {
    const SURFACE = PALETTE + `
tokens Space { sm: length = 4px; md: length = 8px; }
interface Surface { background: Palette; padding: Space; border-radius: length; }
`;
    it('requires a token from the group, not only keywords', async () => {
        const src = `
interface Palette { surface: color; border: color; }
default theme Light implements Palette { surface = white; border = #ddd; }
interface Surface { background: Palette; border-color: Palette; }
`;
        expect(messages(await compile(src + 'class Card implements Surface { background: white; border-color: Palette.border; }')))
            .toEqual(['background must use tokens from "Palette", not "white".']);
        expect(messages(await compile(src + 'class Card implements Surface { background: Palette.surface; border-color: currentColor Palette.border; }'))).toEqual([]);
    });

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

describe('let and expressions', () => {
    it('evaluates typed and inferred lets, indexes and lists', async () => {
        const out = await css('let scale: length[] = [4px, 8px, 16px]; let fonts = ["Inter", system-ui, sans-serif]; class A { padding: scale[1] scale[2]; font-family: fonts; }');
        expect(out).toContain('padding: 8px 16px;');
        expect(out).toContain('font-family: "Inter", system-ui, sans-serif;');
    });

    it('does math in parentheses, where / divides', async () => {
        const out = await css('tokens S { md: length = 8px; } class A { padding: (S.md / 2) (S.md * 3 - 4px); font: 16px/1.5 serif; }');
        expect(out).toContain('padding: 4px 20px;');
        expect(out).toContain('font: 16px/1.5 serif;');
    });

    it('uses calc() for mixed units and CSS variables', async () => {
        const out = await css('interface P { w: length; } theme T implements P { w = 1px; } class A { width: (100% - 2rem); height: (P.w * 2); }');
        expect(out).toContain('width: calc(100% - 2rem);');
        expect(out).toContain('height: calc(var(--p-w) * 2);');
    });

    it('reports arithmetic errors', async () => {
        expect(messages(await compile('class A { width: (2px + 3); }'))).toEqual(['Cannot add "2px" and "3": give the plain number a unit.']);
        expect(messages(await compile('class A { width: (2px / 0); }'))).toEqual(['Division by zero in "2px / 0".']);
        expect(messages(await compile('let s = [1px]; class A { width: s[3]; }'))).toEqual(['Index 3 is out of range: "s" has 1 item (0 to 0).']);
        expect(messages(await compile('let x: length = 2s;'))).toEqual(['"x" is declared as length, but its value is "2s".']);
    });

    it('looks names up as env, let, token group, then keyword', async () => {
        const out = await css('let display = grid; class A { display: display; float: left; }');
        expect(out).toContain('display: grid;');
        expect(out).toContain('float: left;');
    });
});

describe('functions', () => {
    const FNS = `
function rem(px: number): length => (px / 16) * 1rem;
function pick(n: number, d: length = 4px): length => if n > 2 { 8px } else if n == 1 { 2px } else { d };
function half(x: length): length => x / 2px;
`;
    it('calls functions in values and expressions', async () => {
        const out = await css(FNS + 'let big = rem(32); class A { font-size: rem(24); margin: pick(3) pick(1) pick(0) pick(0, 1px); padding: big; }');
        expect(out).toContain('font-size: 1.5rem;');
        expect(out).toContain('margin: 8px 2px 4px 1px;');
        expect(out).toContain('padding: 2rem;');
    });

    it('checks arity, parameter types and return types', async () => {
        expect(messages(await compile(FNS + 'class A { margin: pick(1, 2px, 3); }'))).toEqual(['pick() takes at most 2 arguments, but got 3.']);
        expect(messages(await compile(FNS + 'class A { margin: pick(); }'))).toEqual(['pick() needs at least 1 argument, but got 0.']);
        expect(messages(await compile(FNS + 'class A { font-size: rem(24px); }'))).toEqual(['Argument "px" of rem() must be a number, but got "24px".']);
        expect(messages(await compile(FNS + 'class A { width: half(8px); }'))).toEqual(['half() must return a length, but returned "4".']);
    });

    it('checks bodies once with sample values', async () => {
        expect(messages(await compile('function f(x: length): length => x * 2px;'))).toEqual(['Cannot multiply px by px: one side must be a plain number. (checked with x = 1px)']);
    });

    it('rejects recursion', async () => {
        expect(messages(await compile('function f(n: number): number => g(n); function g(n: number): number => f(n);')))
            .toEqual(['Function "f" calls itself: f → g → f. Recursion is not supported.']);
    });
});

describe('mixins', () => {
    const CENTER = 'mixin center(direction: "row" | "column" = "row") { display: flex; flex-direction: direction; &:hover { opacity: 0.5; } }\n';
    it('applies in source order, with union parameters as keywords', async () => {
        const out = await css(CENTER + 'class A { display: block; use center("column"); display: grid; }');
        expect(out).toContain('.a {\n  display: grid;\n  flex-direction: column;\n}');
        expect(out).toContain('.a:hover {\n  opacity: 0.5;\n}');
    });

    it('uses defaults', async () => {
        expect(await css(CENTER + 'class A { use center; }')).toContain('flex-direction: row;');
    });

    it('reports problems inside a mixin at the use', async () => {
        const result = await compile('mixin pad(s: length) { padding: s; margin: 12pxx; }\nclass A {\n  use pad(4px);\n}');
        expect(diag(result)).toEqual(['3:3 error In pad(): Invalid value "12pxx" for "margin".']);
    });

    it('detects mixin cycles', async () => {
        expect(messages(await compile('mixin a { use b; } mixin b { use a; } class X { use a; }'))).toEqual(['Mixin "a" uses itself: a → b → a.']);
    });

    it('checks mixin arguments', async () => {
        expect(messages(await compile(CENTER + 'class A { use center("diagonal"); }')))
            .toEqual(['Argument "direction" of center() must be "row" | "column", but got "diagonal".']);
    });
});

describe('loops', () => {
    const SPACE = 'tokens Space { sm: length = 4px; md: length = 8px; }\n';
    it('loops over token groups, lists and ranges', async () => {
        const out = await css(SPACE + `let scale = [1px, 2px];
for (name, size) in Space { class \`p-\${name}\` { padding: size; } }
for (i, x) in scale { class \`b-\${i}\` { border-width: x; } }
for x in scale { class \`w-\${x}\` { width: x; } }
for i in 1..=2 { class \`o-\${i}\` { order: i; } }
for i in 0..2 { class \`z-\${i}\` { z-index: i; } }`);
        for (const s of ['.p-sm {\n  padding: 4px;', '.p-md {\n  padding: 8px;', '.b-1 {\n  border-width: 2px;', '.w-2px {', '.o-1 {', '.o-2 {', '.z-0 {', '.z-1 {']) {
            expect(out).toContain(s);
        }
        expect(out).not.toContain('.o-3');
        expect(out).not.toContain('.z-2');
    });

    it('supports nested loops, extends, states, media and variants in generated classes', async () => {
        const out = await css(`class Base { display: block; }
for i in 1..=2 { for j in 1..=2 { class \`g-\${i}-\${j}\` extends Base {
  order: (i * 10 + j);
  &:hover { opacity: 0.5; }
  @media (width >= 100px) { order: i; }
  variants { tone: "a" | "b" = "a" { a { } b { opacity: 0.5; } } }
} } }`);
        expect(out).toContain('/* extends Base */\n.g-2-1 {\n  display: block;\n  order: 21;\n}');
        expect(out).toContain('.g-1-2:hover {');
        expect(out).toContain('.g-1-1[data-tone="b"] {');
        expect(out).toContain('@media (width >= 100px) {\n  .g-2-2 {\n    order: 2;');
    });

    it('validates generated classes with real values, once per line', async () => {
        const result = await compile(SPACE + 'for (name, size) in Space {\n  class `p-${name}` { height: size * 2px; }\n}');
        expect(diag(result)).toEqual(['3:36 error Cannot multiply px by px: one side must be a plain number. (when name = sm, size = 4px, and 1 more)']);
    });

    it('needs template names and unique generated names', async () => {
        expect(messages(await compile('for i in 1..=2 { class Fixed { order: i; } }')))
            .toEqual(['Classes inside a loop need a template name like `Fixed-${i}`, or every iteration would create the same class. (when i = 1, and 1 more)']);
        expect(messages(await compile('class PSm { order: 1; } for i in [sm] { class `p-${i}` { order: 1; } }')))
            .toEqual(['Generated class "p-sm" has the same CSS name as class "PSm". (when i = sm)']);
        expect(messages(await compile('for i in 1..=2 { class `x` { order: i; } }'))).toEqual(['Class name "x" is generated more than once. (when i = 2)']);
    });

    it('limits loops and ranges', async () => {
        expect(messages(await compile('for i in 0..1.5 { class `z-${i}` { order: i; } }'))).toEqual(['Ranges need whole numbers, but got "1.5".']);
        expect(messages(await compile('for i in 0..1001 { class `z-${i}` { order: i; } }'))).toEqual(['This loop would run 1001 times; the limit is 1000.']);
    });

    it('does not support implements on generated classes yet', async () => {
        expect(messages(await compile('interface I { order: number; } for i in 1..=1 { class `z-${i}` implements I { order: i; } }')))
            .toEqual(['Generated classes can\'t use "implements" yet. (when i = 1)']);
    });

    it('does not count loop variables, parameters and lets as hard-coded', async () => {
        const result = await compile('let gap = 4px; mixin m(s: length) { padding: s; } for (i, x) in [1px] { class `a-${i}` { margin: x; gap: gap; use m(x); } }');
        expect(allMessages(result)).toEqual([]);
    });
});

describe('imports', () => {
    const FILES: Record<string, string> = {
        'tokens.tss': `tokens Space: length { sm = 8px; md = 16px; }
interface Palette { bg: color; }
default theme Light implements Palette { bg = #fff; }
mixin padded(space: length = Space.md) { padding: space; }`,
        'base.tss': 'import "tokens.tss";\nclass Base { margin: Space.sm; }',
        'other.tss': 'tokens Space: length { lg = 32px; }',
        'broken.tss': 'class Broken { colour: red; }',
        'a.tss': 'import "b.tss";',
        'b.tss': 'import "a.tss";'
    };
    const files = (extra: Record<string, string> = {}) => ({ ...FILES, ...extra });
    const build = (source: string, extra?: Record<string, string>) => {
        const all = files(extra);
        return compileString(source, '/project/main.tss', { readFile: path => all[path.replace(/^.*[\\/]/, '')] });
    };

    it('shares tokens, themes and mixins, and outputs imported CSS once, first', async () => {
        const result = await build('import "tokens.tss";\nimport "base.tss";\nclass Card extends Base { use padded; background: Palette.bg; }');
        expect(diag(result)).toEqual([]);
        expect(result.css).toBe(`:root, [data-theme="light"] {
  --palette-bg: #fff;
}

.base {
  margin: 8px;
}

/* extends Base */
.card {
  margin: 8px;
  padding: 16px;
  background: var(--palette-bg);
}
`);
        expect(result.dts).toContain('export type ClassName = "base" | "card";');
    });

    it('recommends imported tokens', async () => {
        const result = await build('import "tokens.tss";\nclass A { padding: 16px; }');
        expect(allMessages(result)).toEqual(['Hard-coded spacing "16px" in padding. Use a token: Space.md is 16px.']);
    });

    it('sees only what a file imports', async () => {
        expect(messages(await build('class A { padding: Space.sm; }'))).toEqual(['Unknown token "Space.sm".']);
    });

    it('reports missing files, wrong extensions and repeats', async () => {
        expect(diag(await build('import "token.tss";\nimport "tokens.css";\nimport "base.tss";\nimport "base.tss";'))).toEqual([
            `1:8 error Can't find "token.tss" next to this file. Did you mean "tokens.tss"?`,
            '2:8 error Imports name a .tss file: write "import "tokens.tss";".',
            '4:8 error "base.tss" is already imported on line 3.'
        ]);
    });

    it('reports import cycles', async () => {
        const result = await build('import "a.tss";');
        expect(result.diagnostics.map(d => `${d.file?.replace(/^.*[\\/]/, '') ?? 'main.tss'} ${d.message}`)).toEqual([
            'a.tss Import cycle: a.tss → b.tss → a.tss. Move what these files share into a file that imports neither.',
            'b.tss Import cycle: b.tss → a.tss → b.tss. Move what these files share into a file that imports neither.'
        ]);
    });

    it('reports names declared twice across files', async () => {
        expect(messages(await build('import "tokens.tss";\ntokens Space: length { xl = 64px; }'))).toEqual([
            '"Space" is already declared in "tokens.tss", which this file imports. Rename one of them.'
        ]);
        expect(messages(await build('import "tokens.tss";\nimport "other.tss";'))).toEqual([
            '"Space" is declared in both "tokens.tss" and "other.tss". Rename one of them.'
        ]);
    });

    it('reports the errors of imported files with their file, and outputs nothing', async () => {
        const result = await build('import "broken.tss";\nclass A { color: red; }');
        expect(result.errors.map(d => [d.file, d.line, d.column, d.message])).toEqual([
            ['/project/broken.tss', 1, 16, 'Unknown CSS property "colour". Did you mean "color"?']
        ]);
        expect(result.css).toBeUndefined();
    });

    it('asks for imports at the top of the file', async () => {
        expect(messages(await build('class A { color: red; }\nimport "tokens.tss";'))).toEqual(['Imports go at the top of the file, before everything else.']);
    });
});

describe('global rules', () => {
    it('compiles element styles after the themes and before the classes', async () => {
        const out = await css(`interface P { fg: color; }
theme Light implements P { fg = #111; }
class Card { padding: 4px; }
global {
  *, *::before { box-sizing: border-box; }
  body { margin: 0; color: P.fg; @media (width >= 800px) { margin: 8px; } }
  a { &:hover { text-decoration: underline; } }
}`);
        expect(out).toBe(`:root, [data-theme="light"] {
  --p-fg: #111;
}

*, *::before {
  box-sizing: border-box;
}

body {
  margin: 0;
  color: var(--p-fg);
}

@media (width >= 800px) {
  body {
    margin: 8px;
  }
}

a:hover {
  text-decoration: underline;
}

.card {
  padding: 4px;
}
`);
    });

    it('checks declarations, selectors and mixins like in classes', async () => {
        expect(messages(await compile('global { body { colour: red; } a:hovr { color: red; } }'))).toEqual([
            'Unknown CSS property "colour". Did you mean "color"?',
            'Unknown pseudo-class ":hovr". Did you mean ":hover"?'
        ]);
        expect(await css('global { body { use stack(8px); } }')).toContain('body {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}');
    });

    it('keeps classes in classes, and "&" in nested rules', async () => {
        expect(messages(await compile('class Card { padding: 4px; }\nglobal { main .card { margin: 0; } }'))).toEqual([
            '".card" is the class "Card": style it in the class, so its checks and types apply.'
        ]);
        expect(messages(await compile('global { &:hover { margin: 0; } }'))).toEqual([
            '"&" stands for the class in a nested rule, and a global rule has none: write the selector in full, like ":hover".'
        ]);
        expect(messages(await compile('global { body { variants { size: "a" { a { } } } } }'))).toEqual([
            'Variants belong to a class: global rules can\'t have them.'
        ]);
    });

    it('lets plain class names that are not TSS classes through', async () => {
        expect(await css('global { .prose p { margin: 0; } }')).toContain('.prose p {\n  margin: 0;\n}');
    });
});

describe('keyframes and font faces', () => {
    it('compiles @font-face first and @keyframes before the classes', async () => {
        const out = await css(`tokens Motion: time { slow = 600ms; }
class Card { animation: fadeIn Motion.slow ease-out both; }
@keyframes fadeIn {
  from { opacity: 0; }
  50%, 75% { opacity: 0.8; }
  to { opacity: 1; }
}
@font-face {
  font-family: "Inter";
  src: url("/fonts/inter.woff2") format("woff2");
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131;
}`);
        expect(out).toBe(`@font-face {
  font-family: "Inter";
  src: url("/fonts/inter.woff2") format("woff2");
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  50%, 75% {
    opacity: 0.8;
  }
  to {
    opacity: 1;
  }
}

.card {
  animation: fadeIn 600ms ease-out both;
}
`);
    });

    it('checks keyframe stops and declarations', async () => {
        expect(messages(await compile('@keyframes a { 50 { opacity: 1; } 120% { opacity: 1; } to { opacity: 1 !important; colour: red; } }'))).toEqual([
            'Keyframe "50" must be "from", "to" or a percentage like 50%.',
            'Keyframe "120%" must be between 0% and 100%.',
            '"!important" is ignored in keyframes: remove it.',
            'Unknown CSS property "colour". Did you mean "color"?'
        ]);
    });

    it('warns about animation names that no @keyframes declares', async () => {
        expect(messages(await compile('@keyframes fadeIn { to { opacity: 1; } }\nclass A { animation: fadeIm 1s infinite; }\nclass B { animation-name: spin; }'))).toEqual([
            'Unknown animation "fadeIm". Did you mean "fadeIn"?',
            'Unknown animation "spin": declare it with "@keyframes spin { from { … } to { … } }".'
        ]);
    });

    it('checks @font-face descriptors', async () => {
        expect(messages(await compile('@font-face { font-family: "A"; src: url("a.woff2"); font-wieght: bold; font-display: fast; }'))).toEqual([
            'Unknown @font-face descriptor "font-wieght". Did you mean "font-weight"?',
            'Invalid value "fast" for "font-display" in @font-face.'
        ]);
        expect(messages(await compile('@font-face { font-display: swap; }'))).toEqual([
            '@font-face needs a "font-family": the name that font-family declarations use, like font-family: "Inter";.',
            '@font-face needs a "src": where the font file is, like src: url("/fonts/inter.woff2") format("woff2");.'
        ]);
    });
});

describe('cascade layers', () => {
    it('outputs the order first and one block per layer', async () => {
        const out = await css(`@layer reset, components;
@layer components {
  class Button { margin: 0; }
}
class Loose { margin: 1px; }
@layer reset {
  global { body { margin: 0; } }
}
@layer components {
  class Card extends Button { padding: 0; }
}`);
        expect(out).toBe(`@layer reset, components;

@layer reset {
  body {
    margin: 0;
  }
}

@layer components {
  .button {
    margin: 0;
  }

  /* extends Button */
  .card {
    margin: 0;
    padding: 0;
  }
}

.loose {
  margin: 1px;
}
`);
    });

    it('asks for the layer order, once, with every layer', async () => {
        expect(messages(await compile('@layer components { class A { margin: 0; } }'))).toEqual([
            'Declare the order of the layers first, at the top of the file: "@layer components;". Later layers win over earlier ones.'
        ]);
        expect(messages(await compile('@layer base, components, base;\n@layer base;\n@layer componets { class A { margin: 0; } }'))).toEqual([
            'Layer "base" is listed twice in the layer order.',
            'The layer order is already declared on line 1: declare it once, with every layer.',
            'Layer "componets" is not in the layer order "@layer base, components, base;". Did you mean "components"?'
        ]);
    });

    it('works across imported files', async () => {
        const files: Record<string, string> = {
            'layers.tss': '@layer base, components;',
            'base.tss': 'import "layers.tss";\n@layer base { class Box { margin: 0; } }'
        };
        const result = await compileString('import "base.tss";\n@layer components { class Card extends Box { padding: 0; } }', '/p/main.tss', {
            readFile: path => files[path.replace(/^.*[\\/]/, '')]
        });
        expect(diag(result)).toEqual([]);
        expect(result.css).toContain('@layer base, components;\n\n@layer base {\n  .box {');
        expect(result.css).toContain('@layer components {\n  /* extends Box */\n  .card {');
    });
});
