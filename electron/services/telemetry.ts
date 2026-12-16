import si from 'systeminformation';
import os from 'node:os';
import { checkIsAdmin, runPowerShell } from './exec';
import { queryTimerResolution } from './nativeBridge';
import type { TelemetrySnapshot } from '../../src/types/vortex';

let cachedStaticInfo: {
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
} | null = null;

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}min`;
  return `${mins}min`;
}

async function ensureStaticInfo(): Promise<NonNullable<typeof cachedStaticInfo>> {
  if (cachedStaticInfo) return cachedStaticInfo;

  const [cpu, graphics, osInfo, memLayout, diskLayout] = await Promise.all([
    si.cpu(),
    si.graphics(),
    si.osInfo(),
    si.memLayout().catch(() => []),
    si.diskLayout().catch(() => []),
  ]);

  const primaryGpu =
    graphics.controllers.find((g) => (g.vram ?? 0) >= 1024) ??
    graphics.controllers[0];

  const primaryDisplay = graphics.displays.find((d) => d.main) ?? graphics.displays[0];
  const cpuFallbackModel = os.cpus()[0]?.model?.trim() || 'x64 Processor';
  const cpuBrandRaw = `${cpu.manufacturer || ''} ${cpu.brand || ''}`.trim();
  let cpuBrand = cpuBrandRaw || cpuFallbackModel;
  let gpuName = primaryGpu?.model || '';
  let gpuDriver = primaryGpu?.driverVersion || '';
  let ramType = memLayout[0]?.type || 'DDR';
  let ramSpeedMhz: number | null = memLayout[0]?.clockSpeed || null;
  let diskModel = diskLayout[0]?.name || '';
  let interfaceType = diskLayout[0]?.interfaceType || '';
  let monitorHz: number | null = primaryDisplay?.currentRefreshRate || null;
  let monitorRes =
    primaryDisplay?.currentResX && primaryDisplay?.currentResY
      ? `${primaryDisplay.currentResX}x${primaryDisplay.currentResY}`
      : '';

  const extraHwRes = await runPowerShell(`
