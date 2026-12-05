import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist-electron');

fs.mkdirSync(outDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: [path.join(rootDir, 'electron/main.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    outfile: path.join(outDir, 'main.cjs'),
    sourcemap: true,
  }),
  build({
    entryPoints: [path.join(rootDir, 'electron/preload.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    outfile: path.join(outDir, 'preload.cjs'),
    sourcemap: true,
  }),
]);

const ptySrc = path.join(rootDir, 'electron/pty-bridge.py');
const ptyDst = path.join(outDir, 'pty-bridge.py');
if (fs.existsSync(ptySrc)) {
  fs.copyFileSync(ptySrc, ptyDst);
  fs.chmodSync(ptyDst, 0o755);
}

console.log('Built dist-electron/{main.cjs,preload.cjs,pty-bridge.py}');
