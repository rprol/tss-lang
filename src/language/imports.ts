/**
 * Imports: `import "tokens.tss";` makes the top-level names of another file
 * visible, and adds its CSS to the output once, before the importing file's.
 */
import { AstUtils, type LangiumDocument, type LangiumDocuments, type URI, UriUtils } from 'langium';
import { type Import, type Stylesheet, type TopElement, isLayerBlock } from './generated/ast.js';

/** Which document collection each document belongs to, so imports resolve without services. */
const registry = new WeakMap<LangiumDocument, LangiumDocuments>();

export function registerDocuments(documents: Iterable<LangiumDocument>, collection: LangiumDocuments): void {
    for (const document of documents) registry.set(document, collection);
}

/** The path written in the import, without quotes. */
export function importPath(imp: Import): string {
    return imp.path ? imp.path.slice(1, -1) : '';
}

/** The file an import names, relative to the importing file. */
export function importUri(imp: Import): URI | undefined {
    const path = importPath(imp);
    const document = AstUtils.findRootNode(imp).$document;
    if (!path || !document) return undefined;
    return UriUtils.resolvePath(UriUtils.dirname(document.uri), path);
}

/** The stylesheet an import names, if that file is loaded. */
export function importTarget(imp: Import): Stylesheet | undefined {
    const uri = importUri(imp);
    const document = AstUtils.findRootNode(imp).$document;
    const collection = document && registry.get(document);
    if (!uri || !collection) return undefined;
    return collection.getDocument(uri)?.parseResult.value as Stylesheet | undefined;
}

/** Every file a stylesheet imports, directly or not, each once and dependencies first. */
export function importedSheets(root: Stylesheet): Stylesheet[] {
    const out: Stylesheet[] = [];
    const seen = new Set<Stylesheet>([root]);
    const visit = (sheet: Stylesheet) => {
        for (const imp of sheet.imports) {
            const target = importTarget(imp);
            if (!target || seen.has(target)) continue;
            seen.add(target);
            visit(target);
            out.push(target);
        }
    };
    visit(root);
    return out;
}

/** The top-level elements of one file, with the contents of `@layer` blocks in place of the blocks. */
export function sheetElements(sheet: Stylesheet): TopElement[] {
    return sheet.elements.flatMap(e => (isLayerBlock(e) ? e.elements : [e]));
}

/** The top-level elements a file can see: those of its imports first, then its own. */
export function allElements(root: Stylesheet): TopElement[] {
    return [...importedSheets(root).flatMap(sheetElements), ...sheetElements(root)];
}

/** The chain of files from an import back to the importing file, if the import leads back to it. */
export function importCycle(imp: Import): Stylesheet[] | undefined {
    const root = AstUtils.findRootNode(imp) as Stylesheet;
    const start = importTarget(imp);
    if (!start) return undefined;
    const seen = new Set<Stylesheet>();
    const search = (sheet: Stylesheet): Stylesheet[] | undefined => {
        if (sheet === root) return [root];
        if (seen.has(sheet)) return undefined;
        seen.add(sheet);
        for (const next of sheet.imports) {
            const target = importTarget(next);
            const rest = target && search(target);
            if (rest) return [sheet, ...rest];
        }
        return undefined;
    };
    const path = search(start);
    return path ? [root, ...path] : undefined;
}

/** The other .tss files the collection knows, as paths relative to the file, for "Did you mean". */
export function knownPaths(root: Stylesheet): string[] {
    const document = root.$document;
    const collection = document && registry.get(document);
    if (!document || !collection) return [];
    const dir = UriUtils.dirname(document.uri);
    return collection.all
        .filter(d => d !== document && d.uri.scheme === document.uri.scheme && d.uri.path.endsWith('.tss'))
        .map(d => UriUtils.relative(dir, d.uri))
        .toArray();
}

/** A file's path relative to another file's folder, for messages. */
export function relativePath(from: Stylesheet, to: Stylesheet): string {
    const a = from.$document?.uri;
    const b = to.$document?.uri;
    if (!a || !b) return '?';
    return UriUtils.relative(UriUtils.dirname(a), b);
}
