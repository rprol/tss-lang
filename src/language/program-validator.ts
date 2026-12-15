/**
 * let / function / mixin / use / for checks, and checks of expanded code
 * (loops and mixins) with real values.
 */
import { AstUtils, type AstNode } from 'langium';
import {
    type FnDecl, type Mixin, type Param, type Stylesheet, type ValuePart,
    isCallExpr, isFnDecl, isFunctionCall, isForLoop, isIdent, isLetDecl, isMixin, isUseMixin
} from './generated/ast.js';
import { EMPTY_ENV, EvalError, toTssType } from './evaluate.js';
import { findCycle, type Model, type Problem } from './model.js';
import { describeType, matchesType, render, sampleOfType, type TssValue } from './types.js';

export type ProblemSink = (problem: Problem) => void;

export function checkPrograms(root: Stylesheet, model: Model, sink: ProblemSink) {
    const report = (node: AstNode, message: string, property?: string) => sink({ node, message, severity: 'error', property });
    const evaluator = model.evaluator;

    for (const element of root.elements) {
        if (isLetDecl(element)) {
            try {
                evaluator.letValue(element);
            } catch (e) {
                if (!(e instanceof EvalError)) throw e;
                if (!e.silent) report(e.node ?? element, e.message);
            }
        } else if (isFnDecl(element)) {
            checkParams(element.name, element.params, model, report);
            checkFunctionBody(element, model, report);
        } else if (isMixin(element)) {
            checkParams(element.name, element.params, model, report);
        }
    }

    for (const loop of AstUtils.streamAst(root).filter(isForLoop)) {
        if (loop.key && loop.key === loop.value) report(loop, `Loop variables must have different names, but both are "${loop.key}".`, 'value');
    }

    // Recursion and mixin cycles.
    const fns = root.elements.filter(isFnDecl);
    const reportedFns = new Set<FnDecl>();
    for (const fn of fns) {
        if (reportedFns.has(fn)) continue;
        const cycle = findCycle(fn, f => AstUtils.streamAst(f.body ?? f).filter(isCallExpr)
            .map(c => evaluator.fns.get(c.name)).filter((x): x is FnDecl => !!x).toArray());
        if (cycle) {
            cycle.forEach(f => reportedFns.add(f));
            report(fn, `Function "${fn.name}" calls itself: ${[...cycle, cycle[0]].map(f => f.name).join(' → ')}. Recursion is not supported.`, 'name');
        }
    }
    const reportedMixins = new Set<Mixin>();
    for (const mixin of root.elements.filter(isMixin)) {
        if (reportedMixins.has(mixin)) continue;
        const cycle = findCycle(mixin, m => AstUtils.streamAst(m).filter(isUseMixin)
            .map(u => u.mixin?.ref).filter((x): x is Mixin => !!x).toArray());
        if (cycle) {
            cycle.forEach(m => reportedMixins.add(m));
            report(mixin, `Mixin "${mixin.name}" uses itself: ${[...cycle, cycle[0]].map(m => m.name).join(' → ')}.`, 'name');
        }
    }
}

function checkParams(owner: string, params: Param[], model: Model, report: (node: AstNode, message: string, property?: string) => void) {
    const seen = new Set<string>();
    for (const param of params) {
        if (seen.has(param.name)) report(param, `Duplicate parameter "${param.name}" in ${owner}().`, 'name');
        seen.add(param.name);
        if (!param.default) continue;
        const type = toTssType(param.type);
        try {
            const value = model.evaluator.expr(param.default, EMPTY_ENV);
            const shown = type?.kind === 'union' && value.kind === 'text' ? value.text : undefined;
            if (type && !matchesType(shown !== undefined ? { kind: 'text', text: shown } : value, type)) {
                report(param.default, `The default of "${param.name}" in ${owner}() must be ${describeType(type)}, but is "${render(value)}".`);
            }
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            if (!e.silent) report(e.node ?? param, e.message);
        }
    }
}

/** Run the body once with sample values of the parameter types, so unit errors show without a call. */
function checkFunctionBody(fn: FnDecl, model: Model, report: (node: AstNode, message: string, property?: string) => void) {
    if (!fn.body) return;
    const env = new Map<string, TssValue>();
    for (const param of fn.params) {
        let value: TssValue | undefined;
        const type = toTssType(param.type);
        if (type) value = sampleOfType(type);
        if (!value && param.default) {
            try {
                value = model.evaluator.expr(param.default, EMPTY_ENV);
            } catch {
                return;
            }
        }
        if (!value) return; // untyped parameter without default: nothing to sample
        env.set(param.name, value);
    }
    try {
        model.evaluator.expr(fn.body, env);
    } catch (e) {
        if (!(e instanceof EvalError)) throw e;
        if (e.silent || /must return/.test(e.message)) return;
        const samples = [...env].map(([k, v]) => `${k} = ${render(v)}`).join(', ');
        report(e.node ?? fn, `${e.message}${samples ? ` (checked with ${samples})` : ''}`);
    }
}

// ---------------------------------------------------------------- names in values

/** Loop variables, parameters, lets and token groups are not hard-coded values. */
export function isBoundPart(model: Model) {
    return (part: ValuePart): boolean => {
        if (isFunctionCall(part)) return model.evaluator.fns.has(part.name);
        if (!isIdent(part)) return false;
        const name = part.name;
        if (model.evaluator.isBound(name)) return true;
        for (let n: AstNode | undefined = part.$container; n; n = n.$container) {
            if (isForLoop(n) && (n.key === name || n.value === name)) return true;
            if ((isMixin(n) || isFnDecl(n)) && n.params.some(p => p.name === name)) return true;
        }
        return false;
    };
}

/** Not inside a loop or mixin: those are checked when they are expanded. */
export function isStatic(node: AstNode): boolean {
    for (let n: AstNode | undefined = node; n; n = n.$container) {
        if (isForLoop(n) || isMixin(n)) return false;
    }
    return true;
}

// ---------------------------------------------------------------- reporting

/**
 * Report problems; those from loop iterations once per source line,
 * with the first iteration: "(when name = sm, size = 4px, and 1 more)".
 */
export function flushProblems(problems: Problem[], emit: (p: Problem) => void) {
    const seen = new Set<string>();
    const byLine = new Map<string, Problem[]>();
    const order: Array<Problem | string> = [];
    for (const p of problems) {
        if (p.when === undefined) {
            const key = `${p.node.$cstNode?.offset}:${p.message}`;
            if (seen.has(key)) continue;
            seen.add(key);
            order.push(p);
            continue;
        }
        const key = `${p.node.$cstNode?.range.start.line}`;
        const group = byLine.get(key);
        if (group) group.push(p);
        else {
            byLine.set(key, [p]);
            order.push(key);
        }
    }
    for (const item of order) {
        if (typeof item !== 'string') {
            emit(item);
            continue;
        }
        const group = byLine.get(item)!;
        const first = group[0];
        const others = new Set(group.map(p => p.when)).size - 1;
        emit({ ...first, message: `${first.message} (when ${first.when}${others ? `, and ${others} more` : ''})` });
    }
}
