import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import sudo from 'sudo-prompt';

const execFileAsync = promisify(execFile);

let cachedIsAdmin: boolean | null = null;

export interface ExecOutput {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number;
}

export function encodePowerShellCommand(script: string): string {
  const utf8Preamble = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n';
  return Buffer.from(utf8Preamble + script, 'utf16le').toString('base64');
}

export async function runPowerShell(
  script: string,
  timeoutMs = 15000
): Promise<ExecOutput> {
  const encoded = encodePowerShellCommand(script);
  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
    );
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim(), code: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    return {
      ok: false,
      stdout: (e.stdout ?? '').trim(),
      stderr: (e.stderr ?? e.message ?? 'PowerShell error').trim(),
      code: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

export async function runBinary(
  binary: string,
  args: string[],
  timeoutMs = 15000
): Promise<ExecOutput> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim(), code: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    return {
      ok: false,
      stdout: (e.stdout ?? '').trim(),
      stderr: (e.stderr ?? e.message ?? 'Execution error').trim(),
      code: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

export async function checkIsAdmin(): Promise<boolean> {
  if (cachedIsAdmin !== null) return cachedIsAdmin;
  const res = await runPowerShell(
    '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
  );
  cachedIsAdmin = res.ok && res.stdout.toLowerCase().includes('true');
  return cachedIsAdmin;
}

export function resetAdminCache(): void {
  cachedIsAdmin = null;
}

export async function runElevatedPowerShell(script: string): Promise<ExecOutput> {
  const isAdmin = await checkIsAdmin();
  if (isAdmin) {
    return runPowerShell(script, 30000);
  }

  const tmpScript = path.join(os.tmpdir(), `vortex-elev-${Date.now()}-${Math.random().toString(36).slice(2)}.ps1`);
  await fs.writeFile(tmpScript, script, 'utf8');

  return new Promise<ExecOutput>((resolve) => {
    const cmd = `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tmpScript}"`;
    sudo.exec(cmd, { name: 'VORTEX Optimizer' }, async (error, stdout, stderr) => {
      try {
        await fs.unlink(tmpScript);
      } catch {
        // ignore temp cleanup failure
      }
      if (error) {
        resolve({
          ok: false,
          stdout: (stdout ?? '').toString().trim(),
          stderr: (stderr ?? error.message ?? 'UAC elevation denied or failed').toString().trim(),
          code: 1,
        });
        return;
      }
      resolve({
        ok: true,
        stdout: (stdout ?? '').toString().trim(),
        stderr: (stderr ?? '').toString().trim(),
        code: 0,
      });
    });
  });
}

export async function queryRegValue(keyPath: string, valueName: string): Promise<string | null> {
  const res = await runBinary('reg.exe', ['query', keyPath, '/v', valueName]);
  if (!res.ok) return null;
  const lines = res.stdout.split(/\r?\n/);
  for (const line of lines) {
    const match = line.trim().match(/^(.+?)\s+(REG_\w+)\s+(.*)$/);
    if (match && match[1].trim().toLowerCase() === valueName.toLowerCase()) {
      return match[3].trim();
    }
  }
  return null;
}
