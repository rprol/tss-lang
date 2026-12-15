/**
 * Exports top-level elements by name, and token/interface members as "Group.member";
 * limits what a file sees to its own names, its imports and the built-in library.
 */
import {
    type AstNodeDescription, AstUtils, Cancellation, DefaultDocumentBuilder, DefaultScopeComputation, DefaultScopeProvider,
    type LangiumDocument, type ReferenceInfo, type Scope, URI, interruptAndCheck
} from 'langium';
import { BUILTIN_URI } from './builtins.js';
import { type Stylesheet, isInterface, isTokenGroup } from './generated/ast.js';
import { importedSheets, importUri, sheetElements } from './imports.js';

export class TssScopeComputation extends DefaultScopeComputation {
    override async collectExportedSymbols(document: LangiumDocument, cancelToken = Cancellation.CancellationToken.None): Promise<AstNodeDescription[]> {
        const root = document.parseResult.value as Stylesheet;
        const exports: AstNodeDescription[] = [];
        for (const element of sheetElements(root)) {
            await interruptAndCheck(cancelToken);
            const name = (element as { name?: string }).name;
            if (name) exports.push(this.descriptions.createDescription(element, name, document));
            if (isTokenGroup(element)) {
                for (const token of element.tokens) {
                    if (token.name) exports.push(this.descriptions.createDescription(token, `${element.name}.${token.name}`, document));
                }
            }
            if (isInterface(element)) {
                for (const member of element.members) {
                    if (member.name) exports.push(this.descriptions.createDescription(member, `${element.name}.${member.name}`, document));
                }
            }
        }
        return exports;
    }
}

const BUILTIN_KEY = URI.parse(BUILTIN_URI).toString();

/**
 * A file sees its own names, those of the files it imports, and the built-in
 * library; the last only where nothing else declares the name.
 */
export class TssScopeProvider extends DefaultScopeProvider {
    protected override getGlobalScope(referenceType: string, context: ReferenceInfo): Scope {
        const root = AstUtils.findRootNode(context.container) as Stylesheet;
        const own = root.$document?.uri.toString();
        const visible = new Set(importedSheets(root).map(sheet => sheet.$document?.uri.toString()).filter((u): u is string => !!u));
        if (own) visible.add(own);
        const builtins = this.createScope(this.indexManager.allElements(referenceType, new Set([BUILTIN_KEY])));
        return this.createScope(this.indexManager.allElements(referenceType, visible), builtins);
    }
}

/** Relink a file when a file it imports changes, so its names and checks follow. */
export class TssDocumentBuilder extends DefaultDocumentBuilder {
    protected override shouldRelink(document: LangiumDocument, changedUris: Set<string>): boolean {
        if (super.shouldRelink(document, changedUris)) return true;
        const root = document.parseResult.value as Stylesheet;
        if (root.imports.some(imp => changedUris.has(importUri(imp)?.toString() ?? ''))) return true;
        return importedSheets(root).some(sheet => changedUris.has(sheet.$document?.uri.toString() ?? ''));
    }
}
