/**
 * Value, type, theme, contract, variant, selector and media checks.
 */
import {
    AstUtils, type AstNode, type Cancellation, DefaultDocumentValidator, DocumentValidator,
    type LangiumDocument, type ValidationAcceptor, type ValidationChecks, type ValidationOptions
} from 'langium';
import type { Diagnostic } from 'vscode-languageserver-types';
import {
    type Declaration, type Interface, type InterfaceMember, type Stylesheet, type Theme, type TokenDef,
    type TokenRef, type TssAstType, type Value, type ValuePart,
    type MediaFeature, type MediaQuery, type NestedRule, type GlobalRule, isGlobalRule,
    type FontFace, type Keyframes, type LayerOrder, isLayerBlock, isLayerOrder, isFontFace, isIdent as isIdentPart, isKeyframe, isKeyframes,
    isContainerRule, isFields, isSupportsRule, isDeclaration, isIdent, isInterface, isMediaComma, isMediaFeature, isMediaWord, isNestedRule, isInterfaceMember, isSeparator, isStyleClass, isTheme, isTokenGroup, isTokenRef, isTypeAlias
} from './generated/ast.js';
import type { TssServices } from './tss-module.js';
import { type Env, EMPTY_ENV, EvalError, type Evaluator, qualifiedName, tokenType } from './evaluate.js';
import { BASE_KEY, findCycle, getModel, isAtRule, type Model, type Problem, type ResolvedClass, selectorTexts } from './model.js';
import { article, cssMatchesType, didYouMean, matchesPrimitive, PRIMITIVE_TYPES, type PrimitiveType, render, sampleOf, typeOfValue } from './types.js';
import {
    hasCssVariable, isKnownProperty, LEGACY_PSEUDO_ELEMENTS, MEDIA_TYPES, MEDIA_WORDS,
    propertyAccepts, propertyNames, PSEUDO_CLASSES, PSEUDO_ELEMENTS, pseudosIn,
    CONTAINER_FEATURES, featureNames, type FeatureSet, MEDIA_FEATURES,
    ANIMATION_KEYWORDS, FONT_FACE_DESCRIPTORS, fontFaceAccepts
} from './css-knowledge.js';
import * as csstree from 'css-tree';
import { lintStylesheet } from './design-lint.js';
import { rawText } from './generator.js';
import { checkLayout } from './layout-lint.js';
import { checkPrograms, flushProblems, isBoundPart, isStatic } from './program-validator.js';
import { allElements, importCycle, importedSheets, sheetElements, importPath, importTarget, importUri, knownPaths, relativePath } from './imports.js';

export type Report = (node: AstNode, message: string, severity?: Problem['severity'], property?: string) => void;

export function registerValidationChecks(services: TssServices) {
    const registry = services.validation.ValidationRegistry;
    const checks: ValidationChecks<TssAstType> = {
        Stylesheet: (root, accept) => validateStylesheet(root, accept)
    };
    registry.register(checks);
}

export function validateStylesheet(root: Stylesheet, accept: ValidationAcceptor) {
    const problems: Problem[] = [];
    const report: Report = (node, message, severity = 'error', property) => problems.push({ node, message, severity, property });
    const model = getModel(root);
    checkImports(root, report);
    checkLayers(root, report);
    checkNames(root, report);
    checkTokens(root, model.evaluator, report);
    checkInheritance(root, report);
    checkInterfaces(root, model, report);
    checkThemes(root, model, report);
    checkThemeReferences(root, model, report);
    for (const cls of model.classes) checkContracts(cls, model, report);
    checkFields(root, model.evaluator, report);
    const animations = new Set(allElements(root).filter(isKeyframes).map(k => k.name));
    for (const node of AstUtils.streamAst(root)) {
        if (isFontFace(node)) checkFontFace(node, model.evaluator, report);
        else if (isKeyframes(node)) checkKeyframes(node, report);
        else if (isDeclaration(node) && isFontFace(node.$container)) continue;
        else if (isDeclaration(node) && isStatic(node)) {
            if (!featureTested(node)) checkDeclaration(node, EMPTY_ENV, model.evaluator, report);
            checkAnimationNames(node, animations, model.evaluator, report);
        } else if (isNestedRule(node)) checkSelectors(node, report);
        else if (isGlobalRule(node)) checkGlobalRule(node, model, report);
        else if (isAtRule(node) && node.query && isStatic(node)) checkAtRuleQuery(node.query, EMPTY_ENV, model, report);
    }
    for (const cls of model.classes) checkPseudoContent(cls, report);
    checkPrograms(root, model, p => problems.push(p));
    // Loops and mixins: check the expanded code with its real values.
    for (const exp of model.expansions) {
        const redirect: Report = (node, message, severity = 'error', property) => problems.push({
            node: exp.reportAt ?? node,
            message: exp.prefix + message,
            severity,
            property: exp.reportAt ? undefined : property,
            when: exp.when
        });
        if (isDeclaration(exp.node)) {
            if (!featureTested(exp.node)) checkDeclaration(exp.node, exp.env, model.evaluator, redirect);
        } else checkAtRuleQuery(exp.node, exp.env, model, redirect);
    }
    problems.push(...model.problems);
    // Token recommendations, except on declarations that already have an error.
    const withErrors = new Set(problems.filter(p => p.severity === 'error')
        .map(p => (isDeclaration(p.node) ? p.node : AstUtils.getContainerOfType(p.node, isDeclaration))));
    const lint = (node: AstNode, message: string, severity: 'warning', property?: string) => {
        if (!withErrors.has(node as never)) report(node, message, severity, property);
    };
    lintStylesheet(root, model, lint, isBoundPart(model));
    checkLayout(model, lint);
    // The model also covers imported files; their problems are reported in those files.
    const own = problems.filter(p => AstUtils.findRootNode(p.node) === root);
    flushProblems(own, p => accept(p.severity, p.message, p.property ? { node: p.node, property: p.property as never } : { node: p.node }));
}

// ---------------------------------------------------------------- imports

