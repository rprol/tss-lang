/**
 * Smoke test of the bundles: load dist/extension.js with a stubbed `vscode`
 * module, and talk LSP to dist/server.js over stdio.
 */
import { spawn } from 'node:child_process';
import Module, { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);

// 1. The extension bundle loads and exports activate/deactivate.
const load = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'vscode') return new Proxy({}, { get: () => new Proxy(function () {}, { get: () => () => {} }) });
    return load.call(this, request, ...rest);
};
const extension = require('../dist/extension.js');
Module._load = load;
assert.equal(typeof extension.activate, 'function', 'activate is exported');
assert.equal(typeof extension.deactivate, 'function', 'deactivate is exported');
console.log('ok - dist/extension.js loads with a stubbed vscode module');

// 2. The server bundle answers LSP over stdio.
const server = spawn(process.execPath, [new URL('../dist/server.js', import.meta.url).pathname, '--stdio'], { stdio: ['pipe', 'pipe', 'inherit'] });
let buffer = Buffer.alloc(0);
const waiters = [];
server.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        const length = Number(/Content-Length: (\d+)/i.exec(buffer.subarray(0, end).toString())[1]);
        if (buffer.length < end + 4 + length) return;
        const message = JSON.parse(buffer.subarray(end + 4, end + 4 + length).toString());
        buffer = buffer.subarray(end + 4 + length);
        if (message.id !== undefined && message.method) {
            send({ jsonrpc: '2.0', id: message.id, result: message.method === 'workspace/configuration' ? message.params.items.map(() => null) : null });
            continue;
        }
        for (const w of [...waiters]) if (w.test(message)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(message); }
    }
});
const send = m => { const json = JSON.stringify(m); server.stdin.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`); };
const wait = test => new Promise((resolve, reject) => {
    waiters.push({ test, resolve });
    setTimeout(() => reject(new Error('timeout')), 15000).unref();
});

send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { processId: process.pid, rootUri: null, capabilities: {} } });
const init = await wait(m => m.id === 1);
assert.ok(init.result.capabilities.definitionProvider, 'definition provider');
assert.ok(init.result.capabilities.completionProvider, 'completion provider');
send({ jsonrpc: '2.0', method: 'initialized', params: {} });
const uri = 'file:///smoke.tss';
const diagnostics = wait(m => m.method === 'textDocument/publishDiagnostics' && m.params.uri === uri);
send({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: 'tss', version: 1, text: 'class A { colour: red; }' } } });
const published = await diagnostics;
assert.deepEqual(published.params.diagnostics.map(d => d.message), ['Unknown CSS property "colour". Did you mean "color"?']);
console.log('ok - dist/server.js publishes diagnostics');
send({ jsonrpc: '2.0', id: 2, method: 'shutdown' });
await wait(m => m.id === 2);
send({ jsonrpc: '2.0', method: 'exit' });
server.kill();
console.log('ok - smoke test passed');
