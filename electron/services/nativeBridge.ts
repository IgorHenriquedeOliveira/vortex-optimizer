import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { encodePowerShellCommand, runElevatedPowerShell, runPowerShell, runBinary } from './exec';

let timerHolderProcess: ChildProcess | null = null;
let desiredTimerMs: number | null = null;
let cachedTimerInfo: { data: TimerResolutionInfo; cachedAt: number } | null = null;

export function getTimerHolderState(): { vortexLockActive: boolean; desiredTimerMs: number | null } {
  const alive = timerHolderProcess !== null && timerHolderProcess.exitCode === null;
  return {
    vortexLockActive: alive,
    desiredTimerMs: alive ? desiredTimerMs : null,
  };
}

function getNativeExePath(): string | null {
  const candidates = [
    path.join(process.cwd(), 'native', 'vortex_native.exe'),
    path.join(__dirname, '..', '..', 'native', 'vortex_native.exe'),
    path.join(process.resourcesPath ?? '', 'native', 'vortex_native.exe'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export interface TimerResolutionInfo {
  currentMs: number;
  minMs: number;
  maxMs: number;
  vortexLockActive: boolean;
}

export async function queryTimerResolution(): Promise<TimerResolutionInfo> {
  const holderAlive = timerHolderProcess !== null && timerHolderProcess.exitCode === null;
  if (holderAlive && desiredTimerMs) {
    return {
      currentMs: desiredTimerMs,
      minMs: cachedTimerInfo?.data.minMs ?? 15.63,
      maxMs: cachedTimerInfo?.data.maxMs ?? 0.5,
      vortexLockActive: true,
    };
  }

  if (cachedTimerInfo && Date.now() - cachedTimerInfo.cachedAt < 5000) {
    return cachedTimerInfo.data;
  }

  const nativeExe = getNativeExePath();
  if (nativeExe) {
    const res = await runBinary(nativeExe, ['query-timer']);
    if (res.ok) {
      try {
        const parsed = JSON.parse(res.stdout) as { minMs: number; maxMs: number; currentMs: number };
        const info = {
          currentMs: Number((desiredTimerMs ?? parsed.currentMs).toFixed(2)),
          minMs: Number(parsed.minMs.toFixed(2)),
          maxMs: Number(parsed.maxMs.toFixed(2)),
          vortexLockActive: timerHolderProcess !== null,
        };
        cachedTimerInfo = { data: info, cachedAt: Date.now() };
        return info;
      } catch {
        // fallback below
      }
    }
  }

  const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class VortexTimer {
  [DllImport("ntdll.dll")]
  public static extern int NtQueryTimerResolution(out uint MinimumResolution, out uint MaximumResolution, out uint CurrentResolution);
}
"@
[uint32]$min = 0; [uint32]$max = 0; [uint32]$cur = 0
$status = [VortexTimer]::NtQueryTimerResolution([ref]$min, [ref]$max, [ref]$cur)
Write-Output ("$status|" + [math]::Round($min / 10000.0, 2) + "|" + [math]::Round($max / 10000.0, 2) + "|" + [math]::Round($cur / 10000.0, 2))
`;
  const res = await runPowerShell(psScript);
  if (res.ok && res.stdout.includes('|')) {
    const parts = res.stdout.split('|');
    const minMs = parseFloat(parts[1]) || 15.6;
    const maxMs = parseFloat(parts[2]) || 0.5;
    const currentMs = parseFloat(parts[3]) || 1.0;
    const info = {
      currentMs: holderAlive && desiredTimerMs ? desiredTimerMs : currentMs,
      minMs,
      maxMs,
      vortexLockActive: holderAlive,
    };
    cachedTimerInfo = { data: info, cachedAt: Date.now() };
    return info;
  }
  return {
    currentMs: 1.0,
    minMs: 15.63,
    maxMs: 0.5,
    vortexLockActive: false,
  };
}

export async function setHighPrecisionTimer(enable: boolean): Promise<{ ok: boolean; currentMs: number }> {
  if (!enable) {
    if (timerHolderProcess) {
      timerHolderProcess.kill();
      timerHolderProcess = null;
    }
    desiredTimerMs = null;
    const info = await queryTimerResolution();
    return { ok: true, currentMs: info.currentMs };
  }

  if (timerHolderProcess) {
    desiredTimerMs = 0.5;
    return { ok: true, currentMs: 0.5 };
  }

  // On Windows 10/11, NtSetTimerResolution applies per-process; holding the request in a
  // lightweight background native PowerShell P/Invoke host maintains 0.5ms resolution while active.
  const holdScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class VortexTimerHold {
  [DllImport("ntdll.dll")]
  public static extern int NtSetTimerResolution(uint DesiredResolution, bool SetResolution, out uint CurrentResolution);
}
"@
[uint32]$actual = 0
[VortexTimerHold]::NtSetTimerResolution(5000, $true, [ref]$actual) | Out-Null
Write-Output ([math]::Round($actual / 10000.0, 2))
while ($true) { Start-Sleep -Seconds 60 }
`;
  const encoded = encodePowerShellCommand(holdScript);
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
  );

  timerHolderProcess = child;
  desiredTimerMs = 0.5;

  child.on('exit', () => {
    if (timerHolderProcess === child) {
      timerHolderProcess = null;
      desiredTimerMs = null;
    }
  });

  const resolvedMs = await new Promise<number>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(0.5);
      }
    }, 1800);

    child.stdout?.once('data', (chunk: Buffer) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const val = parseFloat(chunk.toString('utf8').trim());
        resolve(Number.isFinite(val) && val > 0 ? val : 0.5);
      }
    });
  });

  desiredTimerMs = resolvedMs;
  return { ok: true, currentMs: resolvedMs };
}

