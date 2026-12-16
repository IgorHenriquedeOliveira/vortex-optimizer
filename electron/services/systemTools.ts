import { shell } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  CommandResult,
  Cs2AutoexecOptions,
  DiscoveredGameEntry,
  DriverInventory,
  EssentialRuntimeEntry,
  StartupAppEntry,
  UwpAppEntry,
} from '../../src/types/vortex';
import { runBinary, runElevatedPowerShell, runPowerShell } from './exec';

export async function getStartupApps(): Promise<StartupAppEntry[]> {
  const script = `
$items = @()
$paths = @(
  @{ Hive = 'HKCU'; Path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; Approved = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' },
  @{ Hive = 'HKLM'; Path = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; Approved = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' }
)
foreach ($cfg in $paths) {
  if (Test-Path $cfg.Path) {
    $props = Get-ItemProperty -Path $cfg.Path -ErrorAction SilentlyContinue
    $appProps = if (Test-Path $cfg.Approved) { Get-ItemProperty -Path $cfg.Approved -ErrorAction SilentlyContinue } else { $null }
    foreach ($p in $props.PSObject.Properties) {
      if ($p.Name -in @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')) { continue }
      $isEnabled = $true
      if ($appProps -and ($appProps.PSObject.Properties.Name -contains $p.Name)) {
        $bytes = $appProps.($p.Name)
        if ($bytes -is [byte[]] -and $bytes.Length -ge 1 -and $bytes[0] -eq 3) {
          $isEnabled = $false
        }
      }
      $items += [PSCustomObject]@{
        id = "$($cfg.Hive):$($p.Name)"
        name = $p.Name
        command = [string]$p.Value
        hive = $cfg.Hive
        enabled = $isEnabled
      }
    }
  }
}
$items | ConvertTo-Json -Compress
`;
  const res = await runPowerShell(script, 6000);
  if (!res.ok || !res.stdout) return [];
  try {
    const parsed = JSON.parse(res.stdout);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function toggleStartupApp(
  entry: StartupAppEntry,
  enable: boolean
): Promise<CommandResult<StartupAppEntry[]>> {
  const safeName = entry.name.replace(/[^a-zA-Z0-9 ._-]/g, '');
  if (!safeName) {
    return { ok: false, error: 'Nome de aplicativo de inicialização inválido.' };
  }
  const root = entry.hive === 'HKLM' ? 'HKLM:' : 'HKCU:';
  const approvedPath = `${root}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run`;
  const valBytes = enable
    ? '@(2,0,0,0,0,0,0,0,0,0,0,0)'
    : '@(3,0,0,0,0,0,0,0,0,0,0,0)';

  const script = `
if (-not (Test-Path '${approvedPath}')) {
  New-Item -Path '${approvedPath}' -Force | Out-Null
}
New-ItemProperty -Path '${approvedPath}' -Name '${safeName}' -PropertyType Binary -Value ([byte[]]${valBytes}) -Force | Out-Null
`;

  const res =
    entry.hive === 'HKLM'
      ? await runElevatedPowerShell(script)
      : await runPowerShell(script);

  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: entry.hive === 'HKLM',
      error: res.stderr || 'Não foi possível alterar o status de inicialização deste programa.',
    };
  }
  return { ok: true, data: await getStartupApps() };
}

