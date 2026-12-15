/**
 * The resolved style model: inheritance, body merging, selectors.
 * Built once per stylesheet and shared by the validator and the generator.
 */
import type { AstNode } from 'langium';
import {
    type ClassMember, type Declaration, type StyleClass, type Stylesheet,
    isDeclaration, isStyleClass
} from './generated/ast.js';
import { type Env, EMPTY_ENV, Evaluator } from './evaluate.js';

// ---------------------------------------------------------------- names and selectors

/** DangerButton → danger-button, HTTPError → http-error, p-sm stays p-sm. */
export function kebab(name: string): string {
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .replace(/_/g, '-')
        .toLowerCase();
}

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

export interface ResolvedClass {
    /** TSS name (template names already expanded). */
    name: string;
    /** CSS class name, kebab-cased. */
    cssName: string;
    node: StyleClass;
    env: Env;
    parent?: ResolvedClass;
    rules: Map<string, RuleEntry>;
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
    reportAt?: AstNode;
}

const ruleKey = (media: string[], selectors: string[]) => media.join('\u0001') + '\u0000' + selectors.join(', ');

// ---------------------------------------------------------------- model

export class Model {
    readonly classes: ResolvedClass[] = [];
    readonly problems: Problem[] = [];
    private readonly resolved = new Map<StyleClass, ResolvedClass>();
    private readonly resolving = new Set<StyleClass>();

    constructor(readonly root: Stylesheet, readonly evaluator: Evaluator = new Evaluator(root)) {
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
            for (const [key, rule] of parent.rules) {
                rules.set(key, { ...rule, decls: new Map(rule.decls) });
            }
        }
        const cls: ResolvedClass = { name, cssName: kebab(name), node, env, parent, rules };
        this.addMembers(cls, node.members, { selectors: ['&'], media: [], env });
        return cls;
    }

    rule(cls: ResolvedClass, ctx: Context, node: AstNode): RuleEntry {
        const key = ruleKey(ctx.media, ctx.selectors);
        let rule = cls.rules.get(key);
        if (!rule) {
            rule = { media: ctx.media, selectors: ctx.selectors, decls: new Map(), node };
            cls.rules.set(key, rule);
        }
        return rule;
    }

    addMembers(cls: ResolvedClass, members: ClassMember[], ctx: Context) {
        for (const member of members) {
            if (isDeclaration(member) && member.property && member.value) {
                const rule = this.rule(cls, ctx, member);
                const property = member.property;
                // A redeclared property moves to its new position only within the same class.
                rule.decls.set(property, { property, decl: member, env: ctx.env, reportAt: ctx.reportAt ?? member });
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