function checkImports(root: Stylesheet, report: Report) {
    const seen = new Map<string, AstNode>();
    for (const imp of root.imports) {
        const path = importPath(imp);
        if (!path) continue;
        if (!path.endsWith('.tss')) {
            report(imp, `Imports name a .tss file: write "import "${path.replace(/\.[\w]+$/, '')}.tss";".`, 'error', 'path');
            continue;
        }
        const key = importUri(imp)?.toString() ?? path;
        const first = seen.get(key);
        if (first) {
            report(imp, `"${path}" is already imported on line ${line(first)}.`, 'error', 'path');
            continue;
        }
        seen.set(key, imp);
        if (!importTarget(imp)) {
            report(imp, `Can't find "${path}" next to this file.${didYouMean(path, knownPaths(root))}`, 'error', 'path');
            continue;
        }
        const cycle = importCycle(imp);
        if (cycle) {
            const names = cycle.map((sheet, i) => (i === 0 || i === cycle.length - 1 ? fileName(root) : relativePath(root, sheet)));
            report(imp, `Import cycle: ${names.join(' → ')}. Move what these files share into a file that imports neither.`, 'error', 'path');
        }
    }
    // A name may be declared once among the file and everything it imports.
    const owners = new Map<string, Stylesheet>();
    const sheets = importedSheets(root);
    for (const sheet of sheets) {
        for (const element of sheetElements(sheet)) {
            const name = (element as { name?: string }).name;
            if (!name) continue;
            const first = owners.get(name);
            if (!first) {
                owners.set(name, sheet);
            } else if (first !== sheet) {
                const via = root.imports.find(imp => {
                    const target = importTarget(imp);
                    return target === sheet || (target && importedSheets(target).includes(sheet));
                });
                if (via) report(via, `"${name}" is declared in both "${relativePath(root, first)}" and "${relativePath(root, sheet)}". Rename one of them.`, 'error', 'path');
            }
        }
    }
    for (const element of sheetElements(root)) {
        const name = (element as { name?: string }).name;
        const owner = name ? owners.get(name) : undefined;
        if (owner) report(element, `"${name}" is already declared in "${relativePath(root, owner)}", which this file imports. Rename one of them.`, 'error', 'name');
    }
}

