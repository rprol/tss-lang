#!/usr/bin/env node
/**
 * Checks the examples in docs/*.md.
 *
 * A ```scss block preceded by <!-- check --> (or <!-- check dts -->) is
 * followed by its expected output: a ```css block (the CSS), a ```text block
 * (diagnostics as `line:col severity message`) or a ```ts block (the .d.ts).
 * With --write, the expected outputs are filled in or updated.
 *
 * A ```scss block preceded by <!-- file name.tss --> is a file that the
 * checked examples after it on the same page can import.
 *
 * Also checks that every relative link and #anchor in the docs resolves, and
 * that the generated pages are up to date: docs/changelog.md (from
 * CHANGELOG.md) and the live demo in docs/demo/ (from examples/).
 *
 * Usage: node scripts/docs-examples.mjs [--write]   (after `npm run build`)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = join(root, 'docs');

const CHECK = /^<!--\s*check(\s+dts)?\s*-->\s*$/;
const FENCE = /^```(\w*)\s*$/;
const FILE = /^<!--\s*file\s+([\w./-]+\.tss)\s*-->\s*$/;

/** Kramdown-style heading ids. */
export function slug(heading) {
    return heading
        .replace(/`/g, '')
        .replace(/<[^>]+>/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9 _-]/g, '')
        .trim()
        .replace(/ /g, '-')
        .replace(/^[^a-z]+/, '');
}

function readFence(lines, start) {
    const open = FENCE.exec(lines[start] ?? '');
    if (!open) return undefined;
    let end = start + 1;
    while (end < lines.length && lines[end].trim() !== '```') end++;
    return { lang: open[1], start, end, body: lines.slice(start + 1, end).join('\n') };
}

const normalize = s => s.replace(/[ \t]+$/gm, '').trim();

/** Check (or with write: update) one Markdown file. Returns problems. */
async function checkExamples(file, write, compileString) {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    const problems = [];
    let changed = false;
    const files = new Map();
    for (let i = 0; i < lines.length; i++) {
        const named = FILE.exec(lines[i]);
        if (named) {
            const block = readFence(lines, i + 1);
            if (block?.lang === 'scss') files.set(named[1], block.body + '\n');
            else problems.push(`${file}:${i + 1}: <!-- file --> must be followed by a \`\`\`scss block.`);
            continue;
        }
        const check = CHECK.exec(lines[i]);
        if (!check) continue;
        const wantsDts = !!check[1];
        const source = readFence(lines, i + 1);
        if (!source || source.lang !== 'scss') {
            problems.push(`${file}:${i + 1}: <!-- check --> must be followed by a \`\`\`scss block.`);
            continue;
        }
        const result = await compileString(source.body + '\n', '/docs/example.tss', {
            readFile: path => files.get(path.replace(/^\/docs\//, ''))
        });
        const diagnostics = result.diagnostics.map(d => `${d.file ? d.file.replace(/^.*\//, '') + ':' : ''}${d.line}:${d.column} ${d.severity} ${d.message}`).join('\n');
        // The expected block follows after one blank line (or directly).
        let at = source.end + 1;
        while (at < lines.length && lines[at].trim() === '') at++;
        const expected = readFence(lines, at);
        const hasExpected = expected && ['css', 'text', 'ts'].includes(expected.lang);
        const kind = hasExpected ? expected.lang : wantsDts ? 'ts' : diagnostics ? 'text' : 'css';
        const actual = kind === 'text' ? diagnostics : kind === 'ts' ? (result.dts ?? `(errors)\n${diagnostics}`) : (result.css ?? `(errors)\n${diagnostics}`);
        if (kind === 'css' && diagnostics) {
            problems.push(`${file}:${i + 1}: the example has diagnostics, so its output should be a \`\`\`text block:\n${diagnostics}`);
        }
        if (hasExpected && normalize(expected.body) === normalize(actual)) continue;
        if (write) {
            const block = ['```' + kind, ...normalize(actual).split('\n'), '```'];
            if (hasExpected) lines.splice(expected.start, expected.end - expected.start + 1, ...block);
            else lines.splice(source.end + 1, 0, '', ...block);
            changed = true;
        } else {
            problems.push(`${file}:${i + 1}: the example's ${kind} output differs.\n--- expected\n${hasExpected ? normalize(expected.body) : '(missing)'}\n--- actual\n${normalize(actual)}`);
        }
    }
    if (write && changed) writeFileSync(file, lines.join('\n'));
    return problems;
}

/** Headings (outside code fences) of a Markdown file, as ids. */
function anchors(file) {
    const ids = new Set();
    let inFence = false;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (/^```/.test(line)) inFence = !inFence;
        if (inFence) continue;
        const m = /^#{1,6}\s+(.*?)\s*(\{:.*\})?\s*$/.exec(line);
        if (m) ids.add(slug(m[1]));
        const explicit = /\{:\s*#([\w-]+)\s*\}/.exec(line);
        if (explicit) ids.add(explicit[1]);
    }
    return ids;
}

function checkLinks(file) {
    const problems = [];
    let inFence = false;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/^```/.test(line)) inFence = !inFence;
        if (inFence) return;
        const withoutCode = line.replace(/`[^`]*`/g, '');
        for (const m of withoutCode.matchAll(/\]\(([^)\s]+)\)/g)) {
            const target = m[1];
            if (/^[a-z]+:/i.test(target) || target.startsWith('//')) continue;
            const [path, anchor] = target.split('#');
            const targetFile = path ? resolve(dirname(file), path) : file;
            if (!existsSync(targetFile)) {
                problems.push(`${file}:${i + 1}: broken link "${target}": ${path} does not exist.`);
                continue;
            }
            if (anchor && targetFile.endsWith('.md') && !anchors(targetFile).has(anchor)) {
                problems.push(`${file}:${i + 1}: broken link "${target}": no heading "#${anchor}" in ${path || 'this page'}.`);
            }
        }
    });
    return problems;
}

const CHANGELOG_FRONT_MATTER = `---
title: Changelog
parent: Reference
nav_order: 3
---

<!-- Generated from CHANGELOG.md by \`npm run docs:update\`. Edit that file instead. -->

`;

/** Pages generated from other files in the repository: path → content. */
async function generatedPages(compileString) {
    const demo = await compileString(readFileSync(join(root, 'examples/demo.tss'), 'utf8'), 'demo.tss');
    if (!demo.css) throw new Error('examples/demo.tss has errors; fix them first.');
    return new Map([
        ['docs/changelog.md', CHANGELOG_FRONT_MATTER + readFileSync(join(root, 'CHANGELOG.md'), 'utf8')],
        ['docs/demo/index.html', readFileSync(join(root, 'examples/index.html'), 'utf8')],
        ['docs/demo/demo.css', demo.css]
    ]);
}

function syncGenerated(pages, write) {
    const problems = [];
    for (const [path, content] of pages) {
        const file = join(root, path);
        if (existsSync(file) && readFileSync(file, 'utf8') === content) continue;
        if (write) {
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file, content);
        } else {
            problems.push(`${path} is out of date. Run npm run docs:update.`);
        }
    }
    return problems;
}

export async function checkDocs({ write = false } = {}) {
    const { compileString } = await import(join(root, 'out/index.js'));
    const problems = syncGenerated(await generatedPages(compileString), write);
    const files = readdirSync(docsDir).filter(f => f.endsWith('.md')).map(f => join(docsDir, f));
    let examples = 0;
    for (const file of files) {
        examples += readFileSync(file, 'utf8').split('\n').filter(l => CHECK.test(l)).length;
        problems.push(...await checkExamples(file, write, compileString));
        problems.push(...checkLinks(file));
    }
    return { problems: problems.map(p => p.replace(root + '/', '')), files: files.length, examples };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const write = process.argv.includes('--write');
    const { problems, files, examples } = await checkDocs({ write });
    if (problems.length) {
        console.error(problems.join('\n\n'));
        console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} in the docs.`);
        process.exit(1);
    }
    console.log(`${write ? 'Updated' : 'Checked'} ${examples} examples and the links in ${files} pages.`);
}
