import { compileString, type CompileResult } from '../out/index.js';

export async function compile(source: string): Promise<CompileResult> {
    return compileString(source, 'test.tss');
}

/** Diagnostics as `line:col severity message` lines. */
export function diag(result: CompileResult): string[] {
    return result.diagnostics.map(d => `${d.line}:${d.column} ${d.severity} ${d.message}`);
}

/** Only the messages. */
export function messages(result: CompileResult): string[] {
    return result.diagnostics.map(d => d.message);
}

export async function css(source: string): Promise<string> {
    const result = await compile(source);
    if (result.errors.length) throw new Error('Unexpected errors:\n' + diag(result).join('\n'));
    return result.css!;
}
