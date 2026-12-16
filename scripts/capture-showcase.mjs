import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronExe = path.join(rootDir, 'node_modules', 'electron', 'dist', 'electron.exe');
const runnerScript = path.join(rootDir, 'scripts', 'capture-electron-runner.cjs');

if (!fs.existsSync(electronExe)) {
  console.error('Electron binary not found at:', electronExe);
  process.exit(1);
}

console.log('[VORTEX Capture] Generating brand icon.png and 1440x900@2x showcase PNGs...');
const res = spawnSync(electronExe, [runnerScript], {
  cwd: rootDir,
  stdio: 'inherit',
  windowsHide: true,
});

if (res.status !== 0) {
  console.error('[VORTEX Capture] Failed with exit code:', res.status);
  process.exit(res.status ?? 1);
}

const outDir = path.join(rootDir, 'docs', 'media');
const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.png'));
console.log('[VORTEX Capture] Saved screenshots:', files.join(', '));
