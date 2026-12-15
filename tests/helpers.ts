import { compileString, type CompileResult, type TssDiagnostic } from '../out/index.js';

export async function compile(source: string): Promise<CompileResult> {
    return compileString(source, 'test.tss');
}

const isLint = (d: TssDiagnostic) => d.message.startsWith('Hard-coded ');

/** Diagnostics as `line:col severity message` lines, without token recommendations. */
export function diag(result: CompileResult): string[] {
    return result.diagnostics.filter(d => !isLint(d)).map(d => `${d.line}:${d.column} ${d.severity} ${d.message}`);
}

/** Messages, without token recommendations. */
export function messages(result: CompileResult): string[] {
    return result.diagnostics.filter(d => !isLint(d)).map(d => d.message);
}

/** Every message, token recommendations included. */
export function allMessages(result: CompileResult): string[] {
    return result.diagnostics.map(d => d.message);
}

export async function css(source: string): Promise<string> {
    const result = await compile(source);
    if (result.errors.length) throw new Error('Unexpected errors:\n' + diag(result).join('\n'));
    return result.css!;
}
