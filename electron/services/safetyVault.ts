import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { BackupSnapshot, CommandResult } from '../../src/types/vortex';
import { runElevatedPowerShell, runPowerShell } from './exec';

const REGISTRY_BACKUP_KEYS: { alias: string; key: string }[] = [
  { alias: 'win32_priority_control', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl' },
  { alias: 'multimedia_system_profile', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' },
  { alias: 'graphics_drivers', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers' },
  { alias: 'session_manager_power', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' },
  { alias: 'session_manager_kernel', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel' },
  { alias: 'dwm_settings', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm' },
  { alias: 'device_guard', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard' },
  { alias: 'ifeo_csrss', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe' },
  { alias: 'policies_datacollection', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection' },
  { alias: 'policies_chrome', key: 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome' },
  { alias: 'policies_edge', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge' },
  { alias: 'windows_update_ux', key: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings' },
  { alias: 'game_bar_user', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR' },
  { alias: 'game_config_store', key: 'HKCU\\System\\GameConfigStore' },
  { alias: 'game_bar_auto', key: 'HKCU\\Software\\Microsoft\\GameBar' },
  { alias: 'directx_user_prefs', key: 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences' },
  { alias: 'mouse_control', key: 'HKCU\\Control Panel\\Mouse' },
  { alias: 'desktop_metrics', key: 'HKCU\\Control Panel\\Desktop' },
  { alias: 'themes_personalize', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' },
  { alias: 'tcpip_interfaces', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces' },
  { alias: 'filesystem_ntfs', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem' },
];

const TRACKED_SERVICES = ['SysMain', 'DiagTrack', 'WSearch', 'MapsBroker'] as const;

function sanitizeLabelForPowerShell(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9À-ÿ _().-]/g, '').slice(0, 64).trim() || 'Snapshot Manual';
}

/** Diretório de snapshots .reg em %APPDATA%/vortex-optimizer/backups/. */
export function getBackupsDir(): string {
  return path.join(app.getPath('userData'), 'backups');
}

function getMetadataPath(): string {
  return path.join(getBackupsDir(), 'snapshots.json');
}

async function ensureBackupsDir(): Promise<void> {
  await fs.mkdir(getBackupsDir(), { recursive: true });
}

export async function listBackups(): Promise<BackupSnapshot[]> {
  await ensureBackupsDir();
  try {
    const raw = await fs.readFile(getMetadataPath(), 'utf8');
    const parsed = JSON.parse(raw) as BackupSnapshot[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.createdAt - a.createdAt) : [];
  } catch {
    return [];
  }
}

async function saveBackupIndex(list: BackupSnapshot[]): Promise<void> {
  await ensureBackupsDir();
  await fs.writeFile(getMetadataPath(), JSON.stringify(list, null, 2), 'utf8');
}

let baselineSnapshotPromise: Promise<BackupSnapshot | null> | null = null;

export async function ensureBaselineSnapshot(): Promise<BackupSnapshot | null> {
  const existing = await listBackups();
  if (existing.length > 0) {
    return existing[0];
  }
  if (baselineSnapshotPromise) return baselineSnapshotPromise;
  baselineSnapshotPromise = (async () => {
    try {
      const created = await createSafetySnapshot('Snapshot Inicial do Sistema', false);
      return created.ok && created.data ? created.data : null;
    } finally {
      baselineSnapshotPromise = null;
    }
  })();
  return baselineSnapshotPromise;
}

export async function createSafetySnapshot(
  label: string,
  triggerRestorePoint = true
): Promise<CommandResult<BackupSnapshot>> {
  await ensureBackupsDir();
  const safeLabel = sanitizeLabelForPowerShell(label);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `snap-${stamp}-${Date.now()}`;
  const snapFolder = path.join(getBackupsDir(), id);
  await fs.mkdir(snapFolder, { recursive: true });

  const regFiles: string[] = [];
  let totalSizeBytes = 0;

  // Exporta todas as 21 hives em uma única chamada em lote ao invés de 21 processos separados
  const exportLines = REGISTRY_BACKUP_KEYS.map((item) => {
    const outFile = path.join(snapFolder, `${item.alias}.reg`).replace(/'/g, "''");
    return `reg.exe export '${item.key}' '${outFile}' /y 2>$null | Out-Null`;
  }).join('\n');

  const batchScript = `
$ErrorActionPreference = 'Continue'
$map = @{}
foreach ($name in @('SysMain','DiagTrack','WSearch','MapsBroker')) {
  $svc = Get-Service -Name $name -ErrorAction SilentlyContinue
  if ($svc) { $map[$name] = [string]$svc.StartType }
}
${exportLines}
$map | ConvertTo-Json -Compress
`;
  const batchRes = await runPowerShell(batchScript, 15000);
  let serviceStates: Record<string, string> = {};
  if (batchRes.ok && batchRes.stdout) {
    try {
      serviceStates = JSON.parse(batchRes.stdout) as Record<string, string>;
    } catch {
      serviceStates = {};
    }
  }

  for (const item of REGISTRY_BACKUP_KEYS) {
    const outFile = path.join(snapFolder, `${item.alias}.reg`);
    try {
      const stat = await fs.stat(outFile);
      if (stat.size > 0) {
        regFiles.push(outFile);
        totalSizeBytes += stat.size;
      }
    } catch {
      // chave opcional inexistente nesta máquina
    }
  }

  let restorePointTriggered = false;
  let restorePointMessage = 'Snapshot .reg e serviços salvos localmente.';

  if (triggerRestorePoint) {
    const rpRes = await runElevatedPowerShell(
      `Checkpoint-Computer -Description 'VORTEX Ponto de Seguranca (${safeLabel})' -RestorePointType 'MODIFY_SETTINGS' -ErrorAction Stop`
    );
    if (rpRes.ok) {
      restorePointTriggered = true;
      restorePointMessage = 'Ponto de Restauração do Windows criado com sucesso.';
    } else {
      restorePointMessage =
        rpRes.stderr.includes('1058') || rpRes.stderr.includes('disabled')
          ? 'Proteção do Sistema desativada em C: — snapshot .reg salvo localmente.'
          : 'Ponto de restauração ignorado pelo Windows (limite 24h); snapshot .reg salvo localmente.';
    }
  }

  const snapshot: BackupSnapshot = {
    id,
    createdAt: Date.now(),
    label: safeLabel,
    regFiles,
    serviceStates,
    restorePointTriggered,
    restorePointMessage,
    totalSizeBytes,
  };

  const current = await listBackups();
  current.unshift(snapshot);
  await saveBackupIndex(current.slice(0, 25));

  return { ok: true, data: snapshot };
}

export async function restoreWindowsDefaults(
  snapshotId?: string
): Promise<CommandResult<{ restoredFiles: number; message: string }>> {
  const backups = await listBackups();
  if (backups.length === 0) {
    return {
      ok: false,
      error: 'Nenhum snapshot de registro encontrado. Crie um snapshot primeiro.',
    };
  }

  const target = snapshotId
    ? backups.find((b) => b.id === snapshotId)
    : backups[backups.length - 1];

  if (!target) {
    return { ok: false, error: 'Snapshot de restauração não encontrado.' };
  }

  const backupsRoot = path.resolve(getBackupsDir());
  const verifiedFiles = target.regFiles.filter((file) => {
    const resolved = path.resolve(file);
    return resolved.startsWith(backupsRoot) && resolved.endsWith('.reg');
  });

  const importCmds = verifiedFiles
    .map((file) => `reg.exe import '${file.replace(/'/g, "''")}'`)
    .join('\n');

  const svcRestores = TRACKED_SERVICES.map((svc) => {
    const orig = target.serviceStates?.[svc]?.toLowerCase();
    const scMode = orig === 'disabled' ? 'disabled' : orig === 'manual' ? 'demand' : 'auto';
    return `sc.exe config ${svc} start= ${scMode} | Out-Null`;
  }).join('\n');

  const script = `
$ErrorActionPreference = 'Continue'
${importCmds}
${svcRestores}
reg.exe delete "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe" /f 2>$null
reg.exe delete "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v OverlayTestMode /f 2>$null
powercfg.exe /setactive 381b4222-f694-41f0-9685-ff5bb260df2e
fsutil behavior set disablelastaccess 0 | Out-Null
Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and -not $_.Virtual -and $_.InterfaceDescription -notmatch 'VPN|TAP|TUN|WSL|Hyper-V|VMware|VirtualBox' } | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue
}
`;

  const res = await runElevatedPowerShell(script);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Elevação de administrador necessária para importar os registros HKLM.',
    };
  }

  return {
    ok: true,
    data: {
      restoredFiles: verifiedFiles.length,
      message: `${verifiedFiles.length} arquivos .reg e serviços restaurados de "${target.label}".`,
    },
  };
}
