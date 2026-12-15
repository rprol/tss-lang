/**
 * The language server over stdio: diagnostics, go-to-definition, completion.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LspClient } from './lsp-client.js';

const SOURCE = `tokens Theme { space: length = 8px; }
interface Palette { bg: color; }
theme Light implements Palette { bg = white; }
class Base { padding: Theme.space; }
class Card extends Base { background: Palette.bg; colour: red;
  margin: Theme. ; }
tokens Space: length { sm = 4px; md = Space.sm * 2; }
dark theme Dark implements Palette { bg = black; }
class Box extends Base { margin: Space.md; }
class Column { use stack(Space.sm); }
`;
const uri = 'file:///virtual/test.tss';

describe('language server', () => {
    let client: LspClient;
    let diagnostics: any;

    beforeAll(async () => {
        client = new LspClient('out/language/main.js');
        await client.initialize();
        const published = client.waitFor('textDocument/publishDiagnostics', p => p.uri === uri);
        client.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'tss', version: 1, text: SOURCE } });
        diagnostics = await published;
    });

    afterAll(async () => client?.stop());

    it('publishes friendly diagnostics', () => {
        const messages = diagnostics.diagnostics.map((d: any) => d.message);
        expect(messages).toContain('Unknown CSS property "colour". Did you mean "color"?');
        expect(messages.filter((m: string) => /mixin/.test(m))).toEqual([]);
        expect(messages.some((m: string) => /Unexpected ";"/.test(m))).toBe(true);
    });

    const definition = async (line: number, character: number) => {
        const result = await client.request('textDocument/definition', { textDocument: { uri }, position: { line, character } });
        return result?.[0]?.targetSelectionRange?.start;
    };

    it('goes to the definition of a token', async () => {
        expect(await definition(3, 30)).toEqual({ line: 0, character: 15 });
    });

    it('goes to the definition of a theme member', async () => {
        expect(await definition(4, 46)).toEqual({ line: 1, character: 20 });
    });

    it('goes to the definition of a parent class', async () => {
        expect(await definition(4, 20)).toEqual({ line: 3, character: 6 });
    });

    const hover = async (line: number, character: number): Promise<string | undefined> => {
        const result = await client.request('textDocument/hover', { textDocument: { uri }, position: { line, character } });
        return result?.contents?.value;
    };

    it('shows a token\'s type and computed value on hover', async () => {
        expect(await hover(8, 35)).toBe('**Space.md**: length\n\n`Space.sm * 2` → `8px`');
        expect(await hover(0, 16)).toBe('**Theme.space**: length\n\n`8px`');
    });

    it('shows a theme member\'s value in each theme on hover', async () => {
        const text = await hover(4, 47);
        expect(text).toContain('**Palette.bg**: color, compiled to `var(--palette-bg)`');
        expect(text).toContain('| Light (default) | `white` |');
        expect(text).toContain('| Dark (dark) | `black` |');
    });

    it('shows a class\'s compiled CSS on hover', async () => {
        const text = await hover(8, 7);
        expect(text).toContain('class **Box** → `.box`, extends Base');
        expect(text).toContain('```css\n/* extends Base */\n.box {\n  padding: 8px;\n  margin: 8px;\n}\n```');
    });

    it('knows the layout library', async () => {
        expect(await hover(9, 20)).toBe('```scss\nmixin stack(space: length = 1rem)\n```');
    });

    it('completes qualified token names', async () => {
        const result = await client.request('textDocument/completion', { textDocument: { uri }, position: { line: 5, character: 16 } });
        const labels = (result.items ?? result).map((i: any) => i.label);
        expect(labels).toContain('Theme.space');
    });
});

describe('language server with imports', () => {
    let client: LspClient;
    const shared = 'file:///virtual/imports/shared.tss';
    const page = 'file:///virtual/imports/page.tss';
    const other = 'file:///virtual/imports/other.tss';
    const open = async (uri: string, text: string) => {
        const published = client.waitFor('textDocument/publishDiagnostics', p => p.uri === uri);
        client.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'tss', version: 1, text } });
        return (await published).diagnostics.map((d: any) => d.message);
    };

    beforeAll(async () => {
        client = new LspClient('out/language/main.js');
        await client.initialize();
    });

    afterAll(async () => client?.stop());

    it('sees the names of imported files, and only those', async () => {
        expect(await open(shared, 'tokens Brand: length { gap = 8px; }\n')).toEqual([]);
        expect(await open(page, 'import "shared.tss";\nclass Page { gap: Brand.gap; }\n')).toEqual([]);
        expect(await open(other, 'class Other { gap: Brand.gap; }\n')).toEqual(['Unknown token "Brand.gap".']);
    });

    it('goes to a definition in an imported file', async () => {
        const result = await client.request('textDocument/definition', { textDocument: { uri: page }, position: { line: 1, character: 20 } });
        expect(result?.[0]?.targetUri).toBe(shared);
        expect(result?.[0]?.targetSelectionRange?.start).toEqual({ line: 0, character: 23 });
    });

    it('shows what an imported file declares on hover', async () => {
        const result = await client.request('textDocument/hover', { textDocument: { uri: page }, position: { line: 0, character: 10 } });
        expect(result?.contents?.value).toBe('**shared.tss**\n\nDeclares `Brand`.');
    });

    it('shows the stops of @keyframes on hover', async () => {
        const uri = 'file:///virtual/imports/motion.tss';
        expect(await open(uri, '@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }\n')).toEqual([]);
        const result = await client.request('textDocument/hover', { textDocument: { uri }, position: { line: 0, character: 13 } });
        expect(result?.contents?.value).toBe('@keyframes **fadeIn**\n\nKeyframes: `from`, `to`. Use it with `animation: fadeIn 300ms;`');
    });

    it('names the layer of a class on hover', async () => {
        const uri = 'file:///virtual/imports/layered.tss';
        expect(await open(uri, '@layer components;\n@layer components { class Chip { margin: 0; } }\n')).toEqual([]);
        const result = await client.request('textDocument/hover', { textDocument: { uri }, position: { line: 1, character: 27 } });
        expect(result?.contents?.value).toMatch(/^class \*\*Chip\*\* → `\.chip`, in layer components/);
    });

    it('checks the importing file again when an imported file changes', async () => {
        const republished = client.waitFor('textDocument/publishDiagnostics', p => p.uri === page && p.diagnostics.length > 0);
        client.notify('textDocument/didChange', {
            textDocument: { uri: shared, version: 2 },
            contentChanges: [{ text: 'tokens Brand: length { gaps = 8px; }\n' }]
        });
        const messages = (await republished).diagnostics.map((d: any) => d.message);
        expect(messages).toEqual(['"Brand" has no member "gap". Did you mean "Brand.gaps"?']);
    });
});
