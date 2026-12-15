/**
 * The resolved style model: inheritance, body merging, selectors.
 * Built once per stylesheet and shared by the validator and the generator.
 */
import type { AstNode } from 'langium';
import {
    type ClassMember, type Declaration, type Interface, type StyleClass, type Stylesheet, type Theme,
    type NestedRule, type VariantAxis, type VariantCase, type Variants,
    isDeclaration, isMediaRule, isNestedRule, isStyleClass, isTheme, isVariants
} from './generated/ast.js';
import { GrammarUtils } from 'langium';
import { type Env, EMPTY_ENV, Evaluator } from './evaluate.js';
import { didYouMean, kebab } from './types.js';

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
    /** Media queries from outermost to innermost. */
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
}

export interface Problem {
    node: AstNode;
    message: string;
    severity: 'error' | 'warning';
    property?: string;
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
}

/** The selectors of a nested rule, as written (whitespace collapsed). */
export function selectorTexts(rule: NestedRule): string[] {
    const nodes = GrammarUtils.findNodesForProperty(rule.$cstNode, 'selectors');
    return nodes.map(n => normalizeSelector(n.text));
}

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
    readonly problems: Problem[] = [];
    readonly themes = new Map<Interface, Theme[]>();
    /** Interfaces that some class implements (contracts). */
    readonly contracts = new Set<Interface>();
    private readonly resolved = new Map<StyleClass, ResolvedClass>();
    private readonly resolving = new Set<StyleClass>();

    constructor(readonly root: Stylesheet, readonly evaluator: Evaluator = new Evaluator(root)) {
        for (const element of root.elements) {
            if (isTheme(element) && element.interface?.ref) {
                const list = this.themes.get(element.interface.ref) ?? [];
                list.push(element);
                this.themes.set(element.interface.ref, list);
            }
            if (isStyleClass(element)) {
                for (const ref of element.interfaces) if (ref.ref) this.contracts.add(ref.ref);
            }
        }
        for (const element of root.elements) {
            if (isStyleClass(element)) {
                const cls = this.resolveClass(element);
                if (cls) this.classes.push(cls);
            }
        }
    }

    report(node: AstNode, message: string, severity: Problem['severity'] = 'error', property?: string) {
        this.problems.push({ node, message, severity, property });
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
            const cls = this.buildClass(node, node.name, EMPTY_ENV, parent);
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
        const cls: ResolvedClass = { name, cssName: kebab(name), node, env, parent, rules, axes, variantRules: new Map() };
        this.addMembers(cls, node.members, { selectors: ['&'], media: [], env, rules });
        this.buildVariantRules(cls);
        return cls;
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

    addMembers(cls: ResolvedClass, members: ClassMember[], ctx: Context) {
        for (const member of members) {
            if (isDeclaration(member)) {
                if (!member.property || !member.value) continue;
                const rule = this.rule(ctx, member);
                const property = member.property;
                rule.decls.set(property, { property, decl: member, env: ctx.env, reportAt: ctx.reportAt ?? member });
            } else if (isVariants(member)) {
                if (ctx.nested) {
                    this.report(ctx.reportAt ?? member, 'Variants must be written directly in the class body.');
                    continue;
                }
                this.addVariants(cls, member, ctx.env);
            } else if (isNestedRule(member)) {
                const selectors = composeSelectors(ctx.selectors, selectorTexts(member));
                this.addMembers(cls, member.members, { ...ctx, selectors, nested: true, node: member });
            } else if (isMediaRule(member)) {
                if (!member.query) continue;
                const media = [...ctx.media, this.evaluator.lenientMediaText(member.query, ctx.env)];
                this.addMembers(cls, member.members, { ...ctx, media, nested: true, node: member });
            }
        }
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

const models = new WeakMap<Stylesheet, Model>();

/** The model of a stylesheet, built once per parse. */
export function getModel(root: Stylesheet): Model {
    let model = models.get(root);
    if (!model) {
        model = new Model(root);
        models.set(root, model);
    }
    return model;
}
