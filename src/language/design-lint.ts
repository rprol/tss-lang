/**
 * Token recommendations: hard-coded design values warn (and still compile).
 */
import { AstUtils, type AstNode } from 'langium';
import {
    type Declaration, type Stylesheet, type ValuePart,
    isColorLit, isDeclaration, isFontFace, isFunctionCall, isIdent, isNumberLit, isStringLit, isTokenGroup
} from './generated/ast.js';
import { isColorFunction, parseNumber } from './evaluate.js';
import type { Model } from './model.js';
import { cssMatchesType } from './types.js';
import { allElements } from './imports.js';
import { isKnownProperty } from './css-knowledge.js';

export type Category = 'color' | 'spacing' | 'radius' | 'typography' | 'motion' | 'depth';
type LeafType = 'color' | 'length' | 'number' | 'time' | 'string';

interface Leaf {
    text: string;
    type: LeafType;
}

export interface LintReport {
    (node: AstNode, message: string, severity: 'warning', property?: string): void;
}

/** Hook for names that are not CSS keywords (loop variables, parameters, lets, token groups). */
export type IsBound = (part: ValuePart) => boolean;

const GENERIC_FAMILIES = new Set([
    'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif',
    'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong'
]);
const NEUTRAL_COLORS = new Set(['transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'revert']);
const TIME_UNITS = new Set(['s', 'ms']);

const SPACING = /^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)(-|$)/;
const TYPOGRAPHY = new Set(['font-size', 'font-family', 'font-weight', 'line-height', 'font']);

export function categoryOf(property: string): Category | undefined {
    const p = property.toLowerCase();
    if (p === 'z-index' || p === 'box-shadow' || p === 'text-shadow') return 'depth';
    if (p.startsWith('transition') || p.startsWith('animation')) return 'motion';
    if (/radius$/.test(p)) return 'radius';
    if (SPACING.test(p)) return 'spacing';
    if (TYPOGRAPHY.has(p)) return 'typography';
    return undefined;
}

const CATEGORY_TYPES: Record<Category, LeafType[]> = {
    color: ['color'],
    spacing: ['length'],
    radius: ['length'],
    typography: ['length', 'number', 'string'],
    motion: ['time'],
    depth: ['length', 'number', 'color']
};

/** Literal design values in a value (recursing into CSS functions other than colors and var()). */
function leaves(parts: ValuePart[], isBound: IsBound, out: Leaf[] = []): Leaf[] {
    for (const part of parts) {
        if (isBound(part)) continue;
        const source = part.$cstNode?.text ?? '';
        if (isNumberLit(part)) {
            const value = parseNumber(part.value);
            if (value.kind !== 'num' || value.n === 0) continue;
            const unit = value.unit.toLowerCase();
            if (unit === '%' || unit === 'fr') continue;
            if (unit === '') out.push({ text: source, type: 'number' });
            else if (TIME_UNITS.has(unit)) out.push({ text: source, type: 'time' });
            else if (cssMatchesType(source, 'length')) out.push({ text: source, type: 'length' });
        } else if (isColorLit(part)) {
            out.push({ text: source, type: 'color' });
        } else if (isStringLit(part)) {
            out.push({ text: source, type: 'string' });
        } else if (isIdent(part)) {
            const name = part.name.toLowerCase();
            if (!NEUTRAL_COLORS.has(name) && !GENERIC_FAMILIES.has(name) && cssMatchesType(name, 'named-color')) {
                out.push({ text: source, type: 'color' });
            }
        } else if (isFunctionCall(part)) {
            const name = part.name.toLowerCase();
            if (name === 'var' || !part.args) continue;
            if (isColorFunction(name)) {
                const computed = AstUtils.streamAst(part.args).some(n =>
                    n.$type === 'TokenRef' || (isFunctionCall(n) && n.name.toLowerCase() === 'var') || (isIdent(n) && isBound(n)));
                if (!computed) out.push({ text: source, type: 'color' });
            } else {
                leaves(part.args.parts, isBound, out);
            }
        }
    }
    return out;
}

/** Rendered values of tokens and default-theme members, for "Use a token". */
function tokenIndex(root: Stylesheet, model: Model): Map<string, string[]> {
    const index = new Map<string, string[]>();
    const add = (value: string, name: string) => {
        const key = normalize(value);
        index.set(key, [...(index.get(key) ?? []), name]);
    };
    for (const group of allElements(root).filter(isTokenGroup)) {
        for (const token of group.tokens) {
            if (!token.value) continue;
            add(model.evaluator.lenientValueText(token.value), `${group.name}.${token.name}`);
        }
    }
    for (const [iface] of model.themes) {
        const theme = model.defaultTheme(iface);
        for (const member of theme?.members ?? []) {
            if (member.value) add(model.evaluator.lenientValueText(member.value), `${iface.name}.${member.name}`);
        }
    }
    return index;
}

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');

export function lintStylesheet(root: Stylesheet, model: Model, report: LintReport, isBound: IsBound = () => false) {
    let index: Map<string, string[]> | undefined;
    for (const decl of AstUtils.streamAst(root).filter(isDeclaration)) {
        if (!decl.value || !decl.property || decl.property.startsWith('--') || !isKnownProperty(decl.property) || isFontFace(decl.$container)) continue;
        const found = leaves(decl.value.parts, isBound);
        if (!found.length) continue;
        index ??= tokenIndex(root, model);
        lintDeclaration(decl, found, index, model, report);
    }
}

function lintDeclaration(decl: Declaration, found: Leaf[], index: Map<string, string[]>, model: Model, report: LintReport) {
    const property = decl.property;
    const category = categoryOf(property);
    const groups: Array<{ category: Category; leaves: Leaf[] }> = [];
    if (category === 'depth') {
        groups.push({ category, leaves: found.filter(l => CATEGORY_TYPES.depth.includes(l.type)) });
    } else {
        groups.push({ category: 'color', leaves: found.filter(l => l.type === 'color') });
        if (category) groups.push({ category, leaves: found.filter(l => l.type !== 'color' && CATEGORY_TYPES[category].includes(l.type)) });
    }
    for (const group of groups) {
        if (!group.leaves.length) continue;
        const shadow = group.category === 'depth' && property !== 'z-index';
        const texts = shadow
            ? [decl.value.$cstNode?.text.trim() ?? '']
            : group.leaves.map(l => (l.type === 'string' ? l.text.slice(1, -1) : l.text));
        const whole = group.leaves.length === found.length && group.leaves.length > 1
            ? index.get(normalize(model.evaluator.lenientValueText(decl.value))) ?? []
            : [];
        const hints: string[] = [];
        if (whole.length) {
            hints.push(...whole.map(name => `${name} is ${decl.value.$cstNode?.text.trim()}`));
        } else {
            for (const leaf of group.leaves) {
                for (const name of index.get(normalize(leaf.text)) ?? []) {
                    const hint = `${name} is ${leaf.text}`;
                    if (!hints.includes(hint)) hints.push(hint);
                }
            }
        }
        const kind = shadow ? undefined : group.leaves[0].type;
        const advice = hints.length
            ? ` Use a token: ${hints.join(', ')}.`
            : kind ? ` Consider a ${kind} token.` : ' Consider a token.';
        report(decl, `Hard-coded ${group.category} "${texts.join(' ')}" in ${property}.${advice}`, 'warning', 'value');
    }
}