function fileName(root: Stylesheet): string {
    return root.$document?.uri.path.replace(/^.*\//, '') ?? 'this file';
}

// ---------------------------------------------------------------- names

function line(node: AstNode): number {
    return (node.$cstNode?.range.start.line ?? 0) + 1;
}

function kindOf(node: AstNode): string {
    if (isTokenGroup(node)) return 'token group';
    if (isStyleClass(node)) return 'class';
    if (isInterface(node)) return 'interface';
    if (isTheme(node)) return 'theme';
    if (isKeyframes(node)) return 'keyframes';
    if (isTypeAlias(node)) return 'type';
    return 'definition';
}

function checkMemberNames<T extends { name: string } & AstNode>(members: T[], what: (m: T) => string, report: Report) {
    const seen = new Map<string, T>();
    for (const member of members) {
        if (!member.name) continue;
        const previous = seen.get(member.name);
        if (previous) report(member, `Duplicate ${what(member)}: it is already defined on line ${line(previous)}.`, 'error', 'name');
        else seen.set(member.name, member);
    }
}

function checkFields(root: Stylesheet, evaluator: Evaluator, report: Report) {
    for (const cls of sheetElements(root).filter(isStyleClass)) {
        const fields = cls.members.filter(isFields).flatMap(f => f.fields);
        checkMemberNames(fields, f => `field "${f.name}" in "${cls.name}"`, report);
        for (const field of fields) {
            const type = field.type as PrimitiveType;
            if (!field.default || !type || type === 'any') continue;
            try {
                const value = evaluator.value(field.default);
                if (!matchesPrimitive(value, type)) {
                    report(field.default, `The default of field "${field.name}" must be ${article(type)}, but "${render(value)}" is not.`, 'error');
                }
            } catch (e) {
                if (!(e instanceof EvalError)) throw e;
                if (!e.silent) report(e.node ?? field, e.message);
            }
        }
    }
}

function checkNames(root: Stylesheet, report: Report) {
    const seen = new Map<string, AstNode>();
    for (const element of sheetElements(root)) {
        const name = (element as { name?: string }).name;
        if (!name) continue;
        const first = seen.get(name);
        if (first) {
            report(element, `Duplicate name "${name}": the ${kindOf(first)} on line ${line(first)} already uses it.`, 'error', 'name');
        } else {
            seen.set(name, element);
        }
        if (isTokenGroup(element)) checkMemberNames(element.tokens, t => `token "${element.name}.${t.name}"`, report);
        if (isInterface(element)) checkMemberNames(element.members, m => `member "${element.name}.${m.name}"`, report);
        if (isTheme(element)) checkMemberNames(element.members, m => `member "${m.name}" in theme "${element.name}"`, report);
        if (isTypeAlias(element)) {
            const seen = new Set<string>();
            for (const option of element.options) {
                if (seen.has(option)) report(element, `Duplicate option ${option} in type "${element.name}".`, 'error', 'options');
                seen.add(option);
            }
        }
    }
}

// ---------------------------------------------------------------- tokens

export function refsIn(node: AstNode | undefined): TokenRef[] {
    return node ? AstUtils.streamAst(node).filter(isTokenRef).toArray() : [];
}

function checkTokens(root: Stylesheet, evaluator: Evaluator, report: Report) {
    const tokens = root.elements.filter(isTokenGroup).flatMap(g => g.tokens);
    const inCycle = new Set<TokenDef>();
    for (const token of tokens) {
        if (inCycle.has(token)) continue;
        const cycle = findCycle(token, t => refsIn(t.value).map(r => r.ref.ref).filter((x): x is TokenDef => !!x && x.$type === 'TokenDef'));
        if (cycle) {
            cycle.forEach(t => inCycle.add(t));
            report(token, `Token "${qualifiedName(token)}" refers to itself: ${[...cycle, cycle[0]].map(qualifiedName).join(' → ')}.`, 'error', 'value');
        }
    }
    for (const token of tokens) {
        if (inCycle.has(token)) continue;
        checkTokenValue(token, evaluator, report);
    }
}

function checkTokenValue(token: TokenDef, evaluator: Evaluator, report: Report) {
    const name = qualifiedName(token);
    if (!token.type && !token.$container.type) {
        report(token, missingTypeMessage(token, evaluator), 'error', 'name');
        return;
    }
    const type = tokenType(token);
    if (type === 'any' || !token.value) return;
    try {
        const sample = evaluator.value(token.value, EMPTY_ENV, { samples: true });
        if (!matchesPrimitive(sample, type)) {
            const refs = refsIn(token.value).filter(r => r.ref.ref);
            if (refs.length) {
                const culprits = refs.filter(r => !symbolType(r) || symbolType(r) !== type);
                const list = (culprits.length ? culprits : refs).map(r => `${r.ref.$refText} is ${article(symbolType(r) ?? 'any')}`).join(', ');
                report(token, `Type mismatch in token "${name}": ${list}, but the token is ${article(type)}.`, 'error', 'value');
                return;
            }
        }
        const value = evaluator.value(token.value);
        if (!matchesPrimitive(value, type)) {
            report(token, `Token "${name}" is ${article(type)}, but "${render(value)}" is not ${article(type)}.`, 'error', 'value');
        }
    } catch (e) {
        if (!(e instanceof EvalError)) throw e;
        if (!e.silent) report(e.node ?? token, e.message);
    }
}

function missingTypeMessage(token: TokenDef, evaluator: Evaluator): string {
    let guess: string | undefined;
    try {
        const value = token.value && evaluator.value(token.value);
        const type = value && typeOfValue(value);
        if (type && (PRIMITIVE_TYPES as readonly string[]).includes(type)) guess = type;
    } catch (e) {
        if (!(e instanceof EvalError)) throw e;
    }
    const type = guess ?? 'length';
    const group = token.$container.name;
    return `Token "${group}.${token.name}" needs a type: write "${token.name}: ${type} = …;", or give the whole group one: "tokens ${group}: ${type} { … }".`;
}

function symbolType(ref: TokenRef): PrimitiveType | undefined {
    const target = ref.ref.ref;
    if (!target) return undefined;
    if (isInterfaceMember(target)) return target.type?.primitive as PrimitiveType | undefined;
    return tokenType(target);
}

// ---------------------------------------------------------------- interfaces and themes

const memberTypeText = (m: InterfaceMember) => m.type?.primitive ?? m.type?.group?.$refText ?? '?';

function checkInterfaces(root: Stylesheet, model: Model, report: Report) {
    for (const iface of root.elements.filter(isInterface)) {
        if (!model.contracts.has(iface)) continue;
        for (const member of iface.members) {
            if (member.name && !isKnownProperty(member.name)) {
                report(member, `Unknown CSS property "${member.name}" in contract "${iface.name}".${didYouMean(member.name, propertyNames())}`, 'error', 'name');
            }
        }
    }
}

function checkThemes(root: Stylesheet, model: Model, report: Report) {
    for (const [iface, themes] of model.themes) {
        const defaults = themes.filter(t => t.default);
        const darks = themes.filter(t => t.dark);
        for (const extra of darks.slice(1)) {
            report(extra, `Only one theme can be the dark theme for "${iface.name}", but "${darks[0].name}" already is.`, 'error', 'dark');
        }
        if (darks[0] && darks[0] === model.defaultTheme(iface)) {
            report(darks[0], `Theme "${darks[0].name}" is the default for "${iface.name}", so "dark" has no effect. Make another theme the default.`, 'error', 'dark');
        }
        for (const extra of defaults.slice(1)) {
            report(extra, `Only one theme can be the default for "${iface.name}", but "${defaults[0].name}" is already the default.`, 'error', 'default');
        }
        for (const theme of themes) checkTheme(theme, iface, model, report);
    }
}

function checkTheme(theme: Theme, iface: Interface, model: Model, report: Report) {
    const contractMembers = iface.members.filter(m => m.type?.group);
    if (contractMembers.length) {
        report(theme, `Theme "${theme.name}" can't implement "${iface.name}": ${contractMembers.map(m => m.name).join(', ')} ${contractMembers.length === 1 ? 'is a rule' : 'are rules'} for classes, not a value.`, 'error', 'interface');
        return;
    }
    const names = iface.members.map(m => m.name);
    const missing = iface.members.filter(m => !theme.members.some(tm => tm.name === m.name));
    if (missing.length) {
        report(theme, `Theme "${theme.name}" does not implement "${iface.name}": missing ${missing.map(m => `${m.name} (${memberTypeText(m)})`).join(', ')}.`, 'error', 'name');
    }
    for (const member of theme.members) {
        if (!member.name) continue;
        const target = iface.members.find(m => m.name === member.name);
        if (!target) {
            report(member, `"${iface.name}" has no member "${member.name}", so theme "${theme.name}" can't set it.${didYouMean(member.name, names)}`, 'error', 'name');
            continue;
        }
        const type = target.type?.primitive as PrimitiveType | undefined;
        if (!type) continue;
        if (member.type && member.type !== type) {
            report(member, `${member.name} is declared as ${member.type} here, but ${iface.name}.${member.name} is ${article(type)}.`, 'error', 'type');
            continue;
        }
        if (type === 'any' || !member.value) continue;
        try {
            const sample = model.evaluator.value(member.value, EMPTY_ENV, { samples: true });
            if (!matchesPrimitive(sample, type)) {
                const refs = refsIn(member.value).filter(r => r.ref.ref && symbolType(r) !== type);
                if (refs.length) {
                    report(member, `Type mismatch in theme "${theme.name}": ${refs.map(r => `${r.ref.$refText} is ${article(symbolType(r) ?? 'any')}`).join(', ')}, but ${iface.name}.${member.name} is ${article(type)}.`, 'error', 'value');
                    continue;
                }
            }
            const value = model.evaluator.value(member.value);
            if (!matchesPrimitive(value, type)) {
                report(member, `Theme "${theme.name}" sets ${member.name} to "${render(value)}", but ${iface.name}.${member.name} is ${article(type)}.`, 'error', 'value');
            }
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            if (!e.silent) report(e.node ?? member, e.message);
        }
    }
}

/** Uses of interface members as values: contract members are not values; theme members need a theme. */
function checkThemeReferences(root: Stylesheet, model: Model, report: Report) {
    for (const ref of AstUtils.streamAst(root).filter(isTokenRef)) {
        const target = ref.ref.ref;
        if (!isInterfaceMember(target)) continue;
        const iface = target.$container;
        if (model.themes.get(iface)?.length) continue;
        const name = `${iface.name}.${target.name}`;
        if (target.type?.group || model.contracts.has(iface)) {
            if (!target.type?.group) report(ref, `"${name}" is a rule for classes, not a value.`);
            continue; // group-typed members are reported by the evaluator
        }
        report(ref, `${name} is used, but no theme implements "${iface.name}", so it has no value.`, 'warning');
    }
}

// ---------------------------------------------------------------- contracts

function checkContracts(cls: ResolvedClass, model: Model, report: Report) {
    const base = cls.rules.get(BASE_KEY);
    for (const ref of cls.node.interfaces) {
        const iface = ref.ref;
        if (!iface) continue;
        const missing = iface.members.filter(m => m.name && !base?.decls.has(m.name));
        if (missing.length) {
            report(cls.node, `Class "${cls.name}" does not implement "${iface.name}": missing ${missing.map(m => m.name).join(', ')}.`, 'error', 'name');
        }
        for (const member of iface.members) {
            const entry = base?.decls.get(member.name);
            if (!entry) continue;
            const own = AstUtils.getContainerOfType(entry.decl, isStyleClass) === cls.node;
            const at = own ? entry.reportAt : cls.node;
            const where = own ? '' : ` (inherited from "${AstUtils.getContainerOfType(entry.decl, isStyleClass)?.name}")`;
            const group = member.type?.group?.ref;
            if (group) {
                const fromGroup = (part: ValuePart) => isTokenRef(part) && part.ref.ref?.$container === group;
                // Keywords like `solid` are allowed next to the tokens, but not instead of them.
                const wrong = entry.decl.value.parts.find(part => !isSeparator(part) && !isIdent(part) && !fromGroup(part))
                    ?? (entry.decl.value.parts.some(fromGroup) ? undefined : entry.decl.value);
                if (wrong) {
                    report(at, `${member.name} must use tokens from "${group.name}", not "${wrong.$cstNode?.text}"${where}.`, 'error', own ? 'value' : 'name');
                }
                continue;
            }
            const type = member.type?.primitive as PrimitiveType | undefined;
            if (!type || type === 'any') continue;
            for (const part of entry.decl.value.parts) {
                if (isSeparator(part)) continue;
                try {
                    const value = model.evaluator.part(part, entry.env, {});
                    if (!matchesPrimitive(value, type)) {
                        report(at, `${member.name} in "${cls.name}" must be ${article(type)} (contract "${iface.name}"), but "${render(value)}" is not${where}.`, 'error', own ? 'value' : 'name');
                        break;
                    }
                } catch (e) {
                    if (!(e instanceof EvalError)) throw e;
                    break;
                }
            }
        }
    }
}

// ---------------------------------------------------------------- classes

function checkInheritance(root: Stylesheet, report: Report) {
    const reported = new Set<AstNode>();
    for (const cls of sheetElements(root).filter(isStyleClass)) {
        if (reported.has(cls) || !cls.parent?.ref) continue;
        const cycle = findCycle(cls, c => (c.parent?.ref ? [c.parent.ref] : []));
        if (cycle) {
            cycle.forEach(c => reported.add(c));
            report(cls, `Class "${cls.name}" extends itself: ${[...cycle, cycle[0]].map(c => c.name).join(' → ')}.`, 'error', 'parent');
        }
    }
}

// ---------------------------------------------------------------- declarations

/**
 * Check one declaration: known property, then the type check by declared type
 * (tokens replaced by samples), then the real value.
 */
export function checkDeclaration(decl: Declaration, env: Env, evaluator: Evaluator, report: Report) {
    const property = decl.property;
    if (!property || !decl.value) return;
    if (!isKnownProperty(property)) {
        report(decl, `Unknown CSS property "${property}".${didYouMean(property, propertyNames())}`, 'error', 'property');
        return;
    }
    if (property.startsWith('--')) return;
    try {
        let sampleText: string;
        try {
            sampleText = evaluator.valueText(decl.value, env, { samples: true });
        } catch (e) {
            // Report the error with real values when they fail too; ignore sample-only failures.
            if (!(e instanceof EvalError)) throw e;
            evaluator.valueText(decl.value, env);
            return;
        }
        if (!hasCssVariable(sampleText) && !propertyAccepts(property, sampleText)) {
            const culprits = typeCulprits(property, decl.value, evaluator);
            if (culprits.length) {
                report(decl, `Type mismatch in "${property}": ${culprits.join(', ')}.`, 'error', 'value');
                return;
            }
        }
        const realText = evaluator.valueText(decl.value, env);
        if (!hasCssVariable(realText) && !propertyAccepts(property, realText)) {
            report(decl, `Invalid value "${realText}" for "${property}".`, 'error', 'value');
        }
    } catch (e) {
        if (!(e instanceof EvalError)) throw e;
        if (!e.silent) report(e.node && isInside(e.node, decl) ? e.node : decl, e.message);
    }
}

/** "Theme.primary is a color" for each token or field whose type doesn't fit the property. */
function typeCulprits(property: string, value: Value, evaluator: Evaluator): string[] {
    const fields = value.parts.filter(isIdent).flatMap(part => {
        const found = evaluator.field(part.name, part);
        const type = found?.field.type as PrimitiveType | undefined;
        if (!found || !type || type === 'any') return [];
        const sample = sampleOf(type);
        return !sample || !propertyAccepts(property, render(sample)) ? [`${part.name} is ${article(type)} (a field of "${found.owner.name}")`] : [];
    });
    return [...tokenCulprits(property, value), ...fields];
}

function tokenCulprits(property: string, value: Value): string[] {
    const refs = refsIn(value).filter(r => r.ref.ref);
    const typed = refs.filter(r => symbolType(r) && symbolType(r) !== 'any');
    const culprits = typed.filter(r => {
        const sample = sampleOf(symbolType(r)!);
        return !sample || !propertyAccepts(property, render(sample));
    });
    // Only tokens whose type can't fit: other failures are artifacts of the samples.
    return culprits.map(r => `${r.ref.$refText} is ${article(symbolType(r)!)}`);
}

export function isInside(node: AstNode, ancestor: AstNode): boolean {
    for (let n: AstNode | undefined = node; n; n = n.$container) if (n === ancestor) return true;
    return false;
}

// ---------------------------------------------------------------- parse errors

const TOKEN_NAMES: Record<string, string> = {
    IDENT: 'a name',
    DIMENSION: 'a number',
    HEX: 'a hex color',
    QUOTED: 'a string',
    TEMPLATE: 'a template name like `p-${name}`'
};

const PRIMITIVE = /^\s*(color|length|number|percentage|time|string|any)\s+([-\w]+)\s*(=|;)/;

/** Rewrite lexer and parser errors as plain sentences; keep the first per line. */
export class TssDocumentValidator extends DefaultDocumentValidator {
    override async validateDocument(document: LangiumDocument, options?: ValidationOptions, cancelToken?: Cancellation.CancellationToken): Promise<Diagnostic[]> {
        const diagnostics = await super.validateDocument(document, options, cancelToken);
        return friendlySyntaxErrors(diagnostics, document.textDocument.getText());
    }
}

export function friendlySyntaxErrors(diagnostics: Diagnostic[], source: string): Diagnostic[] {
    const lines = source.split(/\r?\n/);
    const syntaxLines = new Set<number>();
    const out: Diagnostic[] = [];
    for (const d of diagnostics) {
        const code = (d.data as { code?: string } | undefined)?.code;
        const isSyntax = code === DocumentValidator.ParsingError || code === DocumentValidator.LexingError;
        if (!isSyntax) {
            out.push(d);
            continue;
        }
        const lineNo = d.range.start.line;
        if (syntaxLines.has(lineNo)) continue;
        syntaxLines.add(lineNo);
        const lineText = lines[lineNo] ?? '';
        let message = code === DocumentValidator.LexingError
            ? lexingMessage(d, lineText)
            : parsingMessage(typeof d.message === 'string' ? d.message : d.message.value);
        const shortFn = /^\s*fn\s+([A-Za-z_][\w-]*)/.exec(lineText);
        const legacy = PRIMITIVE.exec(lineText);
        if (shortFn) {
            message = `Functions are declared with "function": write "function ${shortFn[1]}(…)".`;
        } else if (legacy) {
            message = `The type goes after the name: write "${legacy[2]}: ${legacy[1]} = …;".`;
        }
        out.push({ ...d, message });
    }
    // Error recovery can invent nodes: drop other problems on lines with a syntax error.
    return out.filter(d => {
        const code = (d.data as { code?: string } | undefined)?.code;
        return code === DocumentValidator.ParsingError || code === DocumentValidator.LexingError || !syntaxLines.has(d.range.start.line);
    });
}

function friendlyToken(name: string): string {
    return TOKEN_NAMES[name] ?? `"${name}"`;
}

function found(text: string): string {
    return text === '' ? 'the end of the file' : `"${text}"`;
}

function lexingMessage(d: Diagnostic, lineText: string): string {
    const ch = lineText.slice(d.range.start.character, d.range.start.character + 1);
    if (ch === '`') return 'Unclosed template name: add the closing "`".';
    if (ch === '"' || ch === "'") return `Unclosed string: add the closing ${ch}.`;
    const atRule = /^@[\w-]+/.exec(lineText.slice(d.range.start.character))?.[0];
    if (atRule) return `"${atRule}" is not supported yet. Keep it in a plain CSS file next to the TSS output.`;
    return ch ? `Unexpected character "${ch}".` : 'Unexpected character.';
}

function topLevelMessage(actual: string): string {
    if (actual === '}') return 'Unexpected "}": there is no block to close here.';
    if (actual === 'import') return 'Imports go at the top of the file, before everything else.';
    if (['@media', '@container', '@supports'].includes(actual)) return `"${actual}" goes inside a class: class Card { ${actual} … { … } }.`;
    if (/^[a-z][\w-]*$/.test(actual)) {
        return `Unexpected "${actual}". Styles for elements go in a global block: global { ${actual} { … } }.`;
    }
    return `Unexpected ${found(actual)}.`;
}

export function parsingMessage(raw: string): string {
    let m = /^Expecting (?:keyword|token of type) '(.+?)' but found `([\s\S]*)`\.$/.exec(raw);
    if (m) {
        const [, expected, actual] = m;
        if (actual === '') return `Unexpected end of file: expected ${friendlyToken(expected)}. Is a "}" missing?`;
        if (expected === 'EOF') return topLevelMessage(actual);
        return `Expected ${friendlyToken(expected)} but found ${found(actual)}.`;
    }
    m = /^Expecting end of file but found `([\s\S]*)`\.$/.exec(raw);
    if (m) return m[1] === '}' ? 'Unexpected "}": there is no block to close here.' : topLevelMessage(m[1]);
    m = /but found: '([\s\S]*)'/.exec(raw) ?? /but found: `([\s\S]*)`/.exec(raw);
    if (m) {
        if (m[1] === '' || m[1] === '<EOF>') return 'Unexpected end of file. Is a "}" missing?';
        return `Unexpected ${found(m[1])}.`;
    }
    return 'Syntax error.';
}


// ---------------------------------------------------------------- selectors

// ---------------------------------------------------------------- cascade layers

function checkLayers(root: Stylesheet, report: Report) {
    const sheets = [...importedSheets(root), root];
    const orders = sheets.flatMap(sheet => sheet.elements.filter(isLayerOrder));
    const order: LayerOrder | undefined = orders[0];
    for (const extra of orders.slice(1)) {
        if (AstUtils.findRootNode(extra) !== root) continue;
        const where = AstUtils.findRootNode(order) === root ? `on line ${line(order)}` : `in "${relativePath(root, AstUtils.findRootNode(order) as Stylesheet)}"`;
        report(extra, `The layer order is already declared ${where}: declare it once, with every layer.`, 'error', 'names');
    }
    for (const own of root.elements.filter(isLayerOrder)) {
        const seen = new Set<string>();
        for (const name of own.names) {
            if (seen.has(name)) report(own, `Layer "${name}" is listed twice in the layer order.`, 'error', 'names');
            seen.add(name);
        }
    }
    const blocks = root.elements.filter(isLayerBlock);
    if (!blocks.length) return;
    if (!order) {
        const names = [...new Set(sheets.flatMap(sheet => sheet.elements.filter(isLayerBlock).map(b => b.name)))];
        report(blocks[0], `Declare the order of the layers first, at the top of the file: "@layer ${names.join(', ')};". Later layers win over earlier ones.`, 'error', 'name');
        return;
    }
    for (const block of blocks) {
        if (!block.name || order.names.includes(block.name)) continue;
        const hint = didYouMean(block.name, order.names);
        report(block, `Layer "${block.name}" is not in the layer order "@layer ${order.names.join(', ')};".${hint || ' Add it there.'}`, 'error', 'name');
    }
}

// ---------------------------------------------------------------- animations and fonts

function checkFontFace(face: FontFace, evaluator: Evaluator, report: Report) {
    for (const decl of face.declarations) {
        const name = decl.property;
        if (!name || !decl.value) continue;
        if (!FONT_FACE_DESCRIPTORS.has(name)) {
            report(decl, `Unknown @font-face descriptor "${name}".${didYouMean(name, FONT_FACE_DESCRIPTORS)}`, 'error', 'property');
            continue;
        }
        if (decl.important) report(decl, '"!important" has no effect in @font-face: remove it.', 'error', 'important');
        try {
            const text = name === 'unicode-range' ? rawText(decl) : evaluator.valueText(decl.value);
            if (!hasCssVariable(text) && !fontFaceAccepts(name, text)) report(decl, `Invalid value "${text}" for "${name}" in @font-face.`, 'error', 'value');
        } catch (e) {
            if (!(e instanceof EvalError)) throw e;
            if (!e.silent) report(e.node ?? decl, e.message);
        }
    }
    const has = (name: string) => face.declarations.some(d => d.property === name);
    if (!has('font-family')) report(face, '@font-face needs a "font-family": the name that font-family declarations use, like font-family: "Inter";.');
    if (!has('src')) report(face, '@font-face needs a "src": where the font file is, like src: url("/fonts/inter.woff2") format("woff2");.');
}

function checkKeyframes(keyframes: Keyframes, report: Report) {
    for (const frame of keyframes.frames) {
        for (const stop of frame.stops) {
            const percent = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))%$/.exec(stop);
            if (stop === 'from' || stop === 'to') continue;
            if (!percent) report(frame, `Keyframe "${stop}" must be "from", "to" or a percentage like 50%.`, 'error', 'stops');
            else if (Number(percent[1]) < 0 || Number(percent[1]) > 100) report(frame, `Keyframe "${stop}" must be between 0% and 100%.`, 'error', 'stops');
        }
        for (const decl of frame.declarations) {
            if (decl.important) report(decl, '"!important" is ignored in keyframes: remove it.', 'error', 'important');
        }
    }
}

