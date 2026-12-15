/**
 * The resolved style model: inheritance, body merging, selectors.
 * Built once per stylesheet and shared by the validator and the generator.
 */
import { type AstNode, AstUtils } from 'langium';
import {
    type ClassMember, type Declaration, type ForLoop, type GlobalRule, isGlobalBlock, isLayerBlock, type Interface, type MediaQuery, type Mixin, type StyleClass,
    type Stylesheet, type Theme, type NestedRule, type UseMixin, type VariantAxis, type VariantCase, type Variants,
    isContainerRule, isDeclaration, isFields, isForLoop, isMediaRule, isNestedRule, isStyleClass, isSupportsRule, isTheme, isUseMixin, isVariants, type AtRule
} from './generated/ast.js';
import { GrammarUtils } from 'langium';
import { type Env, EMPTY_ENV, EvalError, Evaluator, MAX_ITERATIONS } from './evaluate.js';
import { didYouMean, kebab, render, type TssValue } from './types.js';
import { allElements, importedSheets } from './imports.js';

// ---------------------------------------------------------------- names and selectors

export { kebab } from './types.js';

export function normalizeSelector(selector: string): string {
    return selector.replace(/\s+/g, ' ').trim();
}

/** Split a selector list at top-level commas (not inside (), [] or quotes). */
export function splitSelectorList(list: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let quote = '';
    let current = '';
    for (const ch of list) {
        if (quote) {
            if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
            quote = ch;
        } else if (ch === '(' || ch === '[') {
            depth++;
        } else if (ch === ')' || ch === ']') {
            depth--;
        } else if (ch === ',' && depth === 0) {
            out.push(normalizeSelector(current));
            current = '';
            continue;
        }
        current += ch;
    }
    out.push(normalizeSelector(current));
    return out.filter(s => s.length > 0);
}

/** Replace `&` in every child selector by every parent selector (cross product). */
export function composeSelectors(parents: string[], children: string[]): string[] {
    const out: string[] = [];
    for (const parent of parents) {
        for (const child of children) {
            out.push(child.includes('&') ? child.split('&').join(parent) : `${parent} ${child}`);
        }
    }
    return out;
}

// ---------------------------------------------------------------- model types

export interface DeclEntry {
    property: string;
    decl: Declaration;
    env: Env;
    /** The node to report problems on (a `use` for mixin declarations). */
    reportAt: AstNode;
}

export interface RuleEntry {
    /** At-rule preludes (`@media (…)`, `@container …`, `@supports …`) from outermost to innermost. */
    media: string[];
    /** Selector list relative to the class: `&`, `&:hover, &:focus-visible` … */
    selectors: string[];
    decls: Map<string, DeclEntry>;
    /** The node that introduced this rule (for messages). */
    node: AstNode;
}

export interface VariantCaseEntry {
    name: string;
    node: VariantCase;
    env: Env;
}

export interface ResolvedAxis {
    name: string;
    /** data-size */
    attribute: string;
    options: string[];
    /** For .d.ts: the alias name or the inline union. */
    typeText: string;
    default?: string;
    /** The axis that declared the type. */
    node: VariantAxis;
    cases: VariantCaseEntry[];
}

export interface ResolvedClass {
    /** TSS name (template names already expanded). */
    name: string;
    /** CSS class name, kebab-cased. */
    cssName: string;
    node: StyleClass;
    env: Env;
    parent?: ResolvedClass;
    rules: Map<string, RuleEntry>;
    axes: Map<string, ResolvedAxis>;
    /** Rules from variant cases; printed after the plain rules. */
    variantRules: Map<string, RuleEntry>;
    /** The cascade layer, for classes in an `@layer` block. */
    layer?: string;
}

/** A rule of a `global { … }` block: base styles for elements. */
export interface ResolvedGlobal {
    node: GlobalRule;
    /** The selectors as written: `body`, `h1, h2` … */
    selectors: string[];
    rules: Map<string, RuleEntry>;
    layer?: string;
}

/** The `@layer` block a class or global rule is written in. */
export function layerOf(node: AstNode): string | undefined {
    return AstUtils.getContainerOfType(node, isLayerBlock)?.name;
}

export interface Problem {
    node: AstNode;
    message: string;
    severity: 'error' | 'warning';
    property?: string;
    /** The loop iteration, e.g. "name = sm, size = 4px". */
    when?: string;
}

