/**
 * Exports top-level elements by name, and token/interface members as "Group.member".
 */
import { type AstNodeDescription, Cancellation, DefaultScopeComputation, type LangiumDocument, interruptAndCheck } from 'langium';
import { type Stylesheet, isInterface, isTokenGroup } from './generated/ast.js';

export class TssScopeComputation extends DefaultScopeComputation {
    override async collectExportedSymbols(document: LangiumDocument, cancelToken = Cancellation.CancellationToken.None): Promise<AstNodeDescription[]> {
        const root = document.parseResult.value as Stylesheet;
        const exports: AstNodeDescription[] = [];
        for (const element of root.elements) {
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