$c = (Get-ItemProperty "HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0" -ErrorAction SilentlyContinue).ProcessorNameString
$g = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Sort-Object AdapterRAM -Descending | Select-Object -First 1
$m = Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue | Select-Object -First 1
$d = Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue | Select-Object -First 1
$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue | Select-Object -First 1
$dispVer = (Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" -ErrorAction SilentlyContinue).DisplayVersion
$hz = $g.CurrentRefreshRate
$res = if ($g.CurrentHorizontalResolution -and $g.CurrentVerticalResolution) { "$($g.CurrentHorizontalResolution)x$($g.CurrentVerticalResolution)" } else { "" }
$ddr = switch ([int]$m.SMBIOSMemoryType) { 24 { "DDR3" } 26 { "DDR4" } 34 { "DDR5" } default { "DDR" } }
Write-Output ("$c|$($g.Name)|$($g.DriverVersion)|$($m.ConfiguredClockSpeed)|$ddr|$($d.Model)|$($d.InterfaceType)|$($os.Caption)|$dispVer|$hz|$res")
`, 5500);

  let osName = osInfo.distro || 'Windows';
  let osRelease = osInfo.release || '';

  if (extraHwRes.ok && extraHwRes.stdout.includes('|')) {
    const [
      cName,
      gName,
      gDrv,
      mClk,
      ddr,
      dModel,
      dIface,
      osCap,
      dispVer,
      hzStr,
      resStr,
    ] = extraHwRes.stdout.split('|');

    if (!cpuBrandRaw && cName?.trim()) cpuBrand = cName.trim();
    if (!gpuName && gName?.trim()) gpuName = gName.trim();
    if (!gpuDriver && gDrv?.trim()) gpuDriver = gDrv.trim();
    if (!ramSpeedMhz && Number(mClk) > 0) ramSpeedMhz = Number(mClk);
    if (ddr && ddr !== 'DDR') ramType = ddr;
    if (!diskModel && dModel?.trim()) diskModel = dModel.trim();
    if (!interfaceType && dIface?.trim()) interfaceType = dIface.trim();
    if (osCap?.trim()) osName = osCap.replace(/^Microsoft\s+/i, '').trim();
    if (dispVer?.trim()) osRelease = dispVer.trim();
    if (!monitorHz && Number(hzStr) > 0) monitorHz = Number(hzStr);
    if (!monitorRes && resStr?.trim()) monitorRes = resStr.trim();
  }

  const normalizedIface =
    /nvme/i.test(diskModel) || /nvme/i.test(interfaceType)
      ? 'NVME'
      : /ssd/i.test(diskModel)
        ? 'SSD'
        : interfaceType.toUpperCase() || 'DISK';

  cachedStaticInfo = {
    cpuBrand,
    cores: cpu.cores || os.cpus().length,
    physicalCores: cpu.physicalCores || Math.max(1, Math.floor(os.cpus().length / 2)),
    baseClockGhz: cpu.speed || Number(((os.cpus()[0]?.speed || 3600) / 1000).toFixed(2)) || 3.6,
    gpuName: gpuName || 'Adaptador de Vídeo Padrão',
    gpuVendor: primaryGpu?.vendor || 'GPU',
    vramTotalGb: Number((((primaryGpu?.vram ?? 4096) / 1024)).toFixed(1)),
    driverVersion: gpuDriver || 'WDDM',
    osBuild: `${osName} (${osRelease || osInfo.build || os.release()})`,
    osName,
    osRelease: osRelease || osInfo.build || os.release(),
    ramType,
    ramSpeedMhz,
    diskModel: diskModel || 'Armazenamento Principal',
    interfaceType: normalizedIface,
    monitorHz,
    monitorRes: monitorRes || 'Padrão',
  };
  return cachedStaticInfo;
}

async function queryGpuMetricsWin32(): Promise<{
  loadPercent: number | null;
  vramUsedGb: number | null;
  tempC: number | null;
}> {
  // Attempt NVIDIA nvidia-smi first (fast, accurate on GeForce/RTX), then Windows GPU Engine counters
  const script = `
$nv = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
if ($nv) {
  $out = & nvidia-smi.exe --query-gpu=utilization.gpu,memory.used,temperature.gpu --format=csv,noheader,nounits 2>$null | Select-Object -First 1
  if ($out) { Write-Output "NV|$out"; exit 0 }
}
try {
  $eng = (Get-Counter "\\GPU Engine(*engtype_3D)\\Utilization Percentage" -ErrorAction Stop).CounterSamples | Measure-Object -Property CookedValue -Sum
  $mem = (Get-Counter "\\GPU Adapter Memory(*)\\Dedicated Usage" -ErrorAction SilentlyContinue).CounterSamples | Measure-Object -Property CookedValue -Sum
  $u = [math]::Min(100, [math]::Round($eng.Sum, 1))
  $v = [math]::Round(($mem.Sum / 1GB), 2)
  Write-Output "WIN|$u|$v"
} catch {
  Write-Output "NONE"
}
`;
  const res = await runPowerShell(script, 4500);
  if (!res.ok) return { loadPercent: null, vramUsedGb: null, tempC: null };

  const line = res.stdout.trim();
  if (line.startsWith('NV|')) {
    const [loadStr, memMbStr, tempStr] = line.slice(3).split(',').map((s) => s.trim());
    const load = Number(loadStr);
    const memMb = Number(memMbStr);
    const temp = Number(tempStr);
    return {
      loadPercent: Number.isFinite(load) ? load : null,
      vramUsedGb: Number.isFinite(memMb) ? Number((memMb / 1024).toFixed(2)) : null,
      tempC: Number.isFinite(temp) ? temp : null,
    };
  }
  if (line.startsWith('WIN|')) {
    const [, loadStr, vramStr] = line.split('|');
    const load = Number(loadStr);
    const vram = Number(vramStr);
    return {
      loadPercent: Number.isFinite(load) ? load : null,
      vramUsedGb: Number.isFinite(vram) ? vram : null,
      tempC: null,
    };
  }
  return { loadPercent: null, vramUsedGb: null, tempC: null };
}

async function queryStandbyAndPowerPlan(): Promise<{
  standbyGb: number;
  activePowerPlan: string;
  cpuTempFallbackC: number | null;
}> {
  const script = `
$sb = 0
try {
  $c = Get-Counter "\\Memory\\Standby Cache Normal Priority Bytes","\\Memory\\Standby Cache Reserve Bytes" -ErrorAction Stop
  $sb = ($c.CounterSamples | Measure-Object -Property CookedValue -Sum).Sum / 1GB
} catch {}
$plan = (powercfg.exe /getactivescheme) 2>$null
$planName = "Balanced"
if ($plan -match '\\((.+?)\\)') { $planName = $Matches[1] }
$temp = ""
try {
  $t = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1
  if ($t.CurrentTemperature) { $temp = [math]::Round(($t.CurrentTemperature / 10.0) - 273.15, 1) }
} catch {}
Write-Output ("$([math]::Round($sb, 2))|$planName|$temp")
`;
  const res = await runPowerShell(script, 4500);
  if (!res.ok || !res.stdout.includes('|')) {
    return { standbyGb: 0, activePowerPlan: 'Balanced', cpuTempFallbackC: null };
  }
  const [sbStr, planName, tempStr] = res.stdout.split('|');
  const tempNum = Number(tempStr);
  return {
    standbyGb: Number(sbStr) || 0,
    activePowerPlan: planName || 'Balanced',
    cpuTempFallbackC: tempStr && Number.isFinite(tempNum) && tempNum > 5 && tempNum < 120 ? tempNum : null,
  };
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
  const staticInfo = await ensureStaticInfo();

  const [load, speed, temp, mem, fsSizes, diskIo, procs, timerInfo, gpuMetrics, winExtra, isAdmin] =
    await Promise.all([
      si.currentLoad(),
      si.cpuCurrentSpeed(),
      si.cpuTemperature(),
      si.mem(),
      si.fsSize(),
      si.disksIO().catch(() => null),
      si.processes(),
      queryTimerResolution(),
      queryGpuMetricsWin32(),
      queryStandbyAndPowerPlan(),
      checkIsAdmin(),
    ]);

  const sysDrive = fsSizes.find((d) => d.mount.toUpperCase().startsWith('C')) ?? fsSizes[0];
  let diskTotalGb = sysDrive ? Number((sysDrive.size / 1024 ** 3).toFixed(0)) : 0;
  let diskUsedGb = sysDrive ? Number((sysDrive.used / 1024 ** 3).toFixed(0)) : 0;
  let diskUsagePercent = sysDrive ? Math.round(sysDrive.use) : 0;

  if (diskTotalGb === 0) {
    const drvRes = await runPowerShell(`
$d = [System.IO.DriveInfo]::GetDrives() | Where-Object { $_.Name -eq 'C:\\' -and $_.IsReady } | Select-Object -First 1
if ($d) {
  $tot = [math]::Round($d.TotalSize / 1GB, 0)
  $used = [math]::Round(($d.TotalSize - $d.AvailableFreeSpace) / 1GB, 0)
  $pct = [math]::Round((($d.TotalSize - $d.AvailableFreeSpace) / $d.TotalSize) * 100, 0)
  Write-Output "$tot|$used|$pct"
}
`, 3000);
    if (drvRes.ok && drvRes.stdout.includes('|')) {
      const [tot, used, pct] = drvRes.stdout.split('|');
      diskTotalGb = Number(tot) || 0;
      diskUsedGb = Number(used) || 0;
      diskUsagePercent = Number(pct) || 0;
    }
  }
  const diskIoMbps = diskIo && typeof diskIo.tIO_sec === 'number'
    ? Number(((diskIo.rIO_sec ?? 0) + (diskIo.wIO_sec ?? 0)).toFixed(1))
    : 0;

  const totalGb = Number((mem.total / 1024 ** 3).toFixed(1));
  const usedGb = Number(((mem.active || mem.used) / 1024 ** 3).toFixed(1));
  const freeGb = Number((mem.available / 1024 ** 3).toFixed(1));
  const usagePercent = Math.round(((mem.active || mem.used) / mem.total) * 100);

  const cpuTemp =
    typeof temp.main === 'number' && temp.main > 0
      ? Number(temp.main.toFixed(1))
      : winExtra.cpuTempFallbackC;

  const dpcHealth: TelemetrySnapshot['system']['dpcHealth'] =
    timerInfo.currentMs <= 0.6 && load.currentLoad < 85
      ? 'OPTIMAL'
      : load.currentLoad >= 90 || (cpuTemp !== null && cpuTemp >= 88)
        ? 'CRITICAL'
        : 'ELEVATED';

  return {
    timestamp: Date.now(),
    cpu: {
      brand: staticInfo.cpuBrand,
      cores: staticInfo.cores,
      physicalCores: staticInfo.physicalCores,
      loadPercent: Math.round(load.currentLoad),
      clockGhz: Number((speed.avg || staticInfo.baseClockGhz).toFixed(2)),
      baseClockGhz: staticInfo.baseClockGhz,
      tempC: cpuTemp,
    },
    gpu: {
      name: staticInfo.gpuName,
      vendor: staticInfo.gpuVendor,
      loadPercent: gpuMetrics.loadPercent,
      vramUsedGb: gpuMetrics.vramUsedGb ?? 0,
      vramTotalGb: staticInfo.vramTotalGb,
      tempC: gpuMetrics.tempC,
      driverVersion: staticInfo.driverVersion,
    },
    memory: {
      usedGb,
      totalGb,
      freeGb,
      standbyGb: winExtra.standbyGb,
      usagePercent,
      ramType: staticInfo.ramType,
      ramSpeedMhz: staticInfo.ramSpeedMhz,
    },
    disk: {
      driveLetter: sysDrive?.mount || 'C:',
      usedGb: diskUsedGb,
      totalGb: diskTotalGb,
      usagePercent: diskUsagePercent,
      ioMbps: diskIoMbps,
      diskModel: staticInfo.diskModel,
      interfaceType: staticInfo.interfaceType,
    },
    system: {
      timerResolutionMs: timerInfo.currentMs,
      minTimerMs: timerInfo.minMs,
      maxTimerMs: timerInfo.maxMs,
      dpcHealth,
      activePowerPlan: winExtra.activePowerPlan,
      activeProcessCount: procs.all || 0,
      isAdmin,
      osBuild: staticInfo.osBuild,
      osName: staticInfo.osName,
      osRelease: staticInfo.osRelease,
      uptimeFormatted: formatUptime(os.uptime()),
      monitorHz: staticInfo.monitorHz,
      monitorRes: staticInfo.monitorRes,
    },
  };
}
