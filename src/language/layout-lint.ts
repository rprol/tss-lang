/**
 * Layout checks: warnings for declarations that can't have an effect,
 * given every `display` value the class can have.
 *
 * A class is only checked when it declares `display` itself (or inherits
 * it): markup can combine classes, so a class without `display` may well
 * be a flex container through another one.
 */
import { AstUtils, type AstNode } from 'langium';
import { isStyleClass } from './generated/ast.js';
import type { Model, ResolvedClass } from './model.js';

export type LayoutReport = (node: AstNode, message: string, severity: 'warning', property?: string) => void;

const FLEX_ONLY = ['flex-direction', 'flex-wrap', 'flex-flow'];
const GRID_ONLY = [
    'grid-template', 'grid-template-columns', 'grid-template-rows', 'grid-template-areas',
    'grid-auto-flow', 'grid-auto-columns', 'grid-auto-rows'
];
const GAPS = ['gap', 'row-gap', 'column-gap'];
const MULTI_COLUMN = ['columns', 'column-count', 'column-width'];
const SIZES = ['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'aspect-ratio'];
/** Boxes that `vertical-align` does not apply to. */
const BLOCK_LEVEL = ['block', 'flex', 'grid', 'grid-lanes', 'list-item', 'table', 'flow-root'];

const isFlex = (d: string) => /\b(inline-)?flex\b/.test(d);
const isGrid = (d: string) => /\b(inline-)?grid(-lanes)?\b/.test(d);

export function checkLayout(model: Model, report: LayoutReport) {
    const reported = new Set<AstNode>();
    for (const cls of model.classes) checkClass(cls, model, report, reported);
}

function checkClass(cls: ResolvedClass, model: Model, report: LayoutReport, reported: Set<AstNode>) {
    const entries = [...cls.rules.values(), ...cls.variantRules.values()].flatMap(rule => [...rule.decls.values()]);
    const displays = [...new Set(entries.filter(e => e.property === 'display')
        .map(e => model.evaluator.lenientValueText(e.decl.value, e.env).trim().toLowerCase()))];
    // Unknown at compile time (a variable), or not rendered at all: nothing to say.
    if (!displays.length || displays.some(d => /var\(|\bnone\b|\bcontents\b/.test(d))) return;
    const has = (properties: string[]) => entries.some(e => properties.includes(e.property));
    const shown = displays.map(d => `display: ${d}`).join(', ');
    const never = (kind: string) => `"${cls.name}" is never a ${kind} container (it has ${shown}).`;

    for (const entry of entries) {
        const node = entry.reportAt;
        const owner = AstUtils.getContainerOfType(node, isStyleClass);
        if (owner !== cls.node || reported.has(entry.decl)) continue;
        const p = entry.property;
        let problem: string | undefined;
        if (GAPS.includes(p) && !displays.some(d => isFlex(d) || isGrid(d)) && !(p === 'column-gap' && has(MULTI_COLUMN))) {
            problem = `${p} has no effect: ${never('flex or grid')} Use display: flex or grid, or remove ${p}.`;
        } else if (FLEX_ONLY.includes(p) && !displays.some(isFlex)) {
            problem = `${p} has no effect: ${never('flex')}`;
        } else if (GRID_ONLY.includes(p) && !displays.some(isGrid)) {
            problem = `${p} has no effect: ${never('grid')}`;
        } else if (p === 'vertical-align' && displays.every(d => BLOCK_LEVEL.includes(d))) {
            problem = `vertical-align has no effect: "${cls.name}" has ${shown}, and it only applies to inline boxes and table cells.`;
        } else if (SIZES.includes(p) && displays.every(d => d === 'inline')) {
            problem = `${p} has no effect: "${cls.name}" has display: inline. Use inline-block to give it a size.`;
        }
        if (problem) {
            reported.add(entry.decl);
            report(node, problem, 'warning', node === entry.decl ? 'property' : undefined);
        }
    }
}
