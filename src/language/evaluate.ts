/**
 * Compile-time evaluator. Values are typed (see TssValue in types.ts);
 * problems throw EvalError with the node to report on.
 */
import { AstUtils, type AstNode } from 'langium';
import {
    type Expression, type Field, type FnDecl, type ForSource, type StyleClass, isFields, isStyleClass, type Interface, type LetDecl, type MediaQuery, type Mixin,
    type Param, type Stylesheet, type TokenDef, type TokenGroup, type TypeExpr, type Value, type ValuePart, type ValueSymbol,
    isArrayExpr, isBinaryExpr, isCallExpr, isColorLit, isFnDecl, isFunctionCall, isIdent, isIfExpr, isIndexRef,
    isInterface, isInterfaceMember, isLetDecl, isMediaComma, isMediaFeature, isMediaWord, isMixin, isNameExpr, isNegExpr,
    isNumberLit, isOperator, isParenExpr, isSeparator, isStringLit, isTheme, isTokenGroup, isTokenRef
} from './generated/ast.js';
import {
    bool, customProperty, describeType, formatNumber, list, matchesType, num, type PrimitiveType, render, sampleOf,
    text, type TssType, type TssValue, typeOfValue
} from './types.js';
import { allElements, sheetElements } from './imports.js';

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

export const MAX_ITERATIONS = 1000;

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

export function compare(a: TssValue, b: TssValue, op: string, node?: AstNode): TssValue {
    if (op === '==' || op === '!=') {
        const same = a.kind === 'num' && b.kind === 'num'
            ? a.n === b.n && (a.unit === b.unit || a.n === 0)
            : render(a) === render(b) || (a.kind === 'text' && b.kind === 'text' && a.text === b.text);
        return bool(op === '==' ? same : !same);
    }
    if (a.kind !== 'num' || b.kind !== 'num') {
        throw new EvalError(`Cannot compare ${describe(a)} ${op} ${describe(b)}: both sides must be numbers.`, node);
    }
    if (a.unit.toLowerCase() !== b.unit.toLowerCase() && a.n !== 0 && b.n !== 0 && a.unit && b.unit) {
        throw new EvalError(`Cannot compare ${a.unit} with ${b.unit}.`, node);
    }
    switch (op) {
        case '>': return bool(a.n > b.n);
        case '<': return bool(a.n < b.n);
        case '>=': return bool(a.n >= b.n);
        default: return bool(a.n <= b.n);
    }
}

// ---------------------------------------------------------------- literals and types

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

export function toTssType(type: TypeExpr | undefined): TssType | undefined {
    if (!type) return undefined;
    if (type.options.length) return { kind: 'union', options: type.options.map(unquote) };
    let base: TssType | undefined;
    if (type.primitive) base = { kind: 'prim', name: type.primitive as PrimitiveType };
    else if (type.alias?.ref) base = { kind: 'union', options: type.alias.ref.options.map(unquote), alias: type.alias.ref.name };
    if (!base) return undefined;
    return type.array ? { kind: 'array', item: base } : base;
}

/** Union-typed values become bare keywords: "column" → column. */
export function coerce(value: TssValue, type: TssType | undefined): TssValue {
    if (type?.kind === 'union' && value.kind === 'text' && value.quoted) return text(value.text);
    if (type?.kind === 'array' && value.kind === 'list') return list(value.items.map(i => coerce(i, type.item)));
    return value;
}