export async function getDriverInventory(): Promise<DriverInventory> {
  const script = `
$g = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Sort-Object AdapterRAM -Descending | Select-Object -First 1
$c = (Get-ItemProperty "HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0" -ErrorAction SilentlyContinue).ProcessorNameString
$b = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue | Select-Object -First 1
$gDate = if ($g.DriverDate) { $g.DriverDate.ToString('dd/MM/yyyy') } else { 'N/D' }
Write-Output ("$($g.Name)|$($g.DriverVersion)|$gDate|$c|$($b.Manufacturer) $($b.Product)|$($bios.SMBIOSBIOSVersion)")
`;
  const res = await runPowerShell(script, 6000);
  const cpuFallback = os.cpus()[0]?.model?.trim() || 'Processador x64';

  if (!res.ok || !res.stdout.includes('|')) {
    return {
      gpuName: 'Adaptador de Vídeo Padrão',
      gpuVendor: 'OUTRO',
      gpuDriverVersion: 'WDDM',
      gpuDriverDate: 'N/D',
      cpuName: cpuFallback,
      cpuVendor: /amd|ryzen/i.test(cpuFallback) ? 'AMD' : /intel/i.test(cpuFallback) ? 'INTEL' : 'OUTRO',
      motherboard: 'Placa-mãe Padrão',
      biosVersion: 'N/D',
    };
  }

  const [gpuName, gpuDriverVersion, gpuDriverDate, cpuNameRaw, motherboard, biosVersion] =
    res.stdout.split('|').map((s) => s.trim());

  const gName = gpuName || 'Adaptador de Vídeo Padrão';
  const cName = cpuNameRaw || cpuFallback;

  const gpuVendor: DriverInventory['gpuVendor'] = /nvidia|geforce|rtx|gtx/i.test(gName)
    ? 'NVIDIA'
    : /amd|radeon/i.test(gName)
      ? 'AMD'
      : /intel|arc|uhd|iris/i.test(gName)
        ? 'INTEL'
        : 'OUTRO';

  const cpuVendor: DriverInventory['cpuVendor'] = /amd|ryzen|epyc/i.test(cName)
    ? 'AMD'
    : /intel|core/i.test(cName)
      ? 'INTEL'
      : 'OUTRO';

  return {
    gpuName: gName,
    gpuVendor,
    gpuDriverVersion: gpuDriverVersion || 'WDDM',
    gpuDriverDate: gpuDriverDate || 'N/D',
    cpuName: cName,
    cpuVendor,
    motherboard: motherboard || 'Placa-mãe Padrão',
    biosVersion: biosVersion || 'N/D',
  };
}

export async function openOfficialDriverPage(vendor: 'NVIDIA' | 'AMD' | 'INTEL'): Promise<void> {
  const urls: Record<'NVIDIA' | 'AMD' | 'INTEL', string> = {
    NVIDIA: 'https://www.nvidia.com/pt-br/geforce/drivers/',
    AMD: 'https://www.amd.com/pt/support/download/drivers.html',
    INTEL: 'https://www.intel.com.br/content/www/br/pt/support/detect.html',
  };
  await shell.openExternal(urls[vendor]);
}

export function generateCs2AutoexecContent(opts: Cs2AutoexecOptions): {
  cfgContent: string;
  launchOptions: string;
} {
  const maxFps = Math.max(0, Math.min(999, Math.round(opts.maxFps)));
  const lines = [
    '// VORTEX — Configuração Segura de Autoexec (100% compatível com VAC)',
    '// Salve em: ...\\Counter-Strike Global Offensive\\game\\csgo\\cfg\\autoexec.cfg',
    '',
    `fps_max ${maxFps}`,
    `fps_max_ui ${opts.preset === 'competitive' ? 120 : 144}`,
    'r_fullscreen_gamma 2.2',
    'engine_low_latency_sleep_after_client_tick true',
    `cl_hud_telemetry_frametime_show ${opts.disableTelemetryHud ? 0 : 2}`,
    `cl_hud_telemetry_ping_show ${opts.disableTelemetryHud ? 0 : 2}`,
    `cl_crosshair_recoil ${opts.followRecoil ? 'true' : 'false'}`,
    `cl_silencer_mode ${opts.silencerDetachOff ? 0 : 1}`,
    'mm_dedicated_search_maxping 50',
    'rate 786432',
    'host_writeconfig',
  ];

  // Opções limpas validadas para Source 2 (evitando flags obsoletas como -threads/-high)
  const launchOptions = '-novid -nojoy +exec autoexec.cfg';

  return {
    cfgContent: lines.join('\n'),
    launchOptions,
  };
}

