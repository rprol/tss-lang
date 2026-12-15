/**
 * compileString(source, fileName): fresh services per call, so sources never see each other.
 */
import { createBuiltinDocument } from './language/builtins.js';
import { EmptyFileSystem, URI } from 'langium';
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

let counter = 0;

export async function compileString(source: string, fileName = 'input.tss'): Promise<CompileResult> {
    const { shared } = createTssServices(EmptyFileSystem);
    const uri = URI.parse(`memory:///${++counter}/${encodeURIComponent(fileName.replace(/^.*[\\/]/, ''))}`);
    const document = shared.workspace.LangiumDocumentFactory.fromString<Stylesheet>(source, uri);
    const builtins = createBuiltinDocument(shared);
    shared.workspace.LangiumDocuments.addDocument(builtins);
    shared.workspace.LangiumDocuments.addDocument(document);
    await shared.workspace.DocumentBuilder.build([builtins, document], { validation: true });
    const diagnostics = (document.diagnostics ?? [])
        .map(toTssDiagnostic)
        .sort((a, b) => a.line - b.line || a.column - b.column || a.message.localeCompare(b.message));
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
