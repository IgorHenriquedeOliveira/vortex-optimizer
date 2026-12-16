import { ChildProcess, spawn } from 'node:child_process';
import os from 'node:os';
import { checkIsAdmin, encodePowerShellCommand, runPowerShell } from './exec';
import { getTimerHolderState } from './nativeBridge';
import type { TelemetrySnapshot } from '../../src/types/vortex';

interface StaticHwInfo {
  cpuBrand: string;
  cores: number;
  physicalCores: number;
  baseClockGhz: number;
  gpuName: string;
  gpuVendor: string;
  vramTotalGb: number;
  driverVersion: string;
  osBuild: string;
  osName: string;
  osRelease: string;
  ramType: string;
  ramSpeedMhz: number | null;
  diskModel: string;
  interfaceType: string;
  monitorHz: number | null;
  monitorRes: string;
}

interface DynamicWorkerMetrics {
  timerCurrentMs: number;
  timerMinMs: number;
  timerMaxMs: number;
  standbyGb: number;
  activePowerPlan: string;
  activeProcessCount: number;
  gpuLoadPercent: number | null;
  gpuVramUsedGb: number | null;
  gpuTempC: number | null;
  cpuClockGhz: number | null;
  cpuTempC: number | null;
  diskTotalGb: number;
  diskUsedGb: number;
  diskUsagePercent: number;
  diskIoMbps: number;
}

let cachedStaticInfo: StaticHwInfo | null = null;
let staticInfoPromise: Promise<StaticHwInfo> | null = null;

let lastSnapshot: TelemetrySnapshot | null = null;
let lastSnapshotAt = 0;
let inFlightSnapshot: Promise<TelemetrySnapshot> | null = null;

// Amostra anterior de CPU via Node `os.cpus()` (custo ~0.05ms, zero spawns)
let prevCpuTotals: { idle: number; total: number } | null = null;

// Worker persistente único em segundo plano (compila P/Invoke e PerformanceCounters UMA única vez)
let workerProc: ChildProcess | null = null;
let workerReady = false;
let workerBuffer = '';
let workerPendingQueue: Array<{
  resolve: (data: DynamicWorkerMetrics | null) => void;
  timer: NodeJS.Timeout;
}> = [];

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}min`;
  return `${mins}min`;
}

function readCpuLoadInstant(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }

  if (!prevCpuTotals) {
    prevCpuTotals = { idle, total };
    return 0;
  }

  const idleDiff = idle - prevCpuTotals.idle;
  const totalDiff = total - prevCpuTotals.total;
  prevCpuTotals = { idle, total };

  if (totalDiff <= 0) return 0;
  const pct = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
  return Math.max(0, Math.min(100, pct));
}

async function ensureStaticInfo(): Promise<NonNullable<StaticHwInfo>> {
  if (cachedStaticInfo) return cachedStaticInfo;
  if (staticInfoPromise) return staticInfoPromise;

  // Pré-aquece o worker persistente em paralelo enquanto lê os dados estáticos
  ensureTelemetryWorker();

  staticInfoPromise = (async () => {
    const cpus = os.cpus();
    const cpuFallback = cpus[0]?.model?.trim() || 'Processador x64';
    const baseGhzFallback = Number((((cpus[0]?.speed || 3600) / 1000)).toFixed(2)) || 3.6;

    // Uma única chamada leve ao Windows no arranque (em vez de 5 chamadas WMI paralelas)
    const script = `
