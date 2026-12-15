/**
 * What TSS knows about CSS beyond css-tree: property helpers,
 * pseudo-classes, pseudo-elements and media features.
 */
import * as csstree from 'css-tree';

const VENDOR = /^-(webkit|moz|ms|o)-/;

let propertyNameCache: string[] | undefined;
export function propertyNames(): string[] {
    propertyNameCache ??= Object.keys((csstree.lexer as unknown as { properties: object }).properties).filter(p => !p.startsWith('-'));
    return propertyNameCache;
}

export function isKnownProperty(name: string): boolean {
    if (name.startsWith('--')) return true;
    const lexer = csstree.lexer as unknown as { getProperty(name: string): unknown };
    return !!lexer.getProperty(name.toLowerCase()) || !!lexer.getProperty(name.toLowerCase().replace(VENDOR, ''));
}

const propertyCache = new Map<string, boolean>();

/** Does the CSS value text match the property's grammar? */
export function propertyAccepts(property: string, value: string): boolean {
    if (property.startsWith('--')) return true;
    const key = property + '\u0000' + value;
    let result = propertyCache.get(key);
    if (result === undefined) {
        try {
            const ast = csstree.parse(value, { context: 'value' });
            const match = csstree.lexer.matchProperty(property.toLowerCase(), ast);
            result = !!match.matched;
        } catch {
            result = false;
        }
        propertyCache.set(key, result);
    }
    return result;
}

/** Values with var() can't be checked: they pass through. */
export const hasCssVariable = (value: string) => /\bvar\(/i.test(value);