/** Names in animation and animation-name should be declared with @keyframes. */
function checkAnimationNames(decl: Declaration, animations: Set<string>, evaluator: Evaluator, report: Report) {
    if ((decl.property !== 'animation' && decl.property !== 'animation-name') || !decl.value || isKeyframe(decl.$container)) return;
    for (const part of decl.value.parts) {
        if (!isIdentPart(part) || !part.name || ANIMATION_KEYWORDS.has(part.name) || animations.has(part.name) || evaluator.lets.has(part.name)) continue;
        const hint = didYouMean(part.name, animations);
        report(part, hint
            ? `Unknown animation "${part.name}".${hint}`
            : `Unknown animation "${part.name}": declare it with "@keyframes ${part.name} { from { … } to { … } }".`, 'warning');
    }
}

function checkGlobalRule(rule: GlobalRule, model: Model, report: Report) {
    const classes = new Map(model.classes.map(c => [c.cssName, c.name]));
    for (const selector of selectorTexts(rule)) {
        if (selector.includes('&')) {
            report(rule, `"&" stands for the class in a nested rule, and a global rule has none: write the selector in full, like "${selector.replace(/&/g, '').trim() || 'body'}".`, 'error', 'selectors');
            return;
        }
        const bare = selector.replace(/"[^"]*"|'[^']*'|\[[^\]]*\]/g, '');
        for (const m of bare.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
            const name = classes.get(m[1]);
            if (name) {
                report(rule, `".${m[1]}" is the class "${name}": style it in the class, so its checks and types apply.`, 'error', 'selectors');
                return;
            }
        }
    }
    checkSelectors(rule, report);
}

