import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronExe = path.join(rootDir, 'node_modules', 'electron', 'dist', 'electron.exe');
const runnerScript = path.join(rootDir, 'scripts', 'capture-video-runner.cjs');
const framesDir = path.join(os.tmpdir(), 'vortex-video-frames');
const outDir = path.join(rootDir, 'docs', 'media');
const gifOut = path.join(outDir, 'demo-preview.gif');
const mp4Out = path.join(outDir, 'demo-preview.mp4');
const paletteOut = path.join(framesDir, 'palette.png');

if (!fs.existsSync(electronExe)) {
  console.error('Electron binary not found at:', electronExe);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

console.log('[VORTEX Video] Capturing multi-scene Electron walkthrough...');
const capRes = spawnSync(electronExe, [runnerScript], {
  cwd: rootDir,
  stdio: 'inherit',
  windowsHide: true,
  env: { ...process.env, VORTEX_FRAMES_DIR: framesDir },
});

if (capRes.status !== 0) {
  console.error('[VORTEX Video] Electron capture failed with exit code:', capRes.status);
  process.exit(capRes.status ?? 1);
}

const inputPattern = path.join(framesDir, 'frame-%04d.png');

console.log('[VORTEX Video] Encoding demo-preview.mp4...');
const mp4Res = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-framerate',
    '10',
    '-i',
    inputPattern,
    '-vf',
    'scale=1280:800:flags=lanczos',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4Out,
  ],
  { cwd: rootDir, stdio: 'inherit', windowsHide: true }
);

if (mp4Res.status !== 0) {
  console.error('[VORTEX Video] FFmpeg MP4 encode failed');
  process.exit(mp4Res.status ?? 1);
}

console.log('[VORTEX Video] Generating optimized palette for demo-preview.gif...');
const palRes = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-framerate',
    '10',
    '-i',
    inputPattern,
    '-vf',
    'fps=10,scale=1120:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff',
    paletteOut,
  ],
  { cwd: rootDir, stdio: 'inherit', windowsHide: true }
);

if (palRes.status !== 0) {
  console.error('[VORTEX Video] FFmpeg palettegen failed');
  process.exit(palRes.status ?? 1);
}

console.log('[VORTEX Video] Encoding demo-preview.gif...');
const gifRes = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-framerate',
    '10',
    '-i',
    inputPattern,
    '-i',
    paletteOut,
    '-lavfi',
    'fps=10,scale=1120:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop',
    '0',
    gifOut,
  ],
  { cwd: rootDir, stdio: 'inherit', windowsHide: true }
);

if (gifRes.status !== 0) {
  console.error('[VORTEX Video] FFmpeg GIF encode failed');
  process.exit(gifRes.status ?? 1);
}

const gifKb = Math.round(fs.statSync(gifOut).size / 1024);
const mp4Kb = Math.round(fs.statSync(mp4Out).size / 1024);
console.log(`[VORTEX Video] Done! demo-preview.gif (${gifKb} KB), demo-preview.mp4 (${mp4Kb} KB)`);

fs.rmSync(framesDir, { recursive: true, force: true });
