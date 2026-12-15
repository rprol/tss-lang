/**
 * Hover information: a token's type and value, a theme member's value in
 * each theme, a class's compiled CSS, and the signatures of the rest.
 */
import { AstUtils, type AstNode, CstUtils, type LangiumDocument } from 'langium';
import { AstNodeHoverProvider } from 'langium/lsp';
import type { Hover, HoverParams } from 'vscode-languageserver';
import { importPath, importTarget, sheetElements } from './imports.js';
import {
    isFnDecl, isImport, isInterface, isKeyframes, isInterfaceMember, isLetDecl, isMixin, isParam, isStyleClass, isTheme, isTokenDef,
    isTokenGroup, isTypeAlias, type Interface, type InterfaceMember, type StyleClass, type Stylesheet, type TokenDef
} from './generated/ast.js';
import { qualifiedName, tokenType } from './evaluate.js';
import { classCss } from './generator.js';
import { getModel, type Model } from './model.js';
import { customProperty, kebab } from './types.js';

const MAX_CSS_LINES = 40;
const code = (text: string) => '`' + text.replace(/`/g, '\\`') + '`';
const block = (lang: string, text: string) => '```' + lang + '\n' + text + '\n```';
const source = (node: AstNode | undefined) => (node?.$cstNode?.text ?? '').replace(/\s+/g, ' ').trim();

export class TssHoverProvider extends AstNodeHoverProvider {
    override async getHoverContent(document: LangiumDocument, params: HoverParams): Promise<Hover | undefined> {
        const root = document.parseResult.value.$cstNode;
        const leaf = root && CstUtils.findLeafNodeAtOffset(root, document.textDocument.offsetAt(params.position));
        if (leaf && isImport(leaf.astNode)) {
            const value = importHover(leaf.astNode);
            return value ? { contents: { kind: 'markdown', value } } : undefined;
        }
        return super.getHoverContent(document, params);
    }

    protected getAstNodeHoverContent(node: AstNode): string | undefined {
        const root = AstUtils.findRootNode(node) as Stylesheet;
        const model = getModel(root);
        if (isTokenDef(node)) return tokenHover(node, model);
        if (isInterfaceMember(node)) return memberHover(node, model);
        if (isStyleClass(node)) return classHover(node, model);
        if (isTokenGroup(node)) {
            const rows = node.tokens.filter(t => t.name).map(t => `| ${code(t.name)} | ${tokenType(t)} | ${code(model.evaluator.lenientValueText(t.value))} |`);
            return [`tokens **${node.name}**${node.type ? `: ${node.type}` : ''}`, '| Token | Type | Value |\n|:--|:--|:--|\n' + rows.join('\n')].join('\n\n');
        }
        if (isInterface(node)) return interfaceHover(node, model);
        if (isTheme(node)) {
            const flags = [node.default || model.defaultTheme(node.interface.ref!) === node ? 'default' : '', node.dark ? 'dark' : ''].filter(Boolean);
            return `theme **${node.name}** implements ${node.interface.$refText}${flags.length ? ` (${flags.join(', ')})` : ''}\n\nSelected with ${code(`data-theme="${kebab(node.name)}"`)}.`;
        }
        if (isMixin(node)) return block('scss', `mixin ${node.name}(${node.params.map(source).join(', ')})`);
        if (isFnDecl(node)) {
            const signature = `function ${node.name}(${node.params.map(source).join(', ')})${node.returnType ? `: ${source(node.returnType)}` : ''}`;
            return block('scss', signature);
        }
        if (isTypeAlias(node)) return block('scss', `type ${node.name} = ${node.options.join(' | ')};`);
        if (isLetDecl(node)) return block('scss', `let ${node.name}${node.type ? `: ${source(node.type)}` : ''} = ${source(node.value)};`);
        if (isParam(node)) return block('scss', source(node));
        if (isKeyframes(node)) {
            const stops = node.frames.flatMap(f => f.stops);
            return `@keyframes **${node.name}**\n\nKeyframes: ${stops.map(code).join(', ') || 'none'}. Use it with ${code(`animation: ${node.name} 300ms;`)}`;
        }
        return undefined;
    }
}

/** What an imported file declares. */
function importHover(imp: Parameters<typeof importTarget>[0]): string | undefined {
    const target = importTarget(imp);
    if (!target) return undefined;
    const names = sheetElements(target).map(e => (e as { name?: string }).name).filter((n): n is string => !!n);
    return `**${importPath(imp)}**${names.length ? `\n\nDeclares ${names.map(code).join(', ')}.` : '\n\nDeclares nothing.'}`;
}

function tokenHover(token: TokenDef, model: Model): string {
    const value = model.evaluator.lenientValueText(token.value);
    const written = source(token.value);
    const lines = [`**${qualifiedName(token)}**: ${tokenType(token)}`];
    lines.push(written && written !== value ? `${code(written)} → ${code(value)}` : code(value));
    return lines.join('\n\n');
}

function memberHover(member: InterfaceMember, model: Model): string {
    const iface = member.$container;
    const group = member.type?.group?.ref;
    if (group || model.contracts.has(iface)) {
        const what = group ? `a ${isInterface(group) ? 'member' : 'token'} of ${code(group.name)}` : member.type?.primitive ?? 'any';
        return `**${iface.name}.${member.name}**: contract member\n\nClasses that implement ${code(iface.name)} must set ${code(member.name)} to ${what}.`;
    }
    const lines = [`**${iface.name}.${member.name}**: ${member.type?.primitive ?? 'any'}, compiled to ${code(`var(${customProperty(iface.name, member.name)})`)}`];
    const themes = model.themes.get(iface) ?? [];
    if (themes.length) {
        const defaultTheme = model.defaultTheme(iface);
        const rows = themes.map(theme => {
            const set = theme.members.find(m => m.name === member.name);
            const flags = [theme === defaultTheme ? 'default' : '', theme.dark ? 'dark' : ''].filter(Boolean);
            return `| ${theme.name}${flags.length ? ` (${flags.join(', ')})` : ''} | ${set?.value ? code(model.evaluator.lenientValueText(set.value)) : '(not set)'} |`;
        });
        lines.push('| Theme | Value |\n|:--|:--|\n' + rows.join('\n'));
    } else {
        lines.push(`No theme implements ${code(iface.name)} yet.`);
    }
    return lines.join('\n\n');
}

function interfaceHover(iface: Interface, model: Model): string {
    const members = iface.members.filter(m => m.name).map(m => `${m.name}: ${m.type?.primitive ?? m.type?.group?.$refText ?? 'any'};`);
    const header = block('scss', `interface ${iface.name} {\n${members.map(m => '  ' + m).join('\n')}\n}`);
    if (model.contracts.has(iface)) return `${header}\n\nA contract for classes.`;
    const themes = (model.themes.get(iface) ?? []).map(t => t.name);
    return `${header}\n\n${themes.length ? `Themes: ${themes.join(', ')}.` : 'No theme implements it yet.'}`;
}

function classHover(node: StyleClass, model: Model): string {
    const resolved = model.classes.filter(c => c.node === node);
    if (node.template) {
        const names = resolved.map(c => code(`.${c.cssName}`));
        return `Generated classes: ${names.length ? names.join(', ') : 'none'}`;
    }
    const cls = resolved[0];
    if (!cls) return `class **${node.name}**`;
    const parts = [`class **${cls.name}** → ${code(`.${cls.cssName}`)}`];
    if (cls.parent) parts[0] += `, extends ${cls.parent.name}`;
    if (node.interfaces.length) parts[0] += `, implements ${node.interfaces.map(i => i.$refText).join(', ')}`;
    if (cls.layer) parts[0] += `, in layer ${cls.layer}`;
    const css = classCss(cls, model).split('\n');
    if (css.length && css[0]) {
        const shown = css.length > MAX_CSS_LINES ? [...css.slice(0, MAX_CSS_LINES), `/* … ${css.length - MAX_CSS_LINES} more lines */`] : css;
        parts.push(block('css', shown.join('\n')));
    }
    return parts.join('\n\n');
}