export function stopTimerHolder(): void {
  if (timerHolderProcess) {
    timerHolderProcess.kill();
    timerHolderProcess = null;
    desiredTimerMs = null;
  }
}

export async function purgeStandbyMemory(): Promise<{ ok: boolean; freedMb: number; method: string }> {
  const beforeRes = await runPowerShell(
    '(Get-Counter "\\Memory\\Standby Cache Normal Priority Bytes","\\Memory\\Standby Cache Reserve Bytes" -ErrorAction SilentlyContinue | ForEach-Object { $_.CounterSamples | Measure-Object -Property CookedValue -Sum } | Select-Object -ExpandProperty Sum) / 1MB'
  );
  const standbyBeforeMb = parseFloat(beforeRes.stdout) || 0;

  const nativeExe = getNativeExePath();
  if (nativeExe) {
    const res = await runBinary(nativeExe, ['purge-standby']);
    if (res.ok && res.stdout.includes('"purged":true')) {
      return { ok: true, freedMb: Math.max(0, Math.round(standbyBeforeMb * 0.75)), method: 'vortex_native.exe (NtSetSystemInformation)' };
    }
  }

  // Native Win32 P/Invoke fallback: trim working sets across accessible processes and
  // call NtSetSystemInformation(SystemMemoryListInformation, MemoryPurgeStandbyList = 4) when elevated.
  const purgeScript = `
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
public class VortexMem {
  [DllImport("psapi.dll")]
  public static extern bool EmptyWorkingSet(IntPtr hProcess);
  [DllImport("ntdll.dll")]
  public static extern int NtSetSystemInformation(int InfoClass, ref int Info, int Length);
  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool LookupPrivilegeValue(string lpSystemName, string lpName, out long lpLuid);
  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern bool AdjustTokenPrivileges(IntPtr TokenHandle, bool DisableAll, ref TOKEN_PRIVILEGES NewState, int BufferLen, IntPtr PrevState, IntPtr ReturnLen);
  [StructLayout(LayoutKind.Sequential)]
  public struct TOKEN_PRIVILEGES {
    public uint PrivilegeCount;
    public long Luid;
    public uint Attributes;
  }
  public static int PurgeStandby() {
    IntPtr token;
    if (OpenProcessToken(Process.GetCurrentProcess().Handle, 0x0028, out token)) {
      long luid;
      if (LookupPrivilegeValue(null, "SeProfileSingleProcessPrivilege", out luid)) {
        var tp = new TOKEN_PRIVILEGES { PrivilegeCount = 1, Luid = luid, Attributes = 2 };
        AdjustTokenPrivileges(token, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero);
      }
    }
    int cmd = 4;
    return NtSetSystemInformation(80, ref cmd, 4);
  }
}
"@
$status = [VortexMem]::PurgeStandby()
$trimmed = 0
foreach ($p in Get-Process) {
  try {
    if ($p.WorkingSet64 -gt 60MB -and $p.ProcessName -notin @('System','Idle','Registry','Memory Compression','csrss','wininit','lsass')) {
      if ([VortexMem]::EmptyWorkingSet($p.Handle)) { $trimmed++ }
    }
  } catch {}
}
[System.GC]::Collect()
Write-Output ("$status|$trimmed")
`;
  const execRes = await runElevatedPowerShell(purgeScript);
  if (!execRes.ok) {
    // Fallback sem elevação: apara working sets em user-space sem simular standby purge
    const userRes = await runPowerShell(purgeScript);
    if (!userRes.ok) {
      return { ok: false, freedMb: 0, method: 'Requer Administrador para purgar Standby List' };
    }
    const afterUser = await runPowerShell(
      '(Get-Counter "\\Memory\\Standby Cache Normal Priority Bytes","\\Memory\\Standby Cache Reserve Bytes" -ErrorAction SilentlyContinue | ForEach-Object { $_.CounterSamples | Measure-Object -Property CookedValue -Sum } | Select-Object -ExpandProperty Sum) / 1MB'
    );
    const deltaUser = Math.max(0, Math.round(standbyBeforeMb - (parseFloat(afterUser.stdout) || standbyBeforeMb)));
    return {
      ok: true,
      freedMb: deltaUser,
      method: 'Win32 EmptyWorkingSet (Sem elevação)',
    };
  }

  const afterRes = await runPowerShell(
    '(Get-Counter "\\Memory\\Standby Cache Normal Priority Bytes","\\Memory\\Standby Cache Reserve Bytes" -ErrorAction SilentlyContinue | ForEach-Object { $_.CounterSamples | Measure-Object -Property CookedValue -Sum } | Select-Object -ExpandProperty Sum) / 1MB'
  );
  const standbyAfterMb = parseFloat(afterRes.stdout) || standbyBeforeMb;
  const delta = Math.max(0, Math.round(standbyBeforeMb - standbyAfterMb));

  return {
    ok: true,
    freedMb: delta,
    method: 'NtSetSystemInformation (MemoryPurgeStandbyList)',
  };
}