const UWP_CATALOG: Omit<UwpAppEntry, 'installed'>[] = [
  {
    id: 'copilot',
    packageName: 'Microsoft.Copilot',
    displayName: 'Microsoft Copilot',
    description: 'Assistente residente integrado ao Windows e Edge.',
    recommendedRemove: true,
  },
  {
    id: 'clipchamp',
    packageName: 'Clipchamp.Clipchamp',
    displayName: 'Clipchamp Video Editor',
    description: 'Editor de vídeo pré-instalado em segundo plano.',
    recommendedRemove: true,
  },
  {
    id: 'bingnews',
    packageName: 'Microsoft.BingNews',
    displayName: 'Microsoft Notícias',
    description: 'Feed de notícias e widgets em segundo plano.',
    recommendedRemove: true,
  },
  {
    id: 'bingweather',
    packageName: 'Microsoft.BingWeather',
    displayName: 'Clima (Bing Weather)',
    description: 'Aplicativo nativo de previsão do tempo.',
    recommendedRemove: true,
  },
  {
    id: 'cortana',
    packageName: 'Microsoft.549981C3F5F10',
    displayName: 'Cortana',
    description: 'Assistente legado descontinuado no Windows 11.',
    recommendedRemove: true,
  },
  {
    id: 'solitaire',
    packageName: 'Microsoft.MicrosoftSolitaireCollection',
    displayName: 'Solitaire Collection',
    description: 'Coleção de jogos pré-instalada com anúncios.',
    recommendedRemove: true,
  },
  {
    id: 'devhome',
    packageName: 'Microsoft.Windows.DevHome',
    displayName: 'Dev Home',
    description: 'Painel de monitoramento para desenvolvedores.',
    recommendedRemove: true,
  },
  {
    id: 'feedback',
    packageName: 'Microsoft.WindowsFeedbackHub',
    displayName: 'Hub de Comentários',
    description: 'Envio de diagnósticos e sugestões para a Microsoft.',
    recommendedRemove: false,
  },
  {
    id: 'yourphone',
    packageName: 'Microsoft.YourPhone',
    displayName: 'Vincular ao Celular (Phone Link)',
    description: 'Sincronização contínua com smartphone em segundo plano.',
    recommendedRemove: false,
  },
  {
    id: 'zunevideo',
    packageName: 'Microsoft.ZuneVideo',
    displayName: 'Filmes e TV',
    description: 'Player de vídeo e loja legada da Microsoft.',
    recommendedRemove: false,
  },
];

export async function getUwpApps(): Promise<UwpAppEntry[]> {
  const namesCsv = UWP_CATALOG.map((u) => `'${u.packageName}'`).join(',');
  const res = await runPowerShell(`
$installed = (Get-AppxPackage -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
$targets = @(${namesCsv})
$out = @()
foreach ($t in $targets) { if ($installed -contains $t) { $out += $t } }
$out -join '|'
`, 6000);

  const installedSet = new Set(res.ok && res.stdout ? res.stdout.split('|').map((s) => s.trim()) : []);
  return UWP_CATALOG.map((item) => ({
    ...item,
    installed: installedSet.has(item.packageName),
  }));
}

export async function removeUwpApp(packageName: string): Promise<CommandResult<UwpAppEntry[]>> {
  const allowed = UWP_CATALOG.find((u) => u.packageName === packageName);
  if (!allowed) {
    return { ok: false, error: 'Pacote UWP fora do catálogo seguro permitido.' };
  }
  const res = await runPowerShell(
    `Get-AppxPackage -Name '${allowed.packageName}' -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction Stop`,
    15000
  );
  if (!res.ok) {
    return { ok: false, error: res.stderr || `Não foi possível remover ${allowed.packageName}.` };
  }
  return { ok: true, data: await getUwpApps() };
}

export async function removeRecommendedUwpApps(): Promise<CommandResult<UwpAppEntry[]>> {
  const cmds = UWP_CATALOG.filter((u) => u.recommendedRemove)
    .map((u) => `Get-AppxPackage -Name '${u.packageName}' -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction SilentlyContinue`)
    .join('\n');
  await runPowerShell(cmds, 25000);
  return { ok: true, data: await getUwpApps() };
}

