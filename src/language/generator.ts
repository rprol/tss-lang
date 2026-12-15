/**
 * AST → CSS and .d.ts.
 */
import type { Declaration, FontFace, Interface, Keyframes, StyleClass, Stylesheet, Theme } from './generated/ast.js';
import { isFontFace, isKeyframes, isLayerOrder } from './generated/ast.js';
import { isFields } from './generated/ast.js';
import { fieldProperty, type FoundField } from './evaluate.js';
import { isTypeAlias } from './generated/ast.js';
import { composeSelectors, getModel, type Model, type ResolvedClass, type ResolvedGlobal, type RuleEntry } from './model.js';
import { customProperty, kebab } from './types.js';
import { allElements } from './imports.js';

const indent = (text: string, depth: number) => text.split('\n').map(line => (line ? '  '.repeat(depth) + line : line)).join('\n');

export function generateCss(root: Stylesheet): string {
    const model = getModel(root);
    const elements = allElements(root);
    const blocks: Block[] = [];
    const add = (css: string, layer?: string) => {
        if (css) blocks.push({ css, layer });
    };
    const order = elements.find(isLayerOrder);
    if (order) add(`@layer ${order.names.join(', ')};`);
    for (const css of themeCss(model)) add(css);
    for (const face of elements.filter(isFontFace)) add(fontFaceCss(face, model));
    for (const global of model.globals) add(globalCss(global, model), global.layer);
    for (const keyframes of elements.filter(isKeyframes)) add(keyframesCss(keyframes, model));
    for (const cls of model.classes) add(classCss(cls, model), cls.layer);
    const out = groupLayers(blocks);
    return out.length ? out.join('\n\n') + '\n' : '';
}

interface Block {
    css: string;
    layer?: string;
}

/** One `@layer name { … }` block per layer, where the layer first appears. */
function groupLayers(blocks: Block[]): string[] {
    const layers = new Map<string, string[]>();
    const out: Array<string | { layer: string }> = [];
    for (const { css, layer } of blocks) {
        if (!layer) {
            out.push(css);
            continue;
        }
        if (!layers.has(layer)) {
            layers.set(layer, []);
            out.push({ layer });
        }
        layers.get(layer)!.push(css);
    }
    return out.map(item => (typeof item === 'string' ? item : `@layer ${item.layer} {\n${indent(layers.get(item.layer)!.join('\n\n'), 1)}\n}`));
}

/** Themes become custom properties: the default theme on :root, the others on [data-theme]. */
function themeCss(model: Model): string[] {
    const blocks: string[] = [];
    for (const [iface, themes] of model.themes) {
        const defaultTheme = model.defaultTheme(iface);
        const ordered = defaultTheme ? [defaultTheme, ...themes.filter(t => t !== defaultTheme)] : themes;
        for (const theme of ordered) {
            const attr = `[data-theme="${kebab(theme.name)}"]`;
            const selector = theme === defaultTheme ? `:root, ${attr}` : attr;
            const lines = themeLines(theme, iface, model);
            if (lines.length) blocks.push(`${selector} {\n${lines.join('\n')}\n}`);
        }
        // A dark theme also applies when the system prefers dark and the page chose no theme.
        const dark = themes.find(t => t.dark && t !== defaultTheme);
        if (dark) {
            const lines = themeLines(dark, iface, model);
            if (lines.length) blocks.push(`@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]) {\n${indent(lines.join('\n'), 1)}\n  }\n}`);
        }
    }
    return blocks;
}

function themeLines(theme: Theme, iface: Interface, model: Model): string[] {
    return theme.members
        .filter(m => m.name && m.value && iface.members.some(im => im.name === m.name))
        .map(m => `  ${customProperty(iface.name, m.name)}: ${model.evaluator.lenientValueText(m.value)};`);
}

/** `U+0000-00FF` is not math: unicode-range is kept as written. */
export const rawText = (d: Declaration) => (d.value.$cstNode?.text ?? '').replace(/\s+/g, ' ').trim();

function declarationLines(declarations: Declaration[], model: Model): string[] {
    return declarations
        .filter(d => d.property && d.value)
        .map(d => `  ${d.property}: ${d.property === 'unicode-range' ? rawText(d) : model.evaluator.lenientValueText(d.value)}${d.important ? ' !important' : ''};`);
}

export function fontFaceCss(face: FontFace, model: Model): string {
    const lines = declarationLines(face.declarations, model);
    return lines.length ? `@font-face {\n${lines.join('\n')}\n}` : '';
}

