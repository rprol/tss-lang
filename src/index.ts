/**
 * Public API of tss-lang.
 */
export { compileString, formatDiagnostic } from './compiler.js';
export type { CompileOptions, CompileResult, TssDiagnostic, Severity } from './compiler.js';
export { createTssServices } from './language/tss-module.js';
export type { TssServices } from './language/tss-module.js';