export async function restoreUwpApp(packageName: string): Promise<CommandResult<UwpAppEntry[]>> {
  const allowed = UWP_CATALOG.find((u) => u.packageName === packageName);
  if (!allowed) {
    return { ok: false, error: 'Pacote UWP fora do catálogo seguro permitido.' };
  }
  const res = await runPowerShell(`
$pkg = Get-AppxPackage -AllUsers -Name '${allowed.packageName}' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($pkg -and $pkg.InstallLocation) {
  Add-AppxPackage -DisableDevelopmentMode -Register "$($pkg.InstallLocation)\\AppXManifest.xml" -ErrorAction Stop
} else {
  throw "Pacote provisionado não encontrado localmente para reinstalação."
}
`, 15000);
  if (!res.ok) {
    return {
      ok: false,
      error: res.stderr || 'Pacote não encontrado no cache local; reinstale pela Microsoft Store.',
    };
  }
  return { ok: true, data: await getUwpApps() };
}

const RUNTIME_CATALOG: Omit<EssentialRuntimeEntry, 'installed'>[] = [
  {
    id: 'vc14-x64',
    wingetId: 'Microsoft.VCRedist.2015+.x64',
    name: 'Visual C++ 2015–2022 (x64)',
    category: 'Runtime',
    description: 'Biblioteca essencial para 95% dos jogos modernos em 64-bit.',
  },
  {
    id: 'vc14-x86',
    wingetId: 'Microsoft.VCRedist.2015+.x86',
    name: 'Visual C++ 2015–2022 (x86)',
    category: 'Runtime',
    description: 'Compatibilidade com launchers e jogos DirectX 32-bit.',
  },
  {
    id: 'dotnet8',
    wingetId: 'Microsoft.DotNet.DesktopRuntime.8',
    name: '.NET Desktop Runtime 8',
    category: 'Runtime',
    description: 'Necessário para utilitários modernos de hardware e telemetria.',
  },
  {
    id: '7zip',
    wingetId: '7zip.7zip',
    name: '7-Zip',
    category: 'Utilitário',
    description: 'Compactador leve sem processos ocultos em segundo plano.',
  },
  {
    id: 'obs',
    wingetId: 'OBSProject.OBSStudio',
    name: 'OBS Studio',
    category: 'Utilitário',
    description: 'Gravação NVENC/AMF e transmissão sem perda de FPS.',
  },
  {
    id: 'discord',
    wingetId: 'Discord.Discord',
    name: 'Discord',
    category: 'Utilitário',
    description: 'Comunicação de voz para equipes.',
  },
];

export async function getEssentialRuntimes(): Promise<EssentialRuntimeEntry[]> {
  const res = await runBinary('winget.exe', ['list', '--accept-source-agreements'], 10000);
  const outputLower = res.ok ? res.stdout.toLowerCase() : '';
  return RUNTIME_CATALOG.map((item) => ({
    ...item,
    installed: outputLower.includes(item.wingetId.toLowerCase()),
  }));
}

export async function installEssentialRuntime(
  wingetId: string
): Promise<CommandResult<EssentialRuntimeEntry[]>> {
  const allowed = RUNTIME_CATALOG.find((r) => r.wingetId === wingetId);
  if (!allowed) {
    return { ok: false, error: 'Pacote fora do catálogo verificado de runtimes.' };
  }
  const res = await runBinary(
    'winget.exe',
    ['install', '--id', allowed.wingetId, '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements'],
    120000
  );
  if (!res.ok) {
    return {
      ok: false,
      error: res.stderr || `Falha ao instalar ${allowed.wingetId} via winget.`,
    };
  }
  return { ok: true, data: await getEssentialRuntimes() };
}