/** For messages: "a length", "a number"… */
function aType(type: TssType): string {
    const d = describeType(type);
    return type.kind === 'prim' ? (/^[aeiou]/.test(d) ? 'an ' : 'a ') + d : d;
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
    private readonly letCache = new Map<LetDecl, TssValue>();
    private readonly letStack: LetDecl[] = [];
    private readonly callStack: FnDecl[] = [];
    readonly lets = new Map<string, LetDecl>();
    readonly fns = new Map<string, FnDecl>();
    readonly mixins = new Map<string, Mixin>();
    readonly groups = new Map<string, TokenGroup | Interface>();

    constructor(readonly root: Stylesheet) {
        // Own names first: they win over imported ones (a clash is an error anyway).
        for (const element of [...sheetElements(root), ...allElements(root)]) {
            if (isLetDecl(element) && !this.lets.has(element.name)) this.lets.set(element.name, element);
            if (isFnDecl(element) && !this.fns.has(element.name)) this.fns.set(element.name, element);
            if (isMixin(element) && !this.mixins.has(element.name)) this.mixins.set(element.name, element);
            if ((isTokenGroup(element) || isInterface(element)) && !this.groups.has(element.name)) this.groups.set(element.name, element);
        }
    }

    // ------------------------------------------------------------ values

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
        if (isIdent(part)) return this.lookup(part.name, env, part, options);
        if (isTokenRef(part)) {
            const target = part.ref.ref;
            if (!target) throw new EvalError(`Unknown token "${part.ref.$refText}".`, part, true);
            return this.symbol(target, options, part);
        }
        if (isParenExpr(part)) return this.expr(part.expr, env, options);
        if (isIndexRef(part)) return this.index(this.lookup(part.name, env, part, options), part.name, part.index, env, options);
        if (isFunctionCall(part)) {
            const fn = this.fns.get(part.name);
            if (fn) {
                const args = part.args ? splitArgs(this.items(part.args.parts, env, options)) : [];
                return this.call(fn, args, part, options);
            }
            const args = part.args ? joinItems(this.items(part.args.parts, env, options)) : '';
            return text(`${part.name}(${args})`, false, isColorFunction(part.name) ? 'color' : undefined);
        }
        throw new EvalError('Unsupported value.', part);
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
            const sample = sampleOf(tokenType(target));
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
        if (!token.value) throw new EvalError(`Token "${qualifiedName(token)}" has no value.`, node ?? token, true);
        this.tokenStack.push(token);
        try {
            const value = this.value(token.value);
            const type = tokenType(token);
            const typed = value.kind === 'text' && !value.type && type !== 'any'
                ? { ...value, type }
                : value;
            this.tokenCache.set(token, typed);
            return typed;
        } finally {
            this.tokenStack.pop();
        }
    }

    // ------------------------------------------------------------ names

    /** Name lookup: environment (loop variables, parameters) → let → token group → CSS keyword. */
    lookup(name: string, env: Env, node: AstNode, options: EvalOptions = {}): TssValue {
        const bound = env.get(name);
        if (bound) return bound;
        const found = this.field(name, node);
        if (found) return this.fieldValue(found, options);
        const decl = this.lets.get(name);
        if (decl) return this.letValue(decl, node);
        const group = this.groups.get(name);
        if (group) return this.record(group, options, node);
        return text(name);
    }

    /** A field of the class that contains the node (or of its parents). */
    field(name: string, node: AstNode): FoundField | undefined {
        const seen = new Set<StyleClass>();
        for (let cls = AstUtils.getContainerOfType(node, isStyleClass); cls && !seen.has(cls); cls = cls.parent?.ref) {
            seen.add(cls);
            for (const member of cls.members) {
                if (!isFields(member)) continue;
                const field = member.fields.find(f => f.name === name);
                if (field) return { field, owner: cls };
            }
        }
        return undefined;
    }

    fieldValue({ field, owner }: FoundField, options: EvalOptions = {}): TssValue {
        const type = field.type as PrimitiveType;
        if (options.samples) {
            const sample = sampleOf(type);
            if (sample) return sample;
        }
        const fallback = field.default ? `, ${this.valueText(field.default, EMPTY_ENV, options)}` : '';
        return text(`var(${fieldProperty(owner, field)}${fallback})`, false, type === 'any' ? undefined : type);
    }

    /** Is the name bound to something other than a CSS keyword? */
    isBound(name: string, env: Env = EMPTY_ENV): boolean {
        return env.has(name) || this.lets.has(name) || this.groups.has(name);
    }

    record(group: TokenGroup | Interface, options: EvalOptions, node: AstNode): TssValue {
        if (isTokenGroup(group)) {
            return { kind: 'record', name: group.name, entries: group.tokens.filter(t => t.name).map(t => [t.name, this.symbol(t, options, node)]) };
        }
        const implemented = allElements(this.root).some(e => isTheme(e) && e.interface?.ref === group);
        if (!implemented) throw new EvalError(`"${group.name}" has no theme, so it has no values to use here.`, node);
        return { kind: 'record', name: group.name, entries: group.members.filter(m => m.name).map(m => [m.name, this.symbol(m, options, node)]) };
    }

    letValue(decl: LetDecl, node?: AstNode): TssValue {
        const cached = this.letCache.get(decl);
        if (cached) return cached;
        if (this.letStack.includes(decl)) {
            const cycle = [...this.letStack.slice(this.letStack.indexOf(decl)), decl].map(d => d.name).join(' → ');
            throw new EvalError(`"${decl.name}" refers to itself: ${cycle}.`, node ?? decl);
        }
        if (!decl.value) throw new EvalError(`"${decl.name}" has no value.`, decl, true);
        this.letStack.push(decl);
        try {
            const type = toTssType(decl.type);
            const value = coerce(this.expr(decl.value, EMPTY_ENV), type);
            if (type && !matchesType(value, type)) {
                throw new EvalError(`"${decl.name}" is declared as ${describeType(type)}, but its value is "${render(value)}".`, decl.value);
            }
            this.letCache.set(decl, value);
            return value;
        } finally {
            this.letStack.pop();
        }
    }

    index(target: TssValue, name: string, indexExpr: Expression, env: Env, options: EvalOptions): TssValue {
        const index = this.expr(indexExpr, env, options);
        if (target.kind === 'list') {
            if (index.kind !== 'num' || index.unit || !Number.isInteger(index.n)) {
                throw new EvalError(`An index must be a whole number, but got "${render(index)}".`, indexExpr);
            }
            const item = target.items[index.n];
            if (!item) throw new EvalError(`Index ${index.n} is out of range: "${name}" has ${target.items.length} item${target.items.length === 1 ? '' : 's'} (0 to ${target.items.length - 1}).`, indexExpr);
            return item;
        }
        if (target.kind === 'record') {
            const key = index.kind === 'text' ? index.text : render(index);
            const entry = target.entries.find(([k]) => k === key);
            if (!entry) throw new EvalError(`"${name}" has no member "${key}".`, indexExpr);
            return entry[1];
        }
        throw new EvalError(`"${name}" is not a list, so it can't be indexed.`, indexExpr);
    }

    // ------------------------------------------------------------ expressions

    expr(e: Expression, env: Env, options: EvalOptions = {}): TssValue {
        if (isNumberLit(e) || isColorLit(e) || isStringLit(e) || isTokenRef(e)) return this.part(e as unknown as ValuePart, env, options);
        if (isNameExpr(e)) {
            const value = this.lookup(e.name, env, e, options);
            return e.index ? this.index(value, e.name, e.index, env, options) : value;
        }
        if (isArrayExpr(e)) return list(e.items.map(item => this.expr(item, env, options)));
        if (isNegExpr(e)) {
            const v = this.expr(e.operand, env, options);
            if (v.kind === 'num') return num(-v.n, v.unit);
            if (isComputed(v)) return text(`calc(-1 * ${calcOperand(v)})`);
            throw new EvalError(`Cannot negate ${describe(v)}: it is not a number.`, e);
        }
        if (isBinaryExpr(e)) {
            const left = this.expr(e.left, env, options);
            const right = this.expr(e.right, env, options);
            switch (e.op) {
                case '*': return multiply(left, right, e);
                case '/': return divide(left, right, e);
                case '+': return add(left, right, '+', e);
                case '-': return add(left, right, '-', e);
                default: return compare(left, right, e.op, e);
            }
        }
        if (isIfExpr(e)) {
            const condition = this.expr(e.condition, env, options);
            if (condition.kind !== 'bool') {
                throw new EvalError(`The condition of "if" must be a comparison, but "${render(condition)}" is not.`, e.condition);
            }
            if (condition.b) return this.expr(e.then, env, options);
            return e.elseIf ? this.expr(e.elseIf, env, options) : this.expr(e.else!, env, options);
        }
        if (isCallExpr(e)) {
            const fn = this.fns.get(e.name);
            if (!fn) {
                const args = e.args.map(a => render(this.expr(a, env, options))).join(', ');
                return text(`${e.name}(${args})`, false, isColorFunction(e.name) ? 'color' : undefined);
            }
            return this.call(fn, e.args.map(a => ({ value: this.expr(a, env, options), node: a as AstNode })), e, options);
        }
        throw new EvalError('Unsupported expression.', e);
    }

    // ------------------------------------------------------------ functions

    /** Bind arguments to parameters: arity, defaults, types; union-typed values become keywords. */
    bind(owner: string, params: Param[], args: Array<{ value: TssValue; node: AstNode }>, node: AstNode, options: EvalOptions = {}): Map<string, TssValue> {
        const required = params.filter(p => !p.default).length;
        const plural = (n: number) => `${n} argument${n === 1 ? '' : 's'}`;
        if (args.length > params.length) {
            throw new EvalError(`${owner}() takes ${required === params.length ? '' : 'at most '}${plural(params.length)}, but got ${args.length}.`, node);
        }
        if (args.length < required) {
            throw new EvalError(`${owner}() needs ${required === params.length ? '' : 'at least '}${plural(required)}, but got ${args.length}.`, node);
        }
        const env = new Map<string, TssValue>();
        params.forEach((param, i) => {
            const type = toTssType(param.type);
            const value = coerce(i < args.length ? args[i].value : this.expr(param.default!, EMPTY_ENV, options), type);
            if (type && !matchesType(value, type)) {
                throw new EvalError(`Argument "${param.name}" of ${owner}() must be ${aType(type)}, but got "${render(value)}".`, i < args.length ? args[i].node : node);
            }
            env.set(param.name, value);
        });
        return env;
    }

    call(fn: FnDecl, args: Array<{ value: TssValue; node: AstNode }>, node: AstNode, options: EvalOptions = {}): TssValue {
        if (this.callStack.includes(fn)) {
            throw new EvalError(`Function "${fn.name}" calls itself.`, node, true);
        }
        const env = this.bind(fn.name, fn.params, args, node, options);
        this.callStack.push(fn);
        try {
            const returnType = toTssType(fn.returnType);
            const value = coerce(this.expr(fn.body, env, options), returnType);
            if (returnType && !matchesType(value, returnType)) {
                throw new EvalError(`${fn.name}() must return ${aType(returnType)}, but returned "${render(value)}".`, node);
            }
            return value;
        } finally {
            this.callStack.pop();
        }
    }

    // ------------------------------------------------------------ loops

    /** The (key, value) pairs a loop iterates over. */
    iterate(source: ForSource, env: Env): Array<[TssValue, TssValue]> {
        const from = this.expr(source.from, env);
        if (source.op) {
            const to = this.expr(source.to!, env);
            for (const [v, n] of [[from, source.from], [to, source.to!]] as const) {
                if (v.kind !== 'num' || v.unit || !Number.isInteger(v.n)) {
                    throw new EvalError(`Ranges need whole numbers, but got "${render(v)}".`, n);
                }
            }
            const start = (from as { n: number }).n;
            const end = (to as { n: number }).n + (source.op === '..=' ? 1 : 0);
            if (end - start > MAX_ITERATIONS) {
                throw new EvalError(`This loop would run ${end - start} times; the limit is ${MAX_ITERATIONS}.`, source);
            }
            const out: Array<[TssValue, TssValue]> = [];
            for (let i = start; i < end; i++) out.push([num(i - start), num(i)]);
            return out;
        }
        if (from.kind === 'list') return from.items.map((item, i) => [num(i), item]);
        if (from.kind === 'record') return from.entries.map(([k, v]) => [text(k), v]);
        const kind = typeOfValue(from);
        throw new EvalError(`Cannot loop over "${render(from)}"${kind ? ` (${kind})` : ''}: use a list, a token group or a range like 1..=4.`, source.from);
    }

    /** `p-${name}` → p-sm */
    template(template: string, env: Env, node: AstNode): string {
        return template.slice(1, -1).replace(/\$\{\s*([^}]*?)\s*\}/g, (_, name: string) => {
            const value = env.get(name);
            if (!value) {
                throw new EvalError(`Unknown loop variable "${name}" in the class name.${env.size ? ` Loop variables here: ${[...env.keys()].join(', ')}.` : ''}`, node);
            }
            if (value.kind === 'num') return formatNumber(value.n) + value.unit.replace('%', 'pct');
            if (value.kind === 'text') return value.text;
            throw new EvalError(`"${name}" can't be part of a class name: it is ${value.kind === 'list' ? 'a list' : 'not text'}.`, node);
        });
    }
}

export interface FoundField {
    field: Field;
    owner: StyleClass;
}

/** `--progress-value` for field `value` of class `Progress`. */
export function fieldProperty(owner: StyleClass, field: Field): string {
    return customProperty(owner.name ?? 'generated', field.name);
}

/** A token's type: its own, else its group's. Untyped tokens (an error) act as "any". */
export function tokenType(token: TokenDef): PrimitiveType {
    return (token.type ?? token.$container?.type ?? 'any') as PrimitiveType;
}

export function qualifiedName(token: TokenDef | ValueSymbol): string {
    return `${token.$container.name}.${token.name}`;
}

/** Function arguments in a value: split at commas; one part keeps its value. */
function splitArgs(items: Item[]): Array<{ value: TssValue; node: AstNode }> {
    const groups: Item[][] = [[]];
    for (const item of items) {
        if (item.sep === ',') groups.push([]);
        else groups[groups.length - 1].push(item);
    }
    if (groups.length === 1 && groups[0].length === 0) return [];
    return groups.map(g => ({
        value: g.length === 1 && g[0].value ? g[0].value : text(joinItems(g)),
        node: g[0]?.node
    }));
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
