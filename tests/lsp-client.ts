/** A minimal LSP client over stdio, for tests. */
import { spawn, type ChildProcess } from 'node:child_process';

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

export class LspClient {
    private readonly proc: ChildProcess;
    private buffer = Buffer.alloc(0);
    private nextId = 1;
    private readonly pending = new Map<number, Pending>();
    private readonly listeners: Array<(method: string, params: any) => void> = [];
    stderr = '';

    constructor(serverPath: string, env: NodeJS.ProcessEnv = process.env) {
        this.proc = spawn(process.execPath, [serverPath, '--stdio'], { stdio: ['pipe', 'pipe', 'pipe'], env });
        this.proc.stdout!.on('data', (chunk: Buffer) => this.onData(chunk));
        this.proc.stderr!.on('data', (chunk: Buffer) => (this.stderr += chunk.toString()));
    }

    private onData(chunk: Buffer) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        for (;;) {
            const headerEnd = this.buffer.indexOf('\r\n\r\n');
            if (headerEnd < 0) return;
            const length = Number(/Content-Length: (\d+)/i.exec(this.buffer.subarray(0, headerEnd).toString())?.[1]);
            if (this.buffer.length < headerEnd + 4 + length) return;
            const body = JSON.parse(this.buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
            this.buffer = this.buffer.subarray(headerEnd + 4 + length);
            if (body.id !== undefined && body.method === undefined) {
                const p = this.pending.get(body.id);
                this.pending.delete(body.id);
                if (body.error) p?.reject(body.error);
                else p?.resolve(body.result);
            } else if (body.id !== undefined && body.method) {
                // Server → client request (e.g. workspace/configuration): answer with nulls.
                const result = body.method === 'workspace/configuration' ? (body.params?.items ?? []).map(() => null) : null;
                this.send({ jsonrpc: '2.0', id: body.id, result });
            } else if (body.method) {
                for (const l of this.listeners) l(body.method, body.params);
            }
        }
    }

    private send(message: object) {
        const json = JSON.stringify(message);
        this.proc.stdin!.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
    }

    request<T = any>(method: string, params: unknown): Promise<T> {
        const id = this.nextId++;
        return new Promise<T>((resolve, reject) => {
            this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
            this.send({ jsonrpc: '2.0', id, method, params });
        });
    }

    notify(method: string, params: unknown) {
        this.send({ jsonrpc: '2.0', method, params });
    }

    waitFor<T = any>(method: string, predicate: (params: any) => boolean = () => true, timeout = 15000): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${method}`)), timeout);
            this.listeners.push((m, params) => {
                if (m === method && predicate(params)) {
                    clearTimeout(timer);
                    resolve(params);
                }
            });
        });
    }

    async initialize() {
        await this.request('initialize', { processId: process.pid, rootUri: null, capabilities: {}, workspaceFolders: null });
        this.notify('initialized', {});
    }

    async stop() {
        try {
            await this.request('shutdown', null);
            this.notify('exit', null);
        } catch {
            // already gone
        }
        this.proc.kill();
    }
}