export async function discoverInstalledGames(): Promise<DiscoveredGameEntry[]> {
  const discovered: DiscoveredGameEntry[] = [];
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const programData = process.env.ProgramData || 'C:\\ProgramData';

  // 1. Steam libraryfolders.vdf + appmanifest_*.acf
  const steamVdf = path.join(programFilesX86, 'Steam', 'steamapps', 'libraryfolders.vdf');
  try {
    const rawVdf = await fs.readFile(steamVdf, 'utf8');
    const libPaths = new Set<string>([path.join(programFilesX86, 'Steam')]);
    const matches = rawVdf.matchAll(/"path"\s+"([^"]+)"/g);
    for (const m of matches) {
      libPaths.add(m[1].replace(/\\\\/g, '\\'));
    }

    for (const lib of libPaths) {
      const steamApps = path.join(lib, 'steamapps');
      try {
        const files = await fs.readdir(steamApps);
        for (const f of files) {
          if (!f.startsWith('appmanifest_') || !f.endsWith('.acf')) continue;
          try {
            const acf = await fs.readFile(path.join(steamApps, f), 'utf8');
            const nameMatch = acf.match(/"name"\s+"([^"]+)"/);
            const dirMatch = acf.match(/"installdir"\s+"([^"]+)"/);
            if (!nameMatch || !dirMatch) continue;
            const gameName = nameMatch[1];
            if (/Steamworks Common Redistributables|Proton/i.test(gameName)) continue;

            const gameDir = path.join(steamApps, 'common', dirMatch[1]);
            // Procura .exe principal dentro do diretório ou bin/win64
            let foundExe = '';
            const checkDirs = [gameDir, path.join(gameDir, 'game', 'bin', 'win64'), path.join(gameDir, 'Binaries', 'Win64')];
            for (const cd of checkDirs) {
              try {
                const subFiles = await fs.readdir(cd);
                const exe = subFiles.find(
                  (sf) => sf.toLowerCase().endsWith('.exe') && !/unins|crash|redist|setup|launcher/i.test(sf)
                );
                if (exe) {
                  foundExe = path.join(cd, exe);
                  break;
                }
              } catch {
                // ignore missing subdir
              }
            }
            if (foundExe) {
              discovered.push({
                name: gameName,
                exeName: path.basename(foundExe),
                exePath: foundExe,
                launcher: 'Steam',
              });
            }
          } catch {
            // skip invalid acf
          }
        }
      } catch {
        // skip unreadable library
      }
    }
  } catch {
    // Steam não instalada no caminho padrão
  }

  // 2. Epic Games Manifests
  const epicDir = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  try {
    const epicFiles = await fs.readdir(epicDir);
    for (const ef of epicFiles) {
      if (!ef.endsWith('.item')) continue;
      try {
        const raw = await fs.readFile(path.join(epicDir, ef), 'utf8');
        const parsed = JSON.parse(raw) as {
          DisplayName?: string;
          InstallLocation?: string;
          LaunchExecutable?: string;
        };
        if (parsed.DisplayName && parsed.InstallLocation && parsed.LaunchExecutable) {
          const fullExe = path.join(parsed.InstallLocation, parsed.LaunchExecutable);
          discovered.push({
            name: parsed.DisplayName,
            exeName: path.basename(fullExe),
            exePath: fullExe,
            launcher: 'Epic Games',
          });
        }
      } catch {
        // skip malformed item
      }
    }
  } catch {
    // Epic não encontrada
  }

  // 3. Riot Games RiotClientInstalls.json
  const riotJson = path.join(programData, 'Riot Games', 'RiotClientInstalls.json');
  try {
    const raw = await fs.readFile(riotJson, 'utf8');
    const parsed = JSON.parse(raw) as { associated_client?: Record<string, string> };
    if (parsed.associated_client) {
      for (const installDir of Object.keys(parsed.associated_client)) {
        if (/valorant/i.test(installDir)) {
          discovered.push({
            name: 'VALORANT',
            exeName: 'VALORANT-Win64-Shipping.exe',
            exePath: path.join(installDir, 'ShooterGame', 'Binaries', 'Win64', 'VALORANT-Win64-Shipping.exe'),
            launcher: 'Riot Games',
          });
        } else if (/league of legends/i.test(installDir)) {
          discovered.push({
            name: 'League of Legends',
            exeName: 'League of Legends.exe',
            exePath: path.join(installDir, 'Game', 'League of Legends.exe'),
            launcher: 'Riot Games',
          });
        }
      }
    }
  } catch {
    // Riot Client não encontrado
  }

  const seen = new Set<string>();
  return discovered.filter((g) => {
    const key = g.exeName.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function restartComputerNow(): Promise<CommandResult> {
  const res = await runElevatedPowerShell('Restart-Computer -Force');
  return res.ok
    ? { ok: true }
    : { ok: false, error: res.stderr || 'Não foi possível reiniciar automaticamente.' };
}