/** Code from loops and mixins, to check with its real values. */
export interface Expansion {
    node: Declaration | MediaQuery;
    env: Env;
    /** Report here instead of at the node (the `use` of a mixin). */
    reportAt?: AstNode;
    /** "In pad(): " */
    prefix: string;
    when?: string;
}

export interface Context {
    selectors: string[];
    media: string[];
    env: Env;
    rules: Map<string, RuleEntry>;
    /** Problems are reported here instead (a `use`). */
    reportAt?: AstNode;
    /** Variants may only appear directly in the class body. */
    nested?: boolean;
    /** The nested rule, media rule or variant case that opened this context. */
    node?: AstNode;
    /** "In pad(): " inside mixins. */
    prefix?: string;
    /** Mixins being applied, outermost first. */
    mixins?: Mixin[];
}

/** The selectors of a nested or global rule, as written (whitespace collapsed). */
export function selectorTexts(rule: NestedRule | GlobalRule): string[] {
    const nodes = GrammarUtils.findNodesForProperty(rule.$cstNode, 'selectors');
    return nodes.map(n => normalizeSelector(n.text));
}

export const isAtRule = (node: unknown): node is AtRule => isMediaRule(node) || isContainerRule(node) || isSupportsRule(node);
export const atKeyword = (rule: AtRule) => (isMediaRule(rule) ? '@media' : isContainerRule(rule) ? '@container' : '@supports');

export const ruleKey = (media: string[], selectors: string[]) => media.join('\u0001') + '\u0000' + selectors.join(', ');
export const BASE_KEY = ruleKey([], ['&']);

const unquoteOption = (s: string) => s.slice(1, -1);

export function caseSelectors(attribute: string, option: string, isDefault: boolean): string[] {
    const exact = `&[${attribute}="${option}"]`;
    return isDefault ? [`&:not([${attribute}])`, exact] : [exact];
}

// ---------------------------------------------------------------- model

export class Model {
    readonly classes: ResolvedClass[] = [];
    readonly globals: ResolvedGlobal[] = [];
    readonly problems: Problem[] = [];
    readonly themes = new Map<Interface, Theme[]>();
    /** Interfaces that some class implements (contracts). */
    readonly contracts = new Set<Interface>();
    private readonly resolved = new Map<StyleClass, ResolvedClass>();
    private readonly resolving = new Set<StyleClass>();

    readonly expansions: Expansion[] = [];
    private when?: string;
    private readonly cssNames = new Map<string, string>();

    constructor(readonly root: Stylesheet, readonly evaluator: Evaluator = new Evaluator(root)) {
        // Imported files come first: their classes and themes are part of the output.
        const elements = allElements(root);
        for (const element of elements) {
            if (isTheme(element) && element.interface?.ref) {
                const list = this.themes.get(element.interface.ref) ?? [];
                list.push(element);
                this.themes.set(element.interface.ref, list);
            }
            if (isStyleClass(element)) {
                for (const ref of element.interfaces) if (ref.ref) this.contracts.add(ref.ref);
                if (element.name) this.cssNames.set(kebab(element.name), element.name);
            }
        }
        for (const element of elements) {
            if (isStyleClass(element)) {
                if (!element.name) {
                    this.report(element, 'Template names like `p-${name}` only work inside a loop.', 'error', 'template');
                    continue;
                }
                const cls = this.resolveClass(element);
                if (cls) this.classes.push(cls);
            } else if (isForLoop(element)) {
                this.expandLoop(element, EMPTY_ENV, []);
            } else if (isGlobalBlock(element)) {
                for (const rule of element.rules) this.globals.push(this.buildGlobal(rule));
            }
        }
    }

    report(node: AstNode, message: string, severity: Problem['severity'] = 'error', property?: string) {
        this.problems.push({ node, message, severity, property, when: this.when });
    }

    private reportIn(ctx: Context, node: AstNode, message: string, property?: string) {
        if (ctx.reportAt) this.report(ctx.reportAt, (ctx.prefix ?? '') + message);
        else this.report(node, message, 'error', property);
    }

    /** The default theme of an interface: the one marked `default`, else the first. */
    defaultTheme(iface: Interface): Theme | undefined {
        const themes = this.themes.get(iface) ?? [];
        return themes.find(t => t.default) ?? themes[0];
    }

