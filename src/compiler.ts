/**
 * compileString(source, fileName, options): fresh services per call, so sources
 * never see each other. Imported files are read with options.readFile, or from disk.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createBuiltinDocument } from './language/builtins.js';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { importPath, importUri } from './language/imports.js';
import type { Diagnostic } from 'vscode-languageserver-types';
import { createTssServices } from './language/tss-module.js';
import type { Stylesheet } from './language/generated/ast.js';
import { generateCss, generateDts } from './language/generator.js';

export type Severity = 'error' | 'warning' | 'info';

export interface TssDiagnostic {
    severity: Severity;
    message: string;
    /** 1-based */
    line: number;
    /** 1-based */
    column: number;
    endLine: number;
    endColumn: number;
    /** Set when the problem is in an imported file: that file's absolute path. */
    file?: string;
}

export interface CompileOptions {
    /**
     * Reads an imported file, given its absolute path; undefined when there is no such file.
     * Default: read it from disk.
     */
    readFile?: (path: string) => string | undefined | Promise<string | undefined>;
}

export interface CompileResult {
    diagnostics: TssDiagnostic[];
    errors: TssDiagnostic[];
    warnings: TssDiagnostic[];
    /** Set only when there are no errors. */
    css?: string;
    /** Set only when there are no errors. */
    dts?: string;
}

const SEVERITY: Record<number, Severity> = { 1: 'error', 2: 'warning', 3: 'info', 4: 'info' };

export function toTssDiagnostic(d: Diagnostic): TssDiagnostic {
    return {
        severity: SEVERITY[d.severity ?? 1],
        message: typeof d.message === 'string' ? d.message : d.message.value,
        line: d.range.start.line + 1,
        column: d.range.start.character + 1,
        endLine: d.range.end.line + 1,
        endColumn: d.range.end.character + 1
    };
}

async function readFromDisk(path: string): Promise<string | undefined> {
    try {
        return await readFile(path, 'utf8');
    } catch {
        return undefined;
    }
}

const byPosition = (a: TssDiagnostic, b: TssDiagnostic) => a.line - b.line || a.column - b.column || a.message.localeCompare(b.message);

export async function compileString(source: string, fileName = 'input.tss', options: CompileOptions = {}): Promise<CompileResult> {
    const { shared } = createTssServices(EmptyFileSystem);
    const factory = shared.workspace.LangiumDocumentFactory;
    const documents = shared.workspace.LangiumDocuments;
    const read = options.readFile ?? readFromDisk;
    const document = factory.fromString<Stylesheet>(source, URI.file(resolve(fileName)));
    const builtins = createBuiltinDocument(shared);
    documents.addDocument(builtins);
    documents.addDocument(document);
    // Load imported files, and the files they import.
    const imported: LangiumDocument<Stylesheet>[] = [];
    const queue: LangiumDocument<Stylesheet>[] = [document];
    while (queue.length) {
        const current = queue.shift()!;
        for (const imp of current.parseResult.value.imports) {
            const uri = importUri(imp);
            if (!uri || !importPath(imp).endsWith('.tss') || documents.hasDocument(uri)) continue;
            const text = await read(uri.fsPath);
            if (text === undefined) continue;
            const next = factory.fromString<Stylesheet>(text, uri);
            documents.addDocument(next);
            imported.push(next);
            queue.push(next);
        }
    }
    await shared.workspace.DocumentBuilder.build([builtins, document, ...imported], { validation: true });
    const diagnostics = [
        ...imported.flatMap(d => (d.diagnostics ?? []).map(x => ({ ...toTssDiagnostic(x), file: d.uri.fsPath })).sort(byPosition)),
        ...(document.diagnostics ?? []).map(toTssDiagnostic).sort(byPosition)
    ];
    const errors = diagnostics.filter(d => d.severity === 'error');
    const warnings = diagnostics.filter(d => d.severity === 'warning');
    const result: CompileResult = { diagnostics, errors, warnings };
    if (errors.length === 0) {
        const root = document.parseResult.value;
        result.css = generateCss(root);
        result.dts = generateDts(root, fileName.replace(/^.*[\\/]/, ''));
    }
    return result;
}

const COLORS = { error: '\x1b[31m', warning: '\x1b[33m', info: '\x1b[36m', dim: '\x1b[2m', bold: '\x1b[1m', reset: '\x1b[0m' };

/** `file.tss:3:5 - error: message`, plus the source line with a caret when the source is given. */
export function formatDiagnostic(d: TssDiagnostic, fileName = 'input.tss', source?: string, options: { color?: boolean } = {}): string {
    const c = options.color ? COLORS : { error: '', warning: '', info: '', dim: '', bold: '', reset: '' };
    let out = `${c.bold}${fileName}:${d.line}:${d.column}${c.reset} - ${c[d.severity]}${d.severity}${c.reset}: ${d.message}`;
    if (source !== undefined) {
        const text = source.split(/\r?\n/)[d.line - 1];
        if (text !== undefined) {
            const gutter = String(d.line);
            const width = d.endLine === d.line ? Math.max(1, d.endColumn - d.column) : Math.max(1, text.length - d.column + 1);
            out += `\n${c.dim}${gutter} |${c.reset} ${text}\n${' '.repeat(gutter.length)} ${c.dim}|${c.reset} ${' '.repeat(d.column - 1)}${c[d.severity]}${'~'.repeat(width)}${c.reset}`;
        }
    }
    return out;
}