function checkSelectors(rule: NestedRule | GlobalRule, report: Report) {
    for (const selector of selectorTexts(rule)) {
        let precise = false;
        for (const pseudo of pseudosIn(selector)) {
            const name = pseudo.name.toLowerCase();
            if (name.startsWith('-')) continue; // vendor-prefixed
            if (pseudo.double) {
                if (PSEUDO_ELEMENTS.has(name)) continue;
                precise = true;
                if (PSEUDO_CLASSES.has(name)) report(rule, `"${pseudo.name}" is a pseudo-class: write ":${pseudo.name}" with one colon.`, 'error', 'selectors');
                else report(rule, `Unknown pseudo-element "::${pseudo.name}".${didYouMean(name, PSEUDO_ELEMENTS, n => '::' + n)}`, 'error', 'selectors');
            } else {
                if (PSEUDO_CLASSES.has(name) || LEGACY_PSEUDO_ELEMENTS.has(name)) continue;
                precise = true;
                if (PSEUDO_ELEMENTS.has(name)) report(rule, `"${pseudo.name}" is a pseudo-element: write "::${pseudo.name}" with two colons.`, 'error', 'selectors');
                else report(rule, `Unknown pseudo-class ":${pseudo.name}".${didYouMean(name, PSEUDO_CLASSES, n => ':' + n)}`, 'error', 'selectors');
            }
        }
        if (precise) continue;
        const bare = selector.replace(/"[^"]*"|'[^']*'|\[[^\]]*\]|\([^)]*\)/g, 'x');
        if (/[>+~]\s*[>+~]/.test(bare)) {
            report(rule, `Invalid selector "${selector}": two combinators in a row.`, 'error', 'selectors');
            continue;
        }
        if (/[>+~]\s*$/.test(bare)) {
            report(rule, `Invalid selector "${selector}": a combinator needs a selector after it.`, 'error', 'selectors');
            continue;
        }
        try {
            csstree.parse(selector.replace(/&/g, '.x'), { context: 'selector' });
        } catch {
            report(rule, `Invalid selector "${selector}".`, 'error', 'selectors');
        }
    }
}