export function keyframesCss(keyframes: Keyframes, model: Model): string {
    const frames = keyframes.frames
        .filter(f => f.stops.length)
        .map(f => `${f.stops.join(', ')} {\n${declarationLines(f.declarations, model).join('\n')}\n}`);
    return `@keyframes ${keyframes.name} {\n${indent(frames.join('\n'), 1)}\n}`;
}

export function classCss(cls: ResolvedClass, model: Model): string {
    const body = printRules([...cls.rules.values(), ...cls.variantRules.values()], 0, [`.${cls.cssName}`], model);
    if (!body) return '';
    const header = cls.parent ? `/* extends ${cls.parent.name} */\n` : '';
    return header + body;
}

export function globalCss(global: ResolvedGlobal, model: Model): string {
    return printRules([...global.rules.values()], 0, global.selectors, model);
}

/** One rule; `base` is what `&` stands for (`.card`, or the selectors of a global rule). */
function printRule(rule: RuleEntry, base: string[], model: Model): string {
    if (rule.decls.size === 0) return '';
    const selector = composeSelectors(base, rule.selectors).join(', ');
    const lines = [...rule.decls.values()].map(({ property, decl, env }) => {
        const value = model.evaluator.lenientValueText(decl.value, env);
        return `  ${property}: ${value}${decl.important ? ' !important' : ''};`;
    });
    return `${selector} {\n${lines.join('\n')}\n}`;
}

/** Plain rules first, then one block per at-rule (@media, @container, @supports), in order of first use. */
function printRules(rules: RuleEntry[], depth: number, base: string[], model: Model): string {
    const blocks: string[] = [];
    const groups = new Map<string, RuleEntry[]>();
    for (const rule of rules) {
        if (rule.media.length === depth) {
            const css = printRule(rule, base, model);
            if (css) blocks.push(css);
        } else {
            const query = rule.media[depth];
            const group = groups.get(query) ?? [];
            group.push(rule);
            groups.set(query, group);
        }
    }
    for (const [query, group] of groups) {
        const inner = printRules(group, depth + 1, base, model);
        if (inner) blocks.push(`${query} {\n${indent(inner, 1)}\n}`);
    }
    return blocks.join('\n\n');
}

// ---------------------------------------------------------------- .d.ts

/** TypeScript types for field values in a `style` object. */
const FIELD_TS_TYPES: Record<string, string> = {
    number: 'number | `${number}`',
    percentage: '`${number}%`',
    time: '`${number}ms` | `${number}s`'
};

/** The fields of a class and its parents, the class's own first. */
function classFields(node: StyleClass): FoundField[] {
    const found: FoundField[] = [];
    const seen = new Set<StyleClass>();
    for (let cls: StyleClass | undefined = node; cls && !seen.has(cls); cls = cls.parent?.ref) {
        seen.add(cls);
        for (const field of cls.members.filter(isFields).flatMap(f => f.fields)) {
            if (field.name && !found.some(f => f.field.name === field.name)) found.push({ field, owner: cls });
        }
    }
    return found;
}

const pascal = (name: string) => name.replace(/(^|[-_])([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase());
const union = (values: string[]) => (values.length ? [...new Set(values)].map(v => JSON.stringify(v)).join(' | ') : 'never');

/** Type declarations: type aliases, ClassName, <Interface>Theme and <Class>Data. */
export function generateDts(root: Stylesheet, fileName = 'input.tss'): string {
    const model = getModel(root);
    const out: string[] = [`// Generated by tssc from ${fileName}. Do not edit.`];
    const aliases = allElements(root).filter(isTypeAlias);
    if (aliases.length) {
        out.push(aliases.map(a => `export type ${a.name} = ${union(a.options.map(o => o.slice(1, -1)))};`).join('\n'));
    }
    out.push(`export type ClassName = ${union(model.classes.map(c => c.cssName))};`);
    const themes = [...model.themes].map(([iface, list]) => `export type ${iface.name}Theme = ${union(list.map(t => kebab(t.name)))};`);
    if (themes.length) out.push(themes.join('\n'));
    for (const cls of model.classes) {
        if (cls.axes.size === 0) continue;
        const fields = [...cls.axes.values()].map(axis => `  ${JSON.stringify(axis.attribute)}?: ${axis.typeText};`);
        out.push(`export interface ${pascal(cls.name)}Data {\n${fields.join('\n')}\n}`);
    }
    for (const cls of model.classes) {
        const fields = classFields(cls.node);
        if (!fields.length || cls.node.template) continue;
        const lines = fields.map(({ field, owner }) => `  ${JSON.stringify(fieldProperty(owner, field))}?: ${FIELD_TS_TYPES[field.type] ?? 'string'};`);
        out.push(`export interface ${pascal(cls.name)}Style {\n${lines.join('\n')}\n}`);
    }
    return out.join('\n\n') + '\n';
}