$c = (Get-ItemProperty "HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0" -ErrorAction SilentlyContinue).ProcessorNameString
$cpuObj = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
$g = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Sort-Object AdapterRAM -Descending | Select-Object -First 1
$m = Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue | Select-Object -First 1
$d = Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue | Select-Object -First 1
$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue | Select-Object -First 1
$dispVer = (Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" -ErrorAction SilentlyContinue).DisplayVersion
$vramGb = if ($g.AdapterRAM -and $g.AdapterRAM -gt 0) { [math]::Round($g.AdapterRAM / 1GB, 1) } else { 0 }
if ($vramGb -le 0) {
  try {
    $qw = (Get-ItemProperty "HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -ErrorAction SilentlyContinue | Measure-Object -Property HardwareInformation.qwMemorySize -Maximum).Maximum
    if ($qw -gt 0) { $vramGb = [math]::Round($qw / 1GB, 1) }
  } catch {}
}
$hz = $g.CurrentRefreshRate
$res = if ($g.CurrentHorizontalResolution -and $g.CurrentVerticalResolution) { "$($g.CurrentHorizontalResolution)x$($g.CurrentVerticalResolution)" } else { "" }
$ddr = switch ([int]$m.SMBIOSMemoryType) { 24 { "DDR3" } 26 { "DDR4" } 34 { "DDR5" } default { "DDR" } }
$physCores = if ($cpuObj.NumberOfCores) { [int]$cpuObj.NumberOfCores } else { 0 }
$maxClk = if ($cpuObj.MaxClockSpeed) { [math]::Round($cpuObj.MaxClockSpeed / 1000.0, 2) } else { 0 }
Write-Output ("$c|$physCores|$maxClk|$($g.Name)|$($g.DriverVersion)|$vramGb|$($m.ConfiguredClockSpeed)|$ddr|$($d.Model)|$($d.InterfaceType)|$($os.Caption)|$dispVer|$hz|$res")
`;
    const res = await runPowerShell(script, 6500);

    let cpuBrand = cpuFallback;
    let physicalCores = Math.max(1, Math.floor(cpus.length / 2));
    let baseClockGhz = baseGhzFallback;
    let gpuName = 'Adaptador de Vídeo Padrão';
    let driverVersion = 'WDDM';
    let vramTotalGb = 4.0;
    let ramSpeedMhz: number | null = null;
    let ramType = 'DDR';
    let diskModel = 'Armazenamento Principal';
    let interfaceType = 'NVME';
    let osName = 'Windows';
    let osRelease = os.release();
    let monitorHz: number | null = null;
    let monitorRes = 'Padrão';

    if (res.ok && res.stdout.includes('|')) {
      const [
        cName,
        pCoresStr,
        maxClkStr,
        gName,
        gDrv,
        vramStr,
        mClkStr,
        ddrStr,
        dModel,
        dIface,
        osCap,
        dispVer,
        hzStr,
        resStr,
      ] = res.stdout.split('|');

      if (cName?.trim()) cpuBrand = cName.trim();
      if (Number(pCoresStr) > 0) physicalCores = Number(pCoresStr);
      if (Number(maxClkStr) > 0) baseClockGhz = Number(maxClkStr);
      if (gName?.trim()) gpuName = gName.trim();
      if (gDrv?.trim()) driverVersion = gDrv.trim();
      if (Number(vramStr) > 0) vramTotalGb = Number(vramStr);
      if (Number(mClkStr) > 0) ramSpeedMhz = Number(mClkStr);
      if (ddrStr && ddrStr !== 'DDR') ramType = ddrStr.trim();
      if (dModel?.trim()) diskModel = dModel.trim();
      if (dIface?.trim()) interfaceType = dIface.trim();
      if (osCap?.trim()) osName = osCap.replace(/^Microsoft\s+/i, '').trim();
      if (dispVer?.trim()) osRelease = dispVer.trim();
      if (Number(hzStr) > 0) monitorHz = Number(hzStr);
      if (resStr?.trim()) monitorRes = resStr.trim();
    }

    const normalizedIface =
      /nvme/i.test(diskModel) || /nvme/i.test(interfaceType)
        ? 'NVME'
        : /ssd/i.test(diskModel)
          ? 'SSD'
          : interfaceType.toUpperCase() || 'DISK';

    const gpuVendor = /nvidia|geforce|rtx|gtx/i.test(gpuName)
      ? 'NVIDIA'
      : /amd|radeon/i.test(gpuName)
        ? 'AMD'
        : /intel|arc|uhd|iris/i.test(gpuName)
          ? 'INTEL'
          : 'GPU';

    cachedStaticInfo = {
      cpuBrand,
      cores: cpus.length,
      physicalCores,
      baseClockGhz,
      gpuName,
      gpuVendor,
      vramTotalGb,
      driverVersion,
      osBuild: `${osName} (${osRelease})`,
      osName,
      osRelease,
      ramType,
      ramSpeedMhz,
      diskModel,
      interfaceType: normalizedIface,
      monitorHz,
      monitorRes,
    };
    return cachedStaticInfo;
  })();

  try {
    return await staticInfoPromise;
  } finally {
    staticInfoPromise = null;
  }
}

function buildPersistentWorkerScript(): string {
  return `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class VortexFastWin32 {
  [DllImport("ntdll.dll")]
  public static extern int NtQueryTimerResolution(out uint minRes, out uint maxRes, out uint curRes);
}
"@

$hasNv = $null -ne (Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue)
$sbNormal = $null; $sbReserve = $null; $cpuPerf = $null; $diskCounter = $null
try { $sbNormal = New-Object System.Diagnostics.PerformanceCounter("Memory", "Standby Cache Normal Priority Bytes") } catch {}
try { $sbReserve = New-Object System.Diagnostics.PerformanceCounter("Memory", "Standby Cache Reserve Bytes") } catch {}
try {
  $cpuPerf = New-Object System.Diagnostics.PerformanceCounter("Processor Information", "% Processor Performance", "_Total")
  $null = $cpuPerf.NextValue()
} catch {}
try {
  $diskCounter = New-Object System.Diagnostics.PerformanceCounter("PhysicalDisk", "Disk Bytes/sec", "_Total")
  $null = $diskCounter.NextValue()
} catch {}

$tick = 0
$cachedPlan = "Equilibrado"
$cachedDiskTot = 0; $cachedDiskUsed = 0; $cachedDiskPct = 0
$cachedGpuLoad = $null; $cachedGpuVram = $null; $cachedGpuTemp = $null
$cachedCpuTemp = $null

Write-Output "__READY__"

while ($true) {
  $cmd = [Console]::In.ReadLine()
  if ($null -eq $cmd) { break }
  if ($cmd -eq "QUIT") { break }

  [uint32]$minR = 0; [uint32]$maxR = 0; [uint32]$curR = 0
  $null = [VortexFastWin32]::NtQueryTimerResolution([ref]$minR, [ref]$maxR, [ref]$curR)

  $sbBytes = 0.0
  if ($sbNormal) { try { $sbBytes += $sbNormal.NextValue() } catch {} }
  if ($sbReserve) { try { $sbBytes += $sbReserve.NextValue() } catch {} }
  $sbGb = [math]::Round($sbBytes / 1GB, 2)

  $procs = [System.Diagnostics.Process]::GetProcesses().Length

  $clkGhz = $null
  if ($cpuPerf) {
    try {
      $perfPct = $cpuPerf.NextValue()
      if ($perfPct -gt 10) {
        $baseMhz = (Get-ItemProperty "HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0" -ErrorAction SilentlyContinue).'~MHz'
        if ($baseMhz -gt 0) { $clkGhz = [math]::Round(($baseMhz * ($perfPct / 100.0)) / 1000.0, 2) }
      }
    } catch {}
  }

  $diskMbps = 0.0
  if ($diskCounter) {
    try { $diskMbps = [math]::Round($diskCounter.NextValue() / 1MB, 1) } catch {}
  }

  # Consultas mais lentas rodam de forma escalonada sem onerar o primeiro tick
  if (($tick % 4) -eq 0) {
    $plan = (powercfg.exe /getactivescheme) 2>$null
    if ($plan -match '\\((.+?)\\)') { $cachedPlan = $Matches[1] }

    $d = [System.IO.DriveInfo]::GetDrives() | Where-Object { $_.Name -eq 'C:\\' -and $_.IsReady } | Select-Object -First 1
    if ($d) {
      $cachedDiskTot = [math]::Round($d.TotalSize / 1GB, 0)
      $cachedDiskUsed = [math]::Round(($d.TotalSize - $d.AvailableFreeSpace) / 1GB, 0)
      $cachedDiskPct = [math]::Round((($d.TotalSize - $d.AvailableFreeSpace) / $d.TotalSize) * 100, 0)
    }
  }

  if ($hasNv -and (($tick % 2) -eq 1)) {
    $nvOut = & nvidia-smi.exe --query-gpu=utilization.gpu,memory.used,temperature.gpu --format=csv,noheader,nounits 2>$null | Select-Object -First 1
    if ($nvOut -and $nvOut.Contains(',')) {
      $p = $nvOut.Split(',')
      $cachedGpuLoad = [double]($p[0].Trim())
      $cachedGpuVram = [math]::Round(([double]($p[1].Trim())) / 1024.0, 2)
      $cachedGpuTemp = [double]($p[2].Trim())
    }
  } elseif (-not $hasNv -and (($tick % 3) -eq 1)) {
    try {
      $eng = (Get-Counter "\\GPU Engine(*engtype_3D)\\Utilization Percentage" -ErrorAction Stop).CounterSamples | Measure-Object -Property CookedValue -Sum
      $mem = (Get-Counter "\\GPU Adapter Memory(*)\\Dedicated Usage" -ErrorAction SilentlyContinue).CounterSamples | Measure-Object -Property CookedValue -Sum
      $cachedGpuLoad = [math]::Min(100, [math]::Round($eng.Sum, 1))
      $cachedGpuVram = [math]::Round(($mem.Sum / 1GB), 2)
    } catch {}
  }

  $tick++

  $obj = [PSCustomObject]@{
    timerCurrentMs = [math]::Round($curR / 10000.0, 2)
    timerMinMs = [math]::Round($minR / 10000.0, 2)
    timerMaxMs = [math]::Round($maxR / 10000.0, 2)
    standbyGb = $sbGb
    activePowerPlan = $cachedPlan
    activeProcessCount = $procs
    gpuLoadPercent = $cachedGpuLoad
    gpuVramUsedGb = $cachedGpuVram
    gpuTempC = $cachedGpuTemp
    cpuClockGhz = $clkGhz
    cpuTempC = $cachedCpuTemp
    diskTotalGb = $cachedDiskTot
    diskUsedGb = $cachedDiskUsed
    diskUsagePercent = $cachedDiskPct
    diskIoMbps = $diskMbps
  }

  Write-Output ("__TEL__" + ($obj | ConvertTo-Json -Compress))
}
`;
}

function flushWorkerQueue(val: DynamicWorkerMetrics | null): void {
  const pending = workerPendingQueue.splice(0, workerPendingQueue.length);
  for (const item of pending) {
    clearTimeout(item.timer);
    item.resolve(val);
  }
}

function ensureTelemetryWorker(): void {
  if (workerProc && workerProc.exitCode === null) return;

  workerReady = false;
  workerBuffer = '';
  const encodedWorker = encodePowerShellCommand(buildPersistentWorkerScript());
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedWorker],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
  );

  workerProc = child;

  child.stdout?.on('data', (chunk: Buffer) => {
    workerBuffer += chunk.toString('utf8');
    let nl = workerBuffer.indexOf('\n');
    while (nl !== -1) {
      const line = workerBuffer.slice(0, nl).trim();
      workerBuffer = workerBuffer.slice(nl + 1);
      nl = workerBuffer.indexOf('\n');

      if (line === '__READY__') {
        workerReady = true;
        continue;
      }
      if (line.startsWith('__TEL__')) {
        let parsed: DynamicWorkerMetrics | null = null;
        try {
          parsed = JSON.parse(line.slice(7)) as DynamicWorkerMetrics;
        } catch {
          parsed = null;
        }
        const next = workerPendingQueue.shift();
        if (next) {
          clearTimeout(next.timer);
          next.resolve(parsed);
        }
      }
    }
  });

  child.on('exit', () => {
    if (workerProc === child) {
      workerProc = null;
      workerReady = false;
    }
    flushWorkerQueue(null);
  });
}

async function pollTelemetryWorker(): Promise<DynamicWorkerMetrics | null> {
  ensureTelemetryWorker();
  if (!workerProc || workerProc.exitCode !== null || !workerReady) {
    return null;
  }

  // Nunca acumula fila se um tick anterior ainda estiver respondendo
  if (workerPendingQueue.length >= 1) {
    return null;
  }

  return new Promise<DynamicWorkerMetrics | null>((resolve) => {
    const timer = setTimeout(() => {
      const idx = workerPendingQueue.findIndex((p) => p.timer === timer);
      if (idx !== -1) workerPendingQueue.splice(idx, 1);
      resolve(null);
    }, 2200);

    workerPendingQueue.push({ resolve, timer });
    try {
      workerProc?.stdin?.write('TICK\n');
    } catch {
      clearTimeout(timer);
      workerPendingQueue.pop();
      resolve(null);
    }
  });
}

export function stopTelemetryWorker(): void {
  flushWorkerQueue(null);
  if (workerProc) {
    try {
      workerProc.stdin?.write('QUIT\n');
    } catch {
      // ignora
    }
    try {
      workerProc.kill();
    } catch {
      // ignora
    }
    workerProc = null;
    workerReady = false;
  }
}

export async function getSystemStatusSummary(): Promise<{
  isAdmin: boolean;
  osBuild: string;
  hardwareBadge: string;
}> {
  const [isAdmin, info] = await Promise.all([checkIsAdmin(), ensureStaticInfo()]);
  const shortCpu = info.cpuBrand
    .replace(/Intel\(R\)\s+Core\(TM\)\s+/i, '')
    .replace(/AMD\s+/i, '')
    .replace(/\s+CPU.*$/i, '')
    .trim();
  const shortGpu = info.gpuName
    .replace(/NVIDIA\s+GeForce\s+/i, '')
    .replace(/AMD\s+Radeon\s+/i, '')
    .trim();
  return {
    isAdmin,
    osBuild: info.osBuild,
    hardwareBadge: `${shortCpu} • ${shortGpu}`,
  };
}

export async function collectTelemetrySnapshot(): Promise<TelemetrySnapshot> {
  const now = Date.now();
  if (lastSnapshot && now - lastSnapshotAt < 1100) {
    return lastSnapshot;
  }
  if (inFlightSnapshot) {
    return inFlightSnapshot;
  }

  inFlightSnapshot = (async () => {
    const [staticInfo, workerMetrics, isAdmin] = await Promise.all([
      ensureStaticInfo(),
      pollTelemetryWorker(),
      checkIsAdmin(),
    ]);

    const cpuLoad = readCpuLoadInstant();
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = Math.max(0, totalBytes - freeBytes);

    const totalGb = Number((totalBytes / 1024 ** 3).toFixed(1));
    const freeGb = Number((freeBytes / 1024 ** 3).toFixed(1));
    const usedGb = Number((usedBytes / 1024 ** 3).toFixed(1));
    const usagePercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;

    const holder = getTimerHolderState();
    const timerCurrentMs = holder.vortexLockActive
      ? holder.desiredTimerMs ?? 0.5
      : workerMetrics?.timerCurrentMs || lastSnapshot?.system.timerResolutionMs || 1.0;
    const timerMinMs = workerMetrics?.timerMinMs || lastSnapshot?.system.minTimerMs || 15.63;
    const timerMaxMs = workerMetrics?.timerMaxMs || lastSnapshot?.system.maxTimerMs || 0.5;

    const cpuTemp = workerMetrics?.cpuTempC ?? lastSnapshot?.cpu.tempC ?? null;
    const dpcHealth: TelemetrySnapshot['system']['dpcHealth'] =
      timerCurrentMs <= 0.6 && cpuLoad < 85
        ? 'OPTIMAL'
        : cpuLoad >= 90 || (cpuTemp !== null && cpuTemp >= 88)
          ? 'CRITICAL'
          : 'ELEVATED';

    const snap: TelemetrySnapshot = {
      timestamp: Date.now(),
      cpu: {
        brand: staticInfo.cpuBrand,
        cores: staticInfo.cores,
        physicalCores: staticInfo.physicalCores,
        loadPercent: cpuLoad,
        clockGhz: workerMetrics?.cpuClockGhz ?? staticInfo.baseClockGhz,
        baseClockGhz: staticInfo.baseClockGhz,
        tempC: cpuTemp,
      },
      gpu: {
        name: staticInfo.gpuName,
        vendor: staticInfo.gpuVendor,
        loadPercent: workerMetrics?.gpuLoadPercent ?? lastSnapshot?.gpu.loadPercent ?? null,
        vramUsedGb: workerMetrics?.gpuVramUsedGb ?? lastSnapshot?.gpu.vramUsedGb ?? 0,
        vramTotalGb: staticInfo.vramTotalGb,
        tempC: workerMetrics?.gpuTempC ?? lastSnapshot?.gpu.tempC ?? null,
        driverVersion: staticInfo.driverVersion,
      },
      memory: {
        usedGb,
        totalGb,
        freeGb,
        standbyGb: workerMetrics?.standbyGb ?? lastSnapshot?.memory.standbyGb ?? 0,
        usagePercent,
        ramType: staticInfo.ramType,
        ramSpeedMhz: staticInfo.ramSpeedMhz,
      },
      disk: {
        driveLetter: 'C:',
        usedGb: workerMetrics?.diskUsedGb || lastSnapshot?.disk.usedGb || 0,
        totalGb: workerMetrics?.diskTotalGb || lastSnapshot?.disk.totalGb || 0,
        usagePercent: workerMetrics?.diskUsagePercent || lastSnapshot?.disk.usagePercent || 0,
        ioMbps: workerMetrics?.diskIoMbps ?? lastSnapshot?.disk.ioMbps ?? 0,
        diskModel: staticInfo.diskModel,
        interfaceType: staticInfo.interfaceType,
      },
      system: {
        timerResolutionMs: timerCurrentMs,
        minTimerMs: timerMinMs,
        maxTimerMs: timerMaxMs,
        dpcHealth,
        activePowerPlan: workerMetrics?.activePowerPlan || lastSnapshot?.system.activePowerPlan || 'Equilibrado',
        activeProcessCount: workerMetrics?.activeProcessCount || lastSnapshot?.system.activeProcessCount || 0,
        isAdmin,
        osBuild: staticInfo.osBuild,
        osName: staticInfo.osName,
        osRelease: staticInfo.osRelease,
        uptimeFormatted: formatUptime(os.uptime()),
        monitorHz: staticInfo.monitorHz,
        monitorRes: staticInfo.monitorRes,
      },
    };

    lastSnapshot = snap;
    lastSnapshotAt = Date.now();
    return snap;
  })();

  try {
    return await inFlightSnapshot;
  } finally {
    inFlightSnapshot = null;
  }
}