/** ::before and ::after show nothing without `content`. */
function checkPseudoContent(cls: ResolvedClass, report: Report) {
    const rules = [...cls.rules.values(), ...cls.variantRules.values()];
    for (const name of ['before', 'after']) {
        const withPseudo = rules.filter(r => r.selectors.some(sel => pseudosIn(sel).some(p => p.name.toLowerCase() === name)));
        if (withPseudo.length === 0 || withPseudo.some(r => r.decls.has('content'))) continue;
        const own = withPseudo.find(r => isInside(r.node, cls.node));
        if (own) {
            report(own.node, `"::${name}" has no "content" in "${cls.name}", so it won't show. Add content: "";`, 'warning', isNestedRule(own.node) ? 'selectors' : undefined);
        }
    }
}

// ---------------------------------------------------------------- at-rules

function checkAtRuleQuery(query: MediaQuery, env: Env, model: Model, report: Report) {
    const rule = query.$container;
    if (isContainerRule(rule)) checkContainerQuery(query, env, model, report);
    else if (isSupportsRule(rule)) checkSupportsQuery(query, report);
    else checkMediaQuery(query, env, model.evaluator, report);
}

const LOGIC_WORDS = ['and', 'or', 'not'];

/** `[name] [not] (feature) [and|or (feature)]…`, with the name declared by some class. */
function checkContainerQuery(query: MediaQuery, env: Env, model: Model, report: Report) {
    const parts = [...query.parts];
    const first = parts[0];
    if (isMediaWord(first) && !LOGIC_WORDS.includes(first.word.toLowerCase())) {
        parts.shift();
        const names = containerNames(model);
        if (!names.has(first.word)) {
            const suggestion = didYouMean(first.word, [...names]);
            report(first, `No class declares the container "${first.word}".${suggestion || ` Declare it in a class with "container: ${first.word} / inline-size;".`}`);
        }
    }
    let precise = false;
    for (const part of parts) {
        if (isMediaComma(part)) {
            report(part, 'A container query has one condition: join features with "and" or "or" instead of a comma.');
            return;
        }
        if (isMediaWord(part) && !LOGIC_WORDS.includes(part.word.toLowerCase())) {
            report(part, `Unexpected "${part.word}" in a container query: the container name comes first, then features in parentheses.`);
            return;
        }
        if (isMediaFeature(part) && checkMediaFeature(part, env, model.evaluator, report, CONTAINER_FEATURES)) precise = true;
    }
    if (precise) return;
    const problem = conditionProblem(parts);
    if (problem) report(query, `Invalid container query "${cstText(query)}": ${problem}`);
}