    /** Resolve a static class (with its parents). Undefined for inheritance cycles. */
    resolveClass(node: StyleClass): ResolvedClass | undefined {
        const done = this.resolved.get(node);
        if (done) return done;
        if (this.resolving.has(node)) return undefined;
        this.resolving.add(node);
        try {
            const parentNode = node.parent?.ref;
            const parent = parentNode ? this.resolveClass(parentNode) : undefined;
            const cls = this.buildClass(node, node.name ?? '', EMPTY_ENV, parent);
            this.resolved.set(node, cls);
            return cls;
        } finally {
            this.resolving.delete(node);
        }
    }

    buildClass(node: StyleClass, name: string, env: Env, parent: ResolvedClass | undefined): ResolvedClass {
        const rules = new Map<string, RuleEntry>();
        if (parent) {
            for (const [key, rule] of parent.rules) rules.set(key, { ...rule, decls: new Map(rule.decls) });
        }
        const axes = new Map<string, ResolvedAxis>();
        if (parent) {
            for (const [key, axis] of parent.axes) axes.set(key, { ...axis, cases: [...axis.cases] });
        }
        const cls: ResolvedClass = { name, cssName: kebab(name), node, env, parent, rules, axes, variantRules: new Map(), layer: layerOf(node) };
        this.addMembers(cls, node.members, { selectors: ['&'], media: [], env, rules });
        this.buildVariantRules(cls);
        return cls;
    }

    buildGlobal(node: GlobalRule): ResolvedGlobal {
        const rules = new Map<string, RuleEntry>();
        const global: ResolvedGlobal = { node, selectors: selectorTexts(node), rules, layer: layerOf(node) };
        this.addMembers(undefined, node.members, { selectors: ['&'], media: [], env: EMPTY_ENV, rules, node });
        return global;
    }

    rule(ctx: Context, node: AstNode): RuleEntry {
        const key = ruleKey(ctx.media, ctx.selectors);
        let rule = ctx.rules.get(key);
        if (!rule) {
            rule = { media: ctx.media, selectors: ctx.selectors, decls: new Map(), node: ctx.node ?? node };
            ctx.rules.set(key, rule);
        }
        return rule;
    }

    /** Add members to the rules of a class, or of a global rule when `cls` is undefined. */
    addMembers(cls: ResolvedClass | undefined, members: ClassMember[], ctx: Context) {
        for (const member of members) {
            if (isDeclaration(member)) {
                if (!member.property || !member.value) continue;
                const rule = this.rule(ctx, member);
                const property = member.property;
                rule.decls.set(property, { property, decl: member, env: ctx.env, reportAt: ctx.reportAt ?? member });
                if (ctx.reportAt || this.when) {
                    this.expansions.push({ node: member, env: ctx.env, reportAt: ctx.reportAt, prefix: ctx.prefix ?? '', when: this.when });
                }
            } else if (isUseMixin(member)) {
                this.useMixin(cls, member, ctx);
            } else if (isFields(member)) {
                if (!cls) this.reportIn(ctx, member, 'Fields belong to a class: global rules can\'t have them.');
                else if (ctx.mixins?.length) this.reportIn(ctx, member, 'Mixins can\'t declare fields: put them in the class.');
                else if (ctx.nested) this.report(ctx.reportAt ?? member, 'Fields must be written directly in the class body.');
                else if (cls.node.template) this.report(member, 'Generated classes can\'t have fields yet.');
            } else if (isVariants(member)) {
                if (!cls) {
                    this.reportIn(ctx, member, 'Variants belong to a class: global rules can\'t have them.');
                    continue;
                }
                if (ctx.mixins?.length) {
                    this.reportIn(ctx, member, 'Mixins can\'t declare variants: put them in the class.');
                    continue;
                }
                if (ctx.nested) {
                    this.report(ctx.reportAt ?? member, 'Variants must be written directly in the class body.');
                    continue;
                }
                this.addVariants(cls, member, ctx.env);
            } else if (isNestedRule(member)) {
                const selectors = composeSelectors(ctx.selectors, selectorTexts(member));
                this.addMembers(cls, member.members, { ...ctx, selectors, nested: true, node: member });
            } else if (isAtRule(member)) {
                if (!member.query) continue;
                if (ctx.reportAt || this.when) {
                    this.expansions.push({ node: member.query, env: ctx.env, reportAt: ctx.reportAt, prefix: ctx.prefix ?? '', when: this.when });
                }
                const media = [...ctx.media, `${atKeyword(member)} ${this.evaluator.lenientMediaText(member.query, ctx.env)}`];
                this.addMembers(cls, member.members, { ...ctx, media, nested: true, node: member });
            }
        }
    }

