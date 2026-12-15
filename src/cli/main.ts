#!/usr/bin/env node
/**
 * tssc <file.tss> [-o out.css] [--check] [--dts]
 */
import { readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { compileString, formatDiagnostic } from '../compiler.js';

const USAGE = `Usage: tssc <file.tss> [-o out.css] [--check] [--dts]

  -o, --out <file>  write the CSS to <file> (default: <file>.css next to the input)
  --check           only check the file, write nothing
  --dts             also write <file>.tss.d.ts with class, theme and variant types
  -h, --help        show this help`;

async function main(args: string[]): Promise<number> {
    let input: string | undefined;
    let out: string | undefined;
    let check = false;
    let dts = false;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '-h' || arg === '--help') {
            console.log(USAGE);
            return 0;
        } else if (arg === '-o' || arg === '--out') {
            out = args[++i];
            if (!out) return usageError('-o needs a file name.');
        } else if (arg === '--check') {
            check = true;
        } else if (arg === '--dts') {
            dts = true;
        } else if (arg.startsWith('-')) {
            return usageError(`Unknown option "${arg}".`);
        } else if (input) {
            return usageError('Give one input file.');
        } else {
            input = arg;
        }
    }
    if (!input) return usageError('Give an input file.');

    let source: string;
    try {
        source = await readFile(input, 'utf8');
    } catch {
        console.error(`tssc: cannot read "${input}".`);
        return 1;
    }
    const color = !!process.stderr.isTTY && !process.env.NO_COLOR;
    const result = await compileString(source, input);
    const sources = new Map<string, string | undefined>();
    for (const d of result.diagnostics) {
        if (d.file && !sources.has(d.file)) sources.set(d.file, await readFile(d.file, 'utf8').catch(() => undefined));
        const text = d.file ? sources.get(d.file) : source;
        console.error(formatDiagnostic(d, d.file ? relative(process.cwd(), d.file) : input, text, { color }) + '\n');
    }
    if (result.errors.length) {
        const n = result.errors.length;
        console.error(`${n} error${n === 1 ? '' : 's'}${result.warnings.length ? `, ${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'}` : ''}.`);
        return 1;
    }
    if (check) return 0;
    const cssFile = out ?? input.replace(/\.tss$/, '') + '.css';
    await writeFile(cssFile, result.css ?? '');
    const written = [cssFile];
    if (dts) {
        const dtsFile = input + '.d.ts';
        await writeFile(dtsFile, result.dts ?? '');
        written.push(dtsFile);
    }
    console.log(`Wrote ${written.join(' and ')}.`);
    return 0;
}

function usageError(message: string): number {
    console.error(`tssc: ${message}\n\n${USAGE}`);
    return 1;
}

main(process.argv.slice(2)).then(code => process.exit(code), err => {
    console.error(err);
    process.exit(1);
});