/** `[not] (property: value) [and|or (property: value)]…`. Feature names are not checked: that is what @supports is for. */
function checkSupportsQuery(query: MediaQuery, report: Report) {
    for (const part of query.parts) {
        if (isMediaComma(part)) return report(part, '@supports has one condition: join tests with "and" or "or" instead of a comma.');
        if (isMediaWord(part) && !LOGIC_WORDS.includes(part.word.toLowerCase())) {
            return report(part, `Unexpected "${part.word}" in @supports: write a test like "(display: grid)".`);
        }
        if (isMediaFeature(part) && (part.op !== ':' || !part.value)) {
            return report(part, `"(${part.name})" needs a value in @supports: write "(${part.name}: …)".`);
        }
    }
    const problem = conditionProblem(query.parts);
    if (problem) report(query, `Invalid @supports condition "${cstText(query)}": ${problem}`);
}

const cstText = (node: AstNode) => (node.$cstNode?.text ?? '').replace(/\s+/g, ' ');

/** `[not] (x) [and|or (x)]…` without mixing "and" and "or". */
function conditionProblem(parts: MediaQuery['parts']): string | undefined {
    let i = 0;
    const word = (w: string) => isMediaWord(parts[i]) && (parts[i] as { word: string }).word.toLowerCase() === w;
    if (word('not')) i++;
    if (!isMediaFeature(parts[i])) return 'expected a test in parentheses.';
    i++;
    let joiner: string | undefined;
    while (i < parts.length) {
        if (!(word('and') || word('or'))) return 'join tests with "and" or "or".';
        const w = (parts[i] as { word: string }).word.toLowerCase();
        if (joiner && joiner !== w) return 'don\'t mix "and" and "or" without parentheses.';
        joiner = w;
        i++;
        if (word('not')) i++;
        if (!isMediaFeature(parts[i])) return `"${joiner}" must be followed by a test in parentheses.`;
        i++;
    }
    return undefined;
}

const containerNamesCache = new WeakMap<Model, Set<string>>();

/** Names declared with `container-name: a b;` or `container: a b / inline-size;` anywhere in the file. */
function containerNames(model: Model): Set<string> {
    const cached = containerNamesCache.get(model);
    if (cached) return cached;
    const names = new Set<string>();
    for (const cls of model.classes) {
        for (const rule of [...cls.rules.values(), ...cls.variantRules.values()]) {
            for (const { property, decl, env } of rule.decls.values()) {
                if (property !== 'container-name' && property !== 'container') continue;
                const text = model.evaluator.lenientValueText(decl.value, env);
                const list = property === 'container' ? text.split('/')[0] : text;
                for (const name of list.trim().split(/\s+/)) if (name && name !== 'none') names.add(name);
            }
        }
    }
    containerNamesCache.set(model, names);
    return names;
}

/** A declaration inside `@supports (property: …)` that tests its own property is not checked. */
function featureTested(decl: Declaration): boolean {
    for (let node: AstNode | undefined = decl.$container; node; node = node.$container) {
        if (isSupportsRule(node) && node.query?.parts.some(p => isMediaFeature(p) && p.name === decl.property)) return true;
    }
    return false;
}

// ---------------------------------------------------------------- media

const MEDIA_CSS_TYPE = { length: 'length', ratio: 'ratio', resolution: 'resolution', integer: 'integer' } as const;