    // ------------------------------------------------------------ mixins

    /** Apply a mixin where `use` is written, so later declarations override it. */
    private useMixin(cls: ResolvedClass | undefined, use: UseMixin, ctx: Context) {
        const mixin = use.mixin?.ref;
        const stack = ctx.mixins ?? [];
        if (!mixin || stack.includes(mixin)) return; // unknown (linker) or a cycle (program checks)
        let env: Env;
        try {
            const args = use.args.map(a => ({ value: this.evaluator.expr(a, ctx.env), node: a as AstNode }));
            env = this.evaluator.bind(mixin.name, mixin.params, args, use);
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            if (!e.silent) this.reportIn(ctx, e.node ?? use, e.message);
            return;
        }
        this.addMembers(cls, mixin.members, {
            ...ctx,
            env,
            reportAt: ctx.reportAt ?? use,
            prefix: (ctx.prefix ?? '') + `In ${mixin.name}(): `,
            mixins: [...stack, mixin]
        });
    }

    // ------------------------------------------------------------ loops

    private expandLoop(loop: ForLoop, env: Env, labels: string[]) {
        if (!loop.source || !loop.value) return;
        let pairs: Array<[TssValue, TssValue]>;
        try {
            pairs = this.evaluator.iterate(loop.source, env);
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            if (!e.silent) this.report(e.node ?? loop.source, e.message);
            return;
        }
        if (pairs.length > MAX_ITERATIONS) {
            this.report(loop.source, `This loop would run ${pairs.length} times; the limit is ${MAX_ITERATIONS}.`);
            return;
        }
        const outer = this.when;
        try {
            for (const [key, value] of pairs) {
                const inner = new Map(env);
                const label = [...labels];
                if (loop.key) {
                    inner.set(loop.key, key);
                    label.push(`${loop.key} = ${render(key)}`);
                }
                inner.set(loop.value, value);
                label.push(`${loop.value} = ${value.kind === 'record' ? value.name : render(value)}`);
                for (const element of loop.body) {
                    this.when = label.join(', ');
                    if (isForLoop(element)) this.expandLoop(element, inner, label);
                    else if (isStyleClass(element)) this.expandClass(element, inner);
                }
            }
        } finally {
            this.when = outer;
        }
    }

    private expandClass(node: StyleClass, env: Env) {
        if (!node.template) {
            this.report(node, `Classes inside a loop need a template name like \`${node.name}-\${${[...env.keys()].pop() ?? 'name'}}\`, or every iteration would create the same class.`, 'error', 'name');
            return;
        }
        let name: string;
        try {
            name = this.evaluator.template(node.template, env, node);
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            this.report(node, e.message, 'error', 'template');
            return;
        }
        if (node.interfaces.length) {
            this.report(node, 'Generated classes can\'t use "implements" yet.', 'error', 'interfaces');
        }
        const cssName = kebab(name);
        const existing = this.cssNames.get(cssName);
        if (existing !== undefined) {
            this.report(node, existing === name
                ? `Class name "${cssName}" is generated more than once.`
                : `Generated class "${cssName}" has the same CSS name as class "${existing}".`, 'error', 'template');
            return;
        }
        this.cssNames.set(cssName, name);
        const parent = node.parent?.ref ? this.resolveClass(node.parent.ref) : undefined;
        this.classes.push(this.buildClass(node, name, env, parent));
    }

    // ------------------------------------------------------------ variants

