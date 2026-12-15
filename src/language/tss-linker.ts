/**
 * Friendly messages for unresolved references, with "Did you mean".
 */
import { type AstNodeDescription, DefaultLinker, type LinkingError, type ReferenceInfo } from 'langium';
import { closest } from './types.js';

const LABELS: Record<string, string> = {
    ValueSymbol: 'token',
    StyleClass: 'class',
    Interface: 'interface',
    Mixin: 'mixin',
    TypeAlias: 'type',
    TokenGroup: 'token group',
    Groupish: 'token group'
};

export class TssLinker extends DefaultLinker {
    protected override createLinkingError(refInfo: ReferenceInfo, targetDescription?: AstNodeDescription): LinkingError {
        const error = super.createLinkingError(refInfo, targetDescription);
        const text = refInfo.reference.$refText;
        const type = this.reflection.getReferenceType(refInfo);
        const label = LABELS[type] ?? 'name';
        let names: string[] = [];
        try {
            names = this.scopeProvider.getScope(refInfo).getAllElements().map(d => d.name).toArray();
        } catch {
            // no candidates
        }
        return { ...error, message: friendlyMessage(label, text, names) };
    }
}

export function friendlyMessage(label: string, text: string, names: string[]): string {
    const dot = text.indexOf('.');
    if (label === 'token' && dot > 0) {
        const group = text.slice(0, dot);
        const member = text.slice(dot + 1);
        const members = names.filter(n => n.startsWith(group + '.'));
        if (members.length) {
            const best = closest(member, members.map(n => n.slice(group.length + 1)));
            return `"${group}" has no member "${member}".${best ? ` Did you mean "${group}.${best}"?` : ''}`;
        }
    }
    const best = closest(text, names.filter(n => (label === 'token') === n.includes('.')));
    return `Unknown ${label} "${text}".${best ? ` Did you mean "${best}"?` : ''}`;
}
