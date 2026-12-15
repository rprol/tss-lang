/**
 * Compile-time evaluator. Values are typed (see TssValue in types.ts);
 * problems throw EvalError with the node to report on.
 */
import type { AstNode } from 'langium';
import {
    type MediaQuery, type Stylesheet, type TokenDef, type Value, type ValuePart, type ValueSymbol,
    isColorLit, isInterfaceMember, isMediaComma, isMediaFeature, isMediaWord, isFunctionCall, isIdent, isNumberLit, isOperator, isSeparator, isStringLit, isTokenRef
} from './generated/ast.js';
import { customProperty, type PrimitiveType, type TssValue, num, render, sampleOf, text } from './types.js';

export class EvalError extends Error {
    constructor(message: string, readonly node: AstNode | undefined, readonly silent = false) {
        super(message);
    }
}

export type Env = ReadonlyMap<string, TssValue>;
export const EMPTY_ENV: Env = new Map();

export interface EvalOptions {
    /** Replace every token reference by a sample value of its declared type. */
    samples?: boolean;
}

const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'light-dark']);
export const isColorFunction = (name: string) => COLOR_FUNCTIONS.has(name.toLowerCase());

// ---------------------------------------------------------------- arithmetic

const isComputed = (v: TssValue) => v.kind === 'text' && !v.quoted && /^(var|calc|env|min|max|clamp)\(/.test(v.text);

/** Text for use inside calc(): calc(x) becomes (x). */
function calcOperand(v: TssValue): string {
    const s = render(v);
    return s.startsWith('calc(') && s.endsWith(')') ? s.slice(4) : s;
}

const describe = (v: TssValue) => `"${render(v)}"`;

export function multiply(a: TssValue, b: TssValue, node?: AstNode): TssValue {
    if (a.kind === 'num' && b.kind === 'num') {
        if (a.unit && b.unit) {
            throw new EvalError(`Cannot multiply ${a.unit} by ${b.unit}: one side must be a plain number.`, node);
        }
        return num(a.n * b.n, a.unit || b.unit);
    }
    if ((isComputed(a) || isComputed(b)) && a.kind !== 'list' && b.kind !== 'list') {
        return text(`calc(${calcOperand(a)} * ${calcOperand(b)})`);
    }
    throw new EvalError(`Cannot multiply ${describe(a)} by ${describe(b)}: both sides must be numbers.`, node);
}

export function divide(a: TssValue, b: TssValue, node?: AstNode): TssValue {
    if (a.kind === 'num' && b.kind === 'num') {
        if (b.n === 0) throw new EvalError(`Division by zero in "${render(a)} / ${render(b)}".`, node);
        if (!b.unit) return num(a.n / b.n, a.unit);
        if (a.unit.toLowerCase() === b.unit.toLowerCase()) return num(a.n / b.n);
        if (!a.unit) throw new EvalError(`Cannot divide a plain number by ${b.unit}: "${render(a)} / ${render(b)}".`, node);
        throw new EvalError(`Cannot divide ${a.unit} by ${b.unit}: use the same unit on both sides, or a plain number on the right.`, node);
    }
    if (isComputed(a) || isComputed(b)) return text(`calc(${calcOperand(a)} / ${calcOperand(b)})`);
    throw new EvalError(`Cannot divide ${describe(a)} by ${describe(b)}: both sides must be numbers.`, node);
}

export function add(a: TssValue, b: TssValue, op: '+' | '-', node?: AstNode): TssValue {
    const sign = op === '+' ? 1 : -1;
    if (a.kind === 'num' && b.kind === 'num') {
        if (a.unit.toLowerCase() === b.unit.toLowerCase()) return num(a.n + sign * b.n, a.unit);
        if (b.n === 0 && !b.unit) return a;
        if (a.n === 0 && !a.unit) return num(sign * b.n, b.unit);
        if (!a.unit || !b.unit) {
            throw new EvalError(`Cannot ${op === '+' ? 'add' : 'subtract'} ${describe(a)} and ${describe(b)}: give the plain number a unit.`, node);
        }
        return text(`calc(${render(a)} ${op} ${render(b)})`);
    }
    if (isComputed(a) || isComputed(b)) return text(`calc(${calcOperand(a)} ${op} ${calcOperand(b)})`);
    if (op === '+' && a.kind === 'text' && b.kind === 'text' && (a.quoted || b.quoted)) {
        return text(a.text + b.text, true);
    }
    throw new EvalError(`Cannot ${op === '+' ? 'add' : 'subtract'} ${describe(a)} and ${describe(b)}: both sides must be numbers.`, node);
}

// ---------------------------------------------------------------- literals

export function parseNumber(source: string): TssValue {
    const m = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(.*)$/.exec(source)!;
    return num(parseFloat(m[1]), m[2]);
}

export function unquote(source: string): string {
    const quote = source[0];
    let inner = source.slice(1, -1);
    if (quote === "'") inner = inner.replace(/\\'/g, "'");
    return inner;
}

// ---------------------------------------------------------------- evaluator

interface Item {
    value?: TssValue;
    sep?: string;
    op?: string;
    start: number;
    end: number;
    node: AstNode;
}

export class Evaluator {
    private readonly tokenCache = new Map<TokenDef, TssValue>();
    private readonly tokenStack: TokenDef[] = [];

    constructor(readonly root: Stylesheet) { }

    /** Evaluate a value; one part gives its own value, several give CSS text. */
    value(value: Value, env: Env = EMPTY_ENV, options: EvalOptions = {}): TssValue {
        const items = this.items(value.parts, env, options);
        const values = items.filter(i => i.value);
        if (items.length === 1 && values.length === 1) return values[0].value!;
        return text(joinItems(items));
    }

    /** The CSS text of a value. */
    valueText(value: Value, env: Env = EMPTY_ENV, options: EvalOptions = {}): string {
        return render(this.value(value, env, options));
    }

    /** Like valueText, but returns the source text instead of throwing. */
    lenientValueText(value: Value, env: Env = EMPTY_ENV, options: EvalOptions = {}): string {
        try {
            return this.valueText(value, env, options);
        } catch (e) {
            if (e instanceof EvalError) return value.$cstNode?.text ?? '';
            throw e;
        }
    }

    /** The CSS text of a media query, with tokens replaced by their values. */
    mediaText(query: MediaQuery, env: Env = EMPTY_ENV, options: EvalOptions = {}): string {
        let out = '';
        for (const part of query.parts) {
            if (isMediaComma(part)) {
                out += ',';
                continue;
            }
            let piece = '';
            if (isMediaWord(part)) piece = part.word;
            else if (isMediaFeature(part)) {
                if (!part.op || !part.value) piece = `(${part.name})`;
                else {
                    const value = this.valueText(part.value, env, options);
                    piece = part.op === ':' ? `(${part.name}: ${value})` : `(${part.name} ${part.op} ${value})`;
                }
            }
            out += (out ? ' ' : '') + piece;
        }
        return out;
    }

    lenientMediaText(query: MediaQuery, env: Env = EMPTY_ENV): string {
        try {
            return this.mediaText(query, env);
        } catch (e) {
            if (e instanceof EvalError) return (query.$cstNode?.text ?? '').replace(/\s+/g, ' ');
            throw e;
        }
    }

    private items(parts: ValuePart[], env: Env, options: EvalOptions): Item[] {
        const items: Item[] = parts.map(part => {
            const start = part.$cstNode?.offset ?? 0;
            const end = part.$cstNode?.end ?? 0;
            if (isOperator(part)) return { op: part.op, start, end, node: part };
            if (isSeparator(part)) return { sep: part.sep, start, end, node: part };
            return { value: this.part(part, env, options), start, end, node: part };
        });
        // Fold `a * b` at compile time.
        for (let i = 0; i < items.length; i++) {
            if (items[i].op !== '*') continue;
            const left = items[i - 1];
            const right = items[i + 1];
            if (!left?.value || !right?.value) {
                throw new EvalError('"*" needs a value on both sides.', items[i].node);
            }
            const product = multiply(left.value, right.value, items[i].node);
            items.splice(i - 1, 3, { value: product, start: left.start, end: right.end, node: left.node });
            i--;
        }
        return items;
    }

    part(part: ValuePart, env: Env, options: EvalOptions): TssValue {
        if (isNumberLit(part)) return parseNumber(part.value);
        if (isColorLit(part)) return text(part.value, false, 'color');
        if (isStringLit(part)) return text(unquote(part.value), true);
        if (isIdent(part)) return this.name(part.name, env, part);
        if (isTokenRef(part)) {
            const target = part.ref.ref;
            if (!target) throw new EvalError(`Unknown token "${part.ref.$refText}".`, part, true);
            return this.symbol(target, options, part);
        }
        if (isFunctionCall(part)) {
            const args = part.args ? joinItems(this.items(part.args.parts, env, options)) : '';
            return text(`${part.name}(${args})`, false, isColorFunction(part.name) ? 'color' : undefined);
        }
        throw new EvalError('Unsupported value.', part);
    }

    /** Name lookup: environment (loop variables, parameters), otherwise a CSS keyword. */
    name(name: string, env: Env, _node: AstNode): TssValue {
        const bound = env.get(name);
        if (bound) return bound;
        return text(name);
    }

    symbol(target: ValueSymbol, options: EvalOptions, node: AstNode): TssValue {
        if (isInterfaceMember(target)) {
            const iface = target.$container;
            const type = target.type?.primitive as PrimitiveType | undefined;
            if (!type) {
                throw new EvalError(`"${iface.name}.${target.name}" is a rule for classes, not a value.`, node);
            }
            if (options.samples) {
                const sample = sampleOf(type);
                if (sample) return sample;
            }
            return text(`var(${customProperty(iface.name, target.name)})`, false, type === 'any' ? undefined : type);
        }
        if (options.samples) {
            const sample = sampleOf(target.type as PrimitiveType);
            if (sample) return sample;
        }
        return this.token(target, node);
    }

    token(token: TokenDef, node?: AstNode): TssValue {
        const cached = this.tokenCache.get(token);
        if (cached) return cached;
        if (this.tokenStack.includes(token)) {
            throw new EvalError(`Token "${qualifiedName(token)}" refers to itself.`, node ?? token, true);
        }
        this.tokenStack.push(token);
        try {
            const value = this.value(token.value);
            const typed = value.kind === 'text' && !value.type && token.type !== 'any'
                ? { ...value, type: token.type as PrimitiveType }
                : value;
            this.tokenCache.set(token, typed);
            return typed;
        } finally {
            this.tokenStack.pop();
        }
    }
}

export function qualifiedName(token: TokenDef | ValueSymbol): string {
    return `${token.$container.name}.${token.name}`;
}

function joinItems(items: Item[]): string {
    let out = '';
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const piece = item.value ? render(item.value) : (item.sep ?? item.op ?? '');
        if (i > 0) {
            const prev = items[i - 1];
            if (item.sep === ',') {
                // no space before a comma
            } else if (prev.sep === ',' || item.op || prev.op || item.start > prev.end) {
                out += ' ';
            }
        }
        out += piece;
    }
    return out;
}