    private addVariants(cls: ResolvedClass, variants: Variants, env: Env) {
        const own = new Set<string>();
        for (const axis of variants.axes) {
            if (!axis.name) continue;
            if (own.has(axis.name)) {
                this.report(axis, `Duplicate variant "${axis.name}" in "${cls.name}".`, 'error', 'name');
                continue;
            }
            own.add(axis.name);
            const inherited = cls.axes.get(axis.name);
            let options: string[] | undefined;
            let typeText = '';
            if (axis.alias) {
                const alias = axis.alias.ref;
                if (!alias) continue;
                options = alias.options.map(unquoteOption);
                typeText = alias.name;
            } else if (axis.options.length) {
                options = axis.options.map(unquoteOption);
                typeText = options.map(o => JSON.stringify(o)).join(' | ');
                const seen = new Set<string>();
                for (const option of options) {
                    if (seen.has(option)) this.report(axis, `Duplicate option "${option}" in variant "${axis.name}".`, 'error', 'options');
                    seen.add(option);
                }
                options = [...seen];
            }
            const declaresType = options !== undefined;
            if (!options) {
                if (!inherited) {
                    this.report(axis, `Variant "${axis.name}" needs a type, like ${axis.name}: "sm" | "lg" { … }.`, 'error', 'name');
                    continue;
                }
                options = inherited.options;
                typeText = inherited.typeText;
            }
            let defaultOption = axis.default ? unquoteOption(axis.default) : declaresType ? undefined : inherited?.default;
            if (defaultOption !== undefined && !options.includes(defaultOption)) {
                this.report(axis, `Default "${defaultOption}" is not an option of variant "${axis.name}".${didYouMean(defaultOption, options)}`, 'error', 'default');
                defaultOption = undefined;
            }
            const cases = (inherited?.cases ?? []).filter(c => options!.includes(c.name));
            const ownCases = new Set<string>();
            for (const variantCase of axis.cases) {
                if (!variantCase.name) continue;
                if (!options.includes(variantCase.name)) {
                    this.report(variantCase, `Variant "${axis.name}" has no option "${variantCase.name}".${didYouMean(variantCase.name, options)}`, 'error', 'name');
                    continue;
                }
                if (ownCases.has(variantCase.name)) {
                    this.report(variantCase, `Duplicate case "${variantCase.name}" in variant "${axis.name}".`, 'error', 'name');
                    continue;
                }
                ownCases.add(variantCase.name);
                cases.push({ name: variantCase.name, node: variantCase, env });
            }
            if (declaresType) {
                const missing = options.filter(o => !cases.some(c => c.name === o));
                if (missing.length) {
                    const list = missing.map(m => `"${m}"`).join(', ');
                    const add = missing.map(m => `${m} { }`).join(' ');
                    this.report(axis, `Variant "${axis.name}" needs a case for every option: missing ${list}. Add "${add}".`, 'error', 'name');
                }
            }
            cls.axes.set(axis.name, {
                name: axis.name,
                attribute: `data-${kebab(axis.name)}`,
                options,
                typeText,
                default: defaultOption,
                node: declaresType ? axis : inherited!.node,
                cases
            });
        }
    }

    private buildVariantRules(cls: ResolvedClass) {
        for (const axis of cls.axes.values()) {
            for (const option of axis.options) {
                const selectors = caseSelectors(axis.attribute, option, option === axis.default);
                for (const c of axis.cases.filter(c => c.name === option)) {
                    this.addMembers(cls, c.node.members, { selectors, media: [], env: c.env, rules: cls.variantRules, nested: true, node: c.node });
                }
            }
        }
    }

    /** All classes in the chain from the root ancestor to this class. */
    static chain(cls: ResolvedClass): ResolvedClass[] {
        const out: ResolvedClass[] = [];
        for (let c: ResolvedClass | undefined = cls; c; c = c.parent) out.unshift(c);
        return out;
    }
}

/** A cycle through `start` (start first), or undefined. */
export function findCycle<T>(start: T, next: (t: T) => T[]): T[] | undefined {
    const path: T[] = [];
    const visited = new Set<T>();
    const visit = (t: T): T[] | undefined => {
        if (t === start && path.length > 0) return [...path];
        if (visited.has(t)) return undefined;
        visited.add(t);
        path.push(t);
        for (const n of next(t)) {
            const found = visit(n);
            if (found) return found;
        }
        path.pop();
        return undefined;
    };
    return visit(start);
}

const models = new WeakMap<Stylesheet, { model: Model; imported: Stylesheet[] }>();

/** The model of a stylesheet, built once per parse. */
export function getModel(root: Stylesheet): Model {
    const imported = importedSheets(root);
    const cached = models.get(root);
    if (cached && cached.imported.length === imported.length && cached.imported.every((s, i) => s === imported[i])) return cached.model;
    const model = new Model(root);
    models.set(root, { model, imported });
    return model;
}

/** Drop a cached model, after the file's links changed. */
export function forgetModel(root: Stylesheet): void {
    models.delete(root);
}
