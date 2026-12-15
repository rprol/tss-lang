/**
 * The TextMate grammar: every example ends with all blocks closed, has no
 * `invalid` scopes, and key tokens get the right scopes.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import vsctm from 'vscode-textmate';
import oniguruma from 'vscode-oniguruma';
// @ts-expect-error: a plain JavaScript script without types
import { grammar as textmateGrammar } from '../scripts/textmate-grammar.mjs';

const require = createRequire(import.meta.url);
const GRAMMAR = 'editors/vscode/syntaxes/tss.tmLanguage.json';

let grammar: vsctm.IGrammar;

beforeAll(async () => {
    const wasm = readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
    await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    const registry = new vsctm.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: (patterns: string[]) => new oniguruma.OnigScanner(patterns),
            createOnigString: (s: string) => new oniguruma.OnigString(s)
        }),
        loadGrammar: async scope => (scope === 'source.tss' ? vsctm.parseRawGrammar(readFileSync(GRAMMAR, 'utf8'), GRAMMAR) : null)
    });
    grammar = (await registry.loadGrammar('source.tss'))!;
});

interface Token {
    text: string;
    scopes: string[];
    line: number;
}

function tokenize(source: string): { tokens: Token[]; depth: number } {
    let stack = vsctm.INITIAL;
    const tokens: Token[] = [];
    source.split(/\r?\n/).forEach((line, i) => {
        const result = grammar.tokenizeLine(line, stack);
        for (const t of result.tokens) tokens.push({ text: line.slice(t.startIndex, t.endIndex), scopes: t.scopes, line: i + 1 });
        stack = result.ruleStack;
    });
    return { tokens, depth: (stack as unknown as { depth: number }).depth };
}

const files = ['examples', 'tests/fixtures'].flatMap(dir =>
    readdirSync(dir).filter(f => f.endsWith('.tss')).map(f => join(dir, f)));

describe('TextMate grammar', () => {
    it('is up to date with scripts/textmate-grammar.mjs', () => {
        expect(readFileSync(GRAMMAR, 'utf8'), 'Run npm run grammar:textmate').toBe(JSON.stringify(textmateGrammar, null, 2) + '\n');
    });

    it.each(files)('%s closes every block and has no invalid scopes', file => {
        const { tokens, depth } = tokenize(readFileSync(file, 'utf8'));
        expect(depth).toBe(1);
        expect(tokens.filter(t => t.scopes.some(s => s.startsWith('invalid')))).toEqual([]);
    });

    const scopeOf = (source: string, text: string, nth = 0): string[] => {
        const matches = tokenize(source).tokens.filter(t => t.text.trim() === text);
        if (!matches[nth]) throw new Error(`No token "${text}" in ${JSON.stringify(tokenize(source).tokens.map(t => t.text))}`);
        return matches[nth].scopes;
    };

    it.each([
        ['tokens Theme { primary: color = #3b82f6; }', 'tokens', 'storage.type.tokens.tss'],
        ['tokens Theme { primary: color = #3b82f6; }', 'Theme', 'entity.name.type.token-group.tss'],
        ['tokens Theme { primary: color = #3b82f6; }', 'primary', 'variable.other.constant.tss'],
        ['tokens Theme { primary: color = #3b82f6; }', 'color', 'support.type.primitive.tss'],
        ['tokens Theme { primary: color = #3b82f6; }', '#3b82f6', 'constant.other.color.rgb-value.hex.tss'],
        ['tokens Space: length { md = 8px; }', 'Space', 'entity.name.type.token-group.tss'],
        ['tokens Space: length { md = 8px; }', 'length', 'support.type.primitive.tss'],
        ['tokens Space: length { md = 8px; }', 'md', 'variable.other.constant.tss'],
        ['tokens Space: length { md = 8px; }', '=', 'keyword.operator.assignment.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', 'class', 'storage.type.class.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', 'DangerButton', 'entity.name.type.class.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', 'Button', 'entity.other.inherited-class.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', 'padding', 'support.type.property-name.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', 'space', 'variable.other.property.tss'],
        ['class DangerButton extends Button { padding: Theme.space * 2; }', '*', 'keyword.operator.arithmetic.tss'],
        ['class A { padding: 8px; }', '8', 'constant.numeric.tss'],
        ['class A { padding: 8px; }', 'px', 'keyword.other.unit.tss'],
        ['class A { &:hover { color: red; } }', '&', 'entity.name.tag.reference.tss'],
        ['class A { &:hover { color: red; } }', ':hover', 'entity.other.attribute-name.pseudo-class.tss'],
        ['class A { &::before { content: ""; } }', '::before', 'entity.other.attribute-name.pseudo-element.tss'],
        ['class A { & > .icon { color: red; } }', '>', 'keyword.operator.combinator.tss'],
        ['class A { & > .icon { color: red; } }', '.icon', 'entity.other.attribute-name.class.tss'],
        ['class A { @media (width >= Bp.md) { color: red; } }', '@media', 'keyword.control.at-rule.media.tss'],
        ['class A { @media (width >= Bp.md) { color: red; } }', 'width', 'support.type.property-name.media.tss'],
        ['class A { @media screen and (hover: hover) { color: red; } }', 'and', 'keyword.operator.logical.media.tss'],
        ['class A { @container card (width >= 1px) { color: red; } }', '@container', 'keyword.control.at-rule.container.tss'],
        ['class A { @container card (width >= 1px) { color: red; } }', 'card', 'entity.name.type.container.tss'],
        ['class A { @container card (width >= 1px) { color: red; } }', 'width', 'support.type.property-name.container.tss'],
        ['class A { @supports (display: grid) { color: red; } }', '@supports', 'keyword.control.at-rule.supports.tss'],
        ['class A { @supports (display: grid) { color: red; } }', 'display', 'support.type.property-name.tss'],
        ['default theme Light implements Palette { bg = white; }', 'theme', 'storage.type.theme.tss'],
        ['default theme Light implements Palette { bg = white; }', 'default', 'storage.modifier.default.tss'],
        ['dark theme Dark implements Palette { bg = black; }', 'dark', 'storage.modifier.dark.tss'],
        ['dark theme Dark implements Palette { bg = black; }', 'Dark', 'entity.name.type.theme.tss'],
        ['interface Palette { bg: color; }', 'Palette', 'entity.name.type.interface.tss'],
        ['type Size = "sm" | "md";', '|', 'keyword.operator.union.tss'],
        ['class B { variants { size: Size = "md" { sm { padding: 2px; } md { } } } }', 'variants', 'storage.type.variants.tss'],
        ['class P { fields { value: percentage = 0%; } }', 'fields', 'storage.type.fields.tss'],
        ['class P { fields { value: percentage = 0%; } }', 'value', 'variable.other.property.field.tss'],
        ['class P { fields { value: percentage = 0%; } }', 'percentage', 'support.type.primitive.tss'],
        ['class B { variants { size: Size = "md" { sm { padding: 2px; } md { } } } }', 'sm', 'entity.name.tag.variant-case.tss'],
        ['mixin center(direction: "row" | "column" = "row") { display: flex; }', 'mixin', 'storage.type.mixin.tss'],
        ['mixin center(direction: "row" | "column" = "row") { display: flex; }', 'direction', 'variable.parameter.tss'],
        ['class Hero { use center("column"); }', 'use', 'keyword.other.use.tss'],
        ['function rem(px: number): length => (px / 16) * 1rem;', 'function', 'storage.type.function.tss'],
        ['function rem(px: number): length => (px / 16) * 1rem;', 'rem', 'entity.name.function.tss'],
        ['function rem(px: number): length => (px / 16) * 1rem;', '=>', 'keyword.operator.arrow.tss'],
        ['function rem(px: number): length => (px / 16) * 1rem;', '(', 'punctuation.section.parens.begin.tss', 1],
        ['function rem(px: number): length => (px / 16) * 1rem;', '/', 'keyword.operator.arithmetic.tss'],
        ['for (name, c) in Palette { }', 'Palette', 'entity.name.type.token-group.tss'],
        ['let s = [1px]; for x in s { }', 's', 'variable.other.readwrite.tss', 1],
        ['function pick(n: number): length => if n > 2 { 8px } else { 2px };', 'if', 'keyword.control.conditional.tss'],
        ['let scale: length[] = [4px, 8px];', 'let', 'storage.type.let.tss'],
        ['import "tokens.tss";', 'import', 'keyword.control.import.tss'],
        ['global { body { margin: 0; } }', 'global', 'storage.type.global.tss'],
        ['@keyframes fadeIn { from { opacity: 0; } 50% { opacity: 1; } }', '@keyframes', 'keyword.control.at-rule.keyframes.tss'],
        ['@keyframes fadeIn { from { opacity: 0; } 50% { opacity: 1; } }', 'fadeIn', 'entity.name.function.keyframes.tss'],
        ['@keyframes fadeIn { from { opacity: 0; } 50% { opacity: 1; } }', 'from', 'entity.other.keyframe-offset.tss'],
        ['@keyframes fadeIn { from { opacity: 0; } 50% { opacity: 1; } }', '50%', 'entity.other.keyframe-offset.tss'],
        ['@keyframes fadeIn { from { opacity: 0; } 50% { opacity: 1; } }', 'opacity', 'support.type.property-name.tss'],
        ['@layer reset, components;', '@layer', 'keyword.control.at-rule.layer.tss'],
        ['@layer reset, components;', 'components', 'entity.name.type.layer.tss'],
        ['@layer components { class Button { margin: 0; } }', 'Button', 'entity.name.type.class.tss'],
        ['@layer components { class Button { margin: 0; } }', 'margin', 'support.type.property-name.tss'],
        ['@font-face { font-family: "Inter"; }', '@font-face', 'keyword.control.at-rule.font-face.tss'],
        ['@font-face { font-family: "Inter"; }', 'font-family', 'support.type.property-name.tss'],
        ['global { body { margin: 0; } }', 'body', 'entity.name.tag.tss'],
        ['global { body { margin: 0; } }', 'margin', 'support.type.property-name.tss'],
        ['global { a:hover, *::before { margin: 0; } }', ':hover', 'entity.other.attribute-name.pseudo-class.tss'],
        ['global { a:hover, *::before { margin: 0; } }', '*', 'entity.name.tag.wildcard.tss'],
        ['import "tokens.tss";', '"tokens.tss"', 'string.quoted.double.path.tss'],
        ['for (name, size) in Space { class `p-${name}` { padding: size; } }', 'for', 'keyword.control.loop.tss'],
        ['for (name, size) in Space { class `p-${name}` { padding: size; } }', 'in', 'keyword.control.in.tss'],
        ['for (name, size) in Space { class `p-${name}` { padding: size; } }', '${', 'punctuation.definition.template-expression.begin.tss'],
        ['for i in 1..=4 { class `m-${i}` { margin: i * 1px; } }', '..=', 'keyword.operator.range.tss'],
        ['// note\nclass A { color: red; }', '// note', 'comment.line.double-slash.tss']
    ] as Array<[string, string, string, number?]>)('%s: "%s" is %s', (source, text, scope, nth = 0) => {
        expect(scopeOf(source, text, nth)).toContain(scope);
    });

    it('does not include trailing spaces in media feature names', () => {
        const tokens = tokenize('class A { @media (width  >= 1px) { color: red; } }').tokens;
        const feature = tokens.find(t => t.scopes.includes('support.type.property-name.media.tss'))!;
        expect(feature.text).toBe('width');
    });
});
