/**
 * Bundles the extension (dist/extension.js) and the language server (dist/server.js).
 */
import * as esbuild from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(new URL('../../package.json', import.meta.url));
// css-tree's ESM entry loads its data with createRequire, which doesn't bundle: use the prebuilt bundle.
const cssTree = join(dirname(require.resolve('css-tree/package.json')), 'dist/csstree.esm.js');

const production = process.argv.includes('--production');
const common = {
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: !production,
    minify: production,
    logLevel: 'info',
    alias: { 'css-tree': cssTree }
};

await esbuild.build({ ...common, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js', external: ['vscode'] });
await esbuild.build({ ...common, entryPoints: ['../../src/language/main.ts'], outfile: 'dist/server.js' });
