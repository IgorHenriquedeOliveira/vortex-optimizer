import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { CleanerCategory, CleanResult } from '../../src/types/vortex';
import { runPowerShell } from './exec';
import { getSaasState } from './saas';

interface TargetDef {
  label: string;
  path: string;
}

function getCleanerTargets(): Record<CleanerCategory['id'], TargetDef[]> {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const localLow = path.join(os.homedir(), 'AppData', 'LocalLow');
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const tempDir = process.env.TEMP || os.tmpdir();
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  return {
    gpu_shaders: [
      { label: 'NVIDIA DXCache', path: path.join(localAppData, 'NVIDIA', 'DXCache') },
      { label: 'NVIDIA GLCache', path: path.join(localAppData, 'NVIDIA', 'GLCache') },
      { label: 'NVIDIA PerDriverVersion DXCache', path: path.join(localLow, 'NVIDIA', 'PerDriverVersion', 'DXCache') },
      { label: 'NVIDIA ComputeCache', path: path.join(appData, 'NVIDIA', 'ComputeCache') },
      { label: 'AMD DxCache', path: path.join(localAppData, 'AMD', 'DxCache') },
      { label: 'AMD DxcCache (Vulkan/DX12)', path: path.join(localAppData, 'AMD', 'DxcCache') },
      { label: 'AMD OglCache', path: path.join(localAppData, 'AMD', 'OglCache') },
      { label: 'DirectX Shader Cache (Windows)', path: path.join(localAppData, 'D3DSCache') },
    ],
    os_temp: [
      { label: 'Temporários do Usuário (%TEMP%)', path: tempDir },
      { label: 'Temporários do Windows', path: path.join(winDir, 'Temp') },
      { label: 'Windows Prefetch', path: path.join(winDir, 'Prefetch') },
      {
        label: 'Cache de Otimização de Entrega',
        path: path.join(winDir, 'ServiceProfiles', 'NetworkService', 'AppData', 'Local', 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache'),
      },
      { label: 'Minidumps de Erro do Sistema', path: path.join(winDir, 'Minidump') },
    ],
    launcher_caches: [
      { label: 'Cache WebHelper (Steam)', path: path.join(localAppData, 'Steam', 'htmlcache') },
      { label: 'AppCache HTTP (Steam)', path: path.join(programFilesX86, 'Steam', 'appcache', 'httpcache') },
      { label: 'WebCache (Epic Games)', path: path.join(localAppData, 'EpicGamesLauncher', 'Saved', 'webcache_4430') },
      { label: 'Logs (Epic Games)', path: path.join(localAppData, 'EpicGamesLauncher', 'Saved', 'Logs') },
      { label: 'Logs e Cache (Riot Client)', path: path.join(localAppData, 'Riot Games', 'Riot Client', 'Logs') },
      { label: 'Cache de Navegação (Battle.net)', path: path.join(localAppData, 'Battle.net', 'BrowserCache') },
    ],
  };
}

async function measureDirectory(dirPath: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;

  async function walk(current: string, depth: number): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      try {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
        } else if (entry.isFile()) {
          const stat = await fs.stat(full);
          bytes += stat.size;
          files += 1;
        }
      } catch {
        // skip unreadable / locked entries
      }
    }
  }

  try {
    const stat = await fs.stat(dirPath);
    if (stat.isDirectory()) {
      await walk(dirPath, 0);
    }
  } catch {
    // directory doesn't exist on this machine
  }

  return { bytes, files };
}

async function cleanDirectoryContents(
  dirPath: string
): Promise<{ freedBytes: number; deletedFiles: number; skippedLockedFiles: number }> {
  let freedBytes = 0;
  let deletedFiles = 0;
  let skippedLockedFiles = 0;

  async function sweep(current: string, depth: number): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const full = path.join(current, entry.name);
      try {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          await sweep(full, depth + 1);
          try {
            await fs.rmdir(full);
          } catch {
            // directory still contains locked files
          }
        } else if (entry.isFile()) {
          const stat = await fs.stat(full);
          try {
            await fs.unlink(full);
            freedBytes += stat.size;
            deletedFiles += 1;
          } catch {
            skippedLockedFiles += 1;
          }
        }
      } catch {
        skippedLockedFiles += 1;
      }
    }
  }

  try {
    const stat = await fs.stat(dirPath);
    if (stat.isDirectory()) {
      await sweep(dirPath, 0);
    }
  } catch {
    // not present
  }

  return { freedBytes, deletedFiles, skippedLockedFiles };
}

