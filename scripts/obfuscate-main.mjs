import fs from 'node:fs/promises';
import path from 'node:path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const ROOT = path.resolve(process.cwd(), 'dist-electron');

async function walkJsFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkJsFiles(full)));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

async function run() {
  const files = await walkJsFiles(ROOT);
  let totalBefore = 0;
  let totalAfter = 0;

  for (const filePath of files) {
    const source = await fs.readFile(filePath, 'utf8');
    totalBefore += source.length;

    const result = JavaScriptObfuscator.obfuscate(source, {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.55,
      deadCodeInjection: false,
      disableConsoleOutput: false,
      identifierNamesGenerator: 'hexadecimal',
      renameGlobals: false,
      rotateStringArray: true,
      selfDefending: false,
      splitStrings: true,
      splitStringsChunkLength: 10,
      stringArray: true,
      stringArrayEncoding: ['rc4'],
      stringArrayThreshold: 0.8,
      target: 'node',
      transformObjectKeys: false,
    });

    const out = result.getObfuscatedCode();
    totalAfter += out.length;
    await fs.writeFile(filePath, out, 'utf8');
  }

  console.log(
    `[VORTEX Build] Ofuscados ${files.length} arquivos do Main Process (${Math.round(totalBefore / 1024)} KB -> ${Math.round(totalAfter / 1024)} KB).`
  );
}

run().catch((err) => {
  console.error('[VORTEX Build] Falha na ofuscacao:', err);
  process.exit(1);
});
