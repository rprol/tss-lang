/**
 * TSS types: mapping to css-tree types, sample values, type matching,
 * and the "Did you mean" helper used for every name in error messages.
 */
import * as csstree from 'css-tree';

export const PRIMITIVE_TYPES = ['color', 'length', 'number', 'percentage', 'time', 'string', 'any'] as const;
export type PrimitiveType = (typeof PRIMITIVE_TYPES)[number];

/** Runtime values of the compile-time evaluator. */
export type TssValue =
    | { kind: 'num'; n: number; unit: string }
    | { kind: 'text'; text: string; quoted?: boolean; type?: PrimitiveType }
    | { kind: 'bool'; b: boolean }
    | { kind: 'list'; items: TssValue[] }
    | { kind: 'record'; name: string; entries: Array<[string, TssValue]> };

export const num = (n: number, unit = ''): TssValue => ({ kind: 'num', n, unit });
export const text = (t: string, quoted = false, type?: PrimitiveType): TssValue => ({ kind: 'text', text: t, quoted, type });
export const bool = (b: boolean): TssValue => ({ kind: 'bool', b });
export const list = (items: TssValue[]): TssValue => ({ kind: 'list', items });

/** A static TSS type, as written after `:` in let/function/param declarations. */
export type TssType =
    | { kind: 'prim'; name: PrimitiveType }
    | { kind: 'union'; options: string[]; alias?: string }
    | { kind: 'array'; item: TssType };

const CSS_TYPE: Record<Exclude<PrimitiveType, 'any'>, string> = {
    color: 'color',
    length: 'length',
    number: 'number',
    percentage: 'percentage',
    time: 'time',
    string: 'string'
};

export function sampleOf(type: PrimitiveType): TssValue | undefined {
    switch (type) {
        case 'color': return text('red', false, 'color');
        case 'length': return num(1, 'px');
        case 'number': return num(1);
        case 'percentage': return num(1, '%');
        case 'time': return num(1, 's');
        case 'string': return text('x', true);
        default: return undefined;
    }
}

export function sampleOfType(type: TssType): TssValue | undefined {
    switch (type.kind) {
        case 'prim': return sampleOf(type.name);
        case 'union': return type.options.length ? text(type.options[0]) : undefined;
        case 'array': {
            const item = sampleOfType(type.item);
            return item ? list([item]) : undefined;
        }
    }
}

export function formatNumber(n: number): string {
    const rounded = Math.round(n * 10000) / 10000;
    return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function render(v: TssValue): string {
    switch (v.kind) {
        case 'num': return formatNumber(v.n) + v.unit;
        case 'text': return v.quoted ? '"' + v.text.replace(/(^|[^\\])"/g, '$1\\"') + '"' : v.text;
        case 'bool': return String(v.b);
        case 'list': return v.items.map(render).join(', ');
        case 'record': return v.entries.map(([, value]) => render(value)).join(', ');
    }
}

const matchCache = new Map<string, boolean>();

/** Does the CSS text match the css-tree type (e.g. "length")? */
export function cssMatchesType(css: string, cssType: string): boolean {
    const key = cssType + '\u0000' + css;
    let result = matchCache.get(key);
    if (result === undefined) {
        try {
            const ast = csstree.parse(css, { context: 'value' });
            result = !!csstree.lexer.matchType(cssType, ast).matched;
        } catch {
            result = false;
        }
        matchCache.set(key, result);
    }
    return result;
}

export function matchesPrimitive(v: TssValue, type: PrimitiveType): boolean {
    if (type === 'any') return true;
    if (v.kind === 'text' && /\b(var|calc|env|min|max|clamp)\(/.test(v.text) && !v.quoted) {
        // Computed CSS: trust it unless it is obviously of another type.
        return v.type === undefined || v.type === type;
    }
    if (v.kind === 'list' || v.kind === 'record' || v.kind === 'bool') return false;
    if (type === 'string') return v.kind === 'text' && !!v.quoted;
    return cssMatchesType(render(v), CSS_TYPE[type]);
}

export function matchesType(v: TssValue, type: TssType): boolean {
    switch (type.kind) {
        case 'prim': return matchesPrimitive(v, type.name);
        case 'union': return v.kind === 'text' && type.options.includes(v.text);
        case 'array': return v.kind === 'list' && v.items.every(item => matchesType(item, type.item));
    }
}

const TIME_UNITS = new Set(['s', 'ms']);

/** Best guess of the primitive type of a value, for messages. */
export function typeOfValue(v: TssValue): PrimitiveType | 'list' | 'bool' | 'token group' | undefined {
    switch (v.kind) {
        case 'num':
            if (v.unit === '') return 'number';
            if (v.unit === '%') return 'percentage';
            if (TIME_UNITS.has(v.unit.toLowerCase())) return 'time';
            return cssMatchesType(render(v), 'length') ? 'length' : undefined;
        case 'text':
            if (v.type) return v.type;
            if (v.quoted) return 'string';
            return cssMatchesType(v.text, 'color') ? 'color' : undefined;
        case 'bool': return 'bool';
        case 'list': return 'list';
        case 'record': return 'token group';
    }
}

export function describeType(type: TssType): string {
    switch (type.kind) {
        case 'prim': return type.name;
        case 'union': return type.alias ?? type.options.map(o => JSON.stringify(o)).join(' | ');
        case 'array': return describeType(type.item) + '[]';
    }
}

/** "a color", "an any" … */
export function article(word: string): string {
    return (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
}

// ---------------------------------------------------------------- names

/** DangerButton → danger-button, HTTPError → http-error, p-sm stays p-sm. */
export function kebab(name: string): string {
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .replace(/_/g, '-')
        .toLowerCase();
}

/** The CSS custom property of a theme member: Palette.bg → --palette-bg. */
export function customProperty(group: string, member: string): string {
    return `--${kebab(group)}-${kebab(member)}`;
}

export function levenshtein(a: string, b: string): number {
    if (a === b) return 0;
    const prev = new Array<number>(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const tmp = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = tmp;
        }
    }
    return prev[b.length];
}

/** The closest candidate within max(2, len/4) edits, or undefined. */
export function closest(name: string, candidates: Iterable<string>): string | undefined {
    const max = Math.max(2, Math.floor(name.length / 4));
    let best: string | undefined;
    let bestDistance = Infinity;
    for (const candidate of candidates) {
        if (candidate === name) continue;
        const d = levenshtein(name.toLowerCase(), candidate.toLowerCase());
        if (d < bestDistance && d <= max && d < name.length) {
            best = candidate;
            bestDistance = d;
        }
    }
    return best;
}

/** ` Did you mean "x"?` or the empty string. */
export function didYouMean(name: string, candidates: Iterable<string>, format: (s: string) => string = s => s): string {
    const best = closest(name, candidates);
    return best === undefined ? '' : ` Did you mean "${format(best)}"?`;
}