export async function scanCleanerCategories(): Promise<CleanerCategory[]> {
  const targets = getCleanerTargets();

  const meta: {
    id: CleanerCategory['id'];
    title: string;
    subtitle: string;
    proOnly?: boolean;
    notice?: string;
  }[] = [
    {
      id: 'gpu_shaders',
      title: 'Shader Cache da GPU',
      subtitle: 'NVIDIA DXCache/GLCache, AMD DxCache e DirectX D3DSCache',
      proOnly: true,
      notice: 'Na primeira execução após a limpeza, os jogos recompilarão os shaders por alguns instantes.',
    },
    {
      id: 'os_temp',
      title: 'Temporários do Windows & Lixeira',
      subtitle: '%TEMP%, Windows Temp, Prefetch, Otimização de Entrega, Minidumps e Lixeira',
    },
    {
      id: 'launcher_caches',
      title: 'Cache de Launchers',
      subtitle: 'Cache web Steam, Epic Games, logs Riot Client e Battle.net',
    },
  ];

  let recycleStats = { bytes: 0, files: 0 };
  try {
    const rbRes = await runPowerShell(`
$shell = New-Object -ComObject Shell.Application
$rb = $shell.NameSpace(0x0a)
$items = $rb.Items()
$bytes = 0
foreach ($it in $items) { $bytes += [int64]$it.Size }
Write-Output ("$bytes|" + $items.Count)
`, 3500);
    if (rbRes.ok && rbRes.stdout.includes('|')) {
      const [b, c] = rbRes.stdout.split('|');
      recycleStats = { bytes: Number(b) || 0, files: Number(c) || 0 };
    }
  } catch {
    // ignore recycle bin query error
  }

  const categories: CleanerCategory[] = [];
  for (const item of meta) {
    const pathDefs = targets[item.id];
    const measured = await Promise.all(
      pathDefs.map(async (t) => {
        const res = await measureDirectory(t.path);
        return { label: t.label, path: t.path, bytes: res.bytes, files: res.files };
      })
    );
    if (item.id === 'os_temp') {
      measured.push({
        label: 'Lixeira do Windows',
        path: 'Shell:\\RecycleBin',
        bytes: recycleStats.bytes,
        files: recycleStats.files,
      });
    }
    const reclaimableBytes = measured.reduce((sum, p) => sum + p.bytes, 0);
    const fileCount = measured.reduce((sum, p) => sum + p.files, 0);
    categories.push({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      proOnly: item.proOnly,
      reclaimableBytes,
      fileCount,
      paths: measured,
      notice: item.notice,
    });
  }

  return categories;
}

export async function executeCleaner(
  categoryIds: CleanerCategory['id'][]
): Promise<CleanResult> {
  const saas = getSaasState();
  const allowedIds = categoryIds.filter((id) => id !== 'gpu_shaders' || saas.tier === 'PRO');
  const targets = getCleanerTargets();
  let freedBytes = 0;
  let deletedFiles = 0;
  let skippedLockedFiles = 0;

  for (const catId of allowedIds) {
    const pathDefs = targets[catId] ?? [];
    for (const target of pathDefs) {
      const res = await cleanDirectoryContents(target.path);
      freedBytes += res.freedBytes;
      deletedFiles += res.deletedFiles;
      skippedLockedFiles += res.skippedLockedFiles;
    }
    if (catId === 'os_temp') {
      const rbBefore = await runPowerShell(`
$shell = New-Object -ComObject Shell.Application
$rb = $shell.NameSpace(0x0a)
$items = $rb.Items()
$bytes = 0
foreach ($it in $items) { $bytes += [int64]$it.Size }
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
Write-Output ("$bytes|" + $items.Count)
`, 5000);
      if (rbBefore.ok && rbBefore.stdout.includes('|')) {
        const [b, c] = rbBefore.stdout.split('|');
        freedBytes += Number(b) || 0;
        deletedFiles += Number(c) || 0;
      }
    }
  }

  return {
    freedBytes,
    deletedFiles,
    skippedLockedFiles,
    categoriesCleaned: allowedIds,
    shaderNotice: allowedIds.includes('gpu_shaders'),
    timestamp: Date.now(),
  };
}