export function checkMediaQuery(query: MediaQuery, env: Env, evaluator: Evaluator, report: Report) {
    let precise = false;
    const words = MEDIA_WORDS;
    for (const part of query.parts) {
        if (isMediaWord(part)) {
            if (!words.includes(part.word.toLowerCase())) {
                precise = true;
                report(part, `Unknown media type "${part.word}".${didYouMean(part.word, words)}`);
            }
        } else if (isMediaFeature(part)) {
            if (checkMediaFeature(part, env, evaluator, report)) precise = true;
        }
    }
    if (precise) return;
    const problem = mediaStructureProblem(query);
    if (problem) report(query, `Invalid media query "${(query.$cstNode?.text ?? '').replace(/\s+/g, ' ')}": ${problem}`);
}

/** Returns true when it reported something. */
function checkMediaFeature(feature: MediaFeature, env: Env, evaluator: Evaluator, report: Report, set: FeatureSet = MEDIA_FEATURES): boolean {
    const RANGE_FEATURES = set.range;
    const DISCRETE_FEATURES = set.discrete;
    const what = set.kind;
    const queries = set === MEDIA_FEATURES ? 'Media queries' : 'Container queries';
    const name = feature.name.toLowerCase();
    const prefix = /^(min|max)-/.exec(name)?.[0];
    const base = prefix ? name.slice(prefix.length) : name;
    const say = (message: string) => {
        report(feature, message);
        return true;
    };
    if (prefix) {
        if (DISCRETE_FEATURES[base]) return say(`"${name}" is not allowed: "${base}" is not a range feature. Use "(${base}: …)".`);
        if (!RANGE_FEATURES[base]) return say(`Unknown ${what} "${feature.name}".${didYouMean(name, featureNames(set))}`);
        if (!feature.op) return say(`"${name}" needs a value, like "(${name}: ${base.includes('width') || base.includes('height') ? '600px' : '…'})".`);
        if (feature.op !== ':') return say(`"${name}" can't be used with "${feature.op}": write "(${base} ${feature.op} …)" or "(${name}: …)".`);
    } else if (DISCRETE_FEATURES[name]) {
        if (feature.op && feature.op !== ':') return say(`"${name}" can't use "${feature.op}": it is not a range feature. Write "(${name}: ${DISCRETE_FEATURES[name].includes(name) ? name : DISCRETE_FEATURES[name][0]})".`);
        if (!feature.value) return false;
        const allowed = DISCRETE_FEATURES[name];
        const text = feature.value.$cstNode?.text.trim() ?? '';
        if (!allowed.includes(text.toLowerCase())) {
            const suggestion = didYouMean(text, allowed);
            return say(`Unknown value "${text}" for "${name}".${suggestion || ` Use one of: ${allowed.join(', ')}.`}`);
        }
        return false;
    } else if (!RANGE_FEATURES[name]) {
        return say(`Unknown ${what} "${feature.name}".${didYouMean(name, featureNames(set))}`);
    }
    if (!feature.value) return false;
    const type = RANGE_FEATURES[base];
    const themeRef = refsIn(feature.value).find(r => isInterfaceMember(r.ref.ref));
    if (themeRef) return say(`${queries} can't use CSS variables, so "${themeRef.ref.$refText}" won't work here. Use a token.`);
    try {
        const sample = evaluator.valueText(feature.value, env, { samples: true });
        if (hasCssVariable(sample)) return say(`${queries} can't use CSS variables (var()). Use a token.`);
        if (!cssMatchesType(sample, MEDIA_CSS_TYPE[type])) {
            const refs = refsIn(feature.value).filter(r => r.ref.ref && symbolType(r));
            if (refs.length) return say(`${name} needs ${article(type)}, but ${refs.map(r => `${r.ref.$refText} is ${article(symbolType(r)!)}`).join(', ')}.`);
        }
        const value = evaluator.value(feature.value, env);
        const real = render(value);
        if (!cssMatchesType(real, MEDIA_CSS_TYPE[type])) {
            const actual = typeOfValue(value);
            return say(`${name} needs ${article(type)}, but "${real}" ${actual && actual !== type ? `is ${article(actual)}` : `is not ${article(type)}`}.`);
        }
    } catch (e) {
        if (!(e instanceof EvalError)) throw e;
        if (!e.silent) return say(e.message);
        return true;
    }
    return false;
}

/** A short reason when the words, features and commas don't form a media query list. */
function mediaStructureProblem(query: MediaQuery): string | undefined {
    const queries: Array<Array<{ kind: 'word' | 'feature'; word?: string }>> = [[]];
    for (const part of query.parts) {
        if (isMediaComma(part)) queries.push([]);
        else if (isMediaWord(part)) queries[queries.length - 1].push({ kind: 'word', word: part.word.toLowerCase() });
        else queries[queries.length - 1].push({ kind: 'feature' });
    }
    for (const q of queries) {
        if (q.length === 0) return 'a comma needs a query on both sides.';
        let i = 0;
        const word = (w: string) => q[i]?.kind === 'word' && q[i].word === w;
        const isType = () => q[i]?.kind === 'word' && MEDIA_TYPES.includes(q[i].word!);
        if (word('only') || (word('not') && q[i + 1]?.kind === 'word')) {
            i++;
            if (!isType()) return `"${q[i - 1].word}" must be followed by a media type (${MEDIA_TYPES.join(', ')}).`;
        }
        if (isType()) {
            i++;
            while (i < q.length) {
                if (!word('and')) return 'after a media type, join features with "and".';
                i++;
                if (q[i]?.kind !== 'feature') return '"and" must be followed by a feature in parentheses.';
                i++;
            }
            continue;
        }
        if (word('not')) i++;
        if (q[i]?.kind !== 'feature') return 'expected a feature in parentheses, like "(width >= 600px)".';
        i++;
        let joiner: string | undefined;
        while (i < q.length) {
            if (!(word('and') || word('or'))) return 'join features with "and" or "or".';
            if (joiner && joiner !== q[i].word) return 'don\'t mix "and" and "or" without parentheses.';
            joiner = q[i].word;
            i++;
            if (q[i]?.kind !== 'feature') return `"${joiner}" must be followed by a feature in parentheses.`;
            i++;
        }
    }
    return undefined;
}
