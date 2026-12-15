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

    it('completes qualified token names', async () => {
        const result = await client.request('textDocument/completion', { textDocument: { uri }, position: { line: 5, character: 16 } });
        const labels = (result.items ?? result).map((i: any) => i.label);
        expect(labels).toContain('Theme.space');
    });
});
