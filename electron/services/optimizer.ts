import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  AutoDetectGameEntry,
  BottleneckFinding,
  CommandResult,
  GameBoostState,
  MsiDeviceInfo,
  PresetId,
  TweakDefinition,
  TweakHistoryEntry,
  TweakStatus,
} from '../../src/types/vortex';
import { scanCleanerCategories } from './cleaner';
import { runBinary, runElevatedPowerShell, runPowerShell } from './exec';
import { purgeStandbyMemory, queryTimerResolution, setHighPrecisionTimer } from './nativeBridge';
import { getNetworkAdapters } from './network';
import {
  getPersistedAutoGames,
  getPersistedTweakHistory,
  getSaasState,
  setPersistedAutoGames,
  setPersistedTweakHistory,
  updateSaasState,
} from './saas';
import { ensureBaselineSnapshot } from './safetyVault';
import { collectTelemetrySnapshot } from './telemetry';

const execFileAsync = promisify(execFile);

export const TWEAK_DEFINITIONS: TweakDefinition[] = [
  // Processador e Energia (CPU)
  {
    id: 'ultimate_power_plan',
    category: 'cpu',
    title: 'Plano Desempenho Máximo',
    description: 'Elimina micro-latências causadas por transições de economia de energia (C-States) da CPU.',
    technicalNote: 'Duplica e ativa o GUID e9a42b02-d5df-448d-aa00-03f14749eb61 via powercfg.',
    registryOrCommand: 'powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61',
    impacts: ['+FPS', '-Latência'],
    riskLevel: 'safe',
    proOnly: true,
  },
  {
    id: 'disable_core_parking',
    category: 'cpu',
    title: 'Desativar Core Parking da CPU',
    description: 'Mantém 100% dos núcleos lógicos ativos na tomada para escalonamento imediato.',
    technicalNote: 'Define SUB_PROCESSOR CPMINCORES = 100% no esquema de energia ativo.',
    registryOrCommand: 'powercfg -setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100',
    impacts: ['+Estabilidade', '-Latência'],
    riskLevel: 'safe',
    proOnly: true,
  },
  {
    id: 'win32_priority_separation',
    category: 'cpu',
    title: 'Win32PrioritySeparation (0x26 Hex)',
    description: 'Prioriza o quantum de CPU da janela do jogo em primeiro plano.',
    technicalNote: 'Define HKLM\\...\\PriorityControl\\Win32PrioritySeparation = 0x26 (38 decimal).',
    registryOrCommand: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl\\Win32PrioritySeparation = 0x26',
    impacts: ['-Latência', '+Estabilidade'],
    riskLevel: 'safe',
    proOnly: true,
  },
  {
    id: 'power_throttling_off',
    category: 'cpu',
    title: 'Desativar Power Throttling do Windows',
    description: 'Impede que o Windows reduza o clock de threads em segundo plano ligadas ao jogo.',
    technicalNote: 'Define PowerThrottlingOff = 1 em HKLM\\...\\Control\\Power\\PowerThrottling.',
    registryOrCommand: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling\\PowerThrottlingOff = 1',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
  },
  {
    id: 'mmcss_gaming_priority',
    category: 'cpu',
    title: 'Prioridade MMCSS Tasks\\Games (0% Reserva)',
    description: 'Remove reserva de 20% para tarefas ociosas e eleva prioridade de GPU e CPU para jogos.',
    technicalNote: 'Define SystemResponsiveness = 0, GPU Priority = 8 e Priority = 6 em Multimedia\\SystemProfile.',
    registryOrCommand: 'HKLM\\...\\Multimedia\\SystemProfile\\Tasks\\Games\\GPU Priority = 8',
    impacts: ['+FPS', '-Latência'],
    riskLevel: 'safe',
    proOnly: true,
  },

  // GPU & Renderização
  {
    id: 'game_mode_hags',
    category: 'gpu',
    title: 'Modo de Jogo & HAGS (Agendamento GPU)',
    description: 'Transfere o agendamento de VRAM diretamente para o processador dedicado da GPU.',
    technicalNote: 'Define AutoGameModeEnabled = 1 e GraphicsDrivers\\HwSchMode = 2.',
    registryOrCommand: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers\\HwSchMode = 2',
    impacts: ['+FPS', '-Latência', 'Reinício'],
    riskLevel: 'moderate',
    requiresRestart: true,
    proOnly: true,
  },
  {
    id: 'disable_mpo',
    category: 'gpu',
    title: 'Desativar MPO (Multi-Plane Overlay)',
    description: 'Corrige travamentos, tela preta e flickering comuns em placas RTX e Radeon no Win11.',
    technicalNote: 'Define OverlayTestMode = 5 em HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm.',
    registryOrCommand: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm\\OverlayTestMode = 5',
    impacts: ['+Estabilidade', 'Reinício'],
    riskLevel: 'moderate',
    requiresRestart: true,
    proOnly: true,
  },
  {
    id: 'windowed_games_flip',
    category: 'gpu',
    title: 'Otimização de Jogos em Janela (Flip Model)',
    description: 'Reduz input lag em Tela Cheia sem Bordas (DX10/DX11) usando o modelo Flip moderno.',
    technicalNote: 'Define DirectXUserGlobalSettings SwapEffectUpgradeEnable=1 em HKCU.',
    registryOrCommand: 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences\\DirectXUserGlobalSettings',
    impacts: ['-Latência', 'Reinício'],
    riskLevel: 'safe',
    requiresRestart: true,
  },
  {
    id: 'disable_gamebar_dvr',
    category: 'gpu',
    title: 'Desativar Xbox Game Bar & Gravação DVR',
    description: 'Desliga ganchos silenciosos de gravação que adicionam overhead de captura no DirectX.',
    technicalNote: 'Define AppCaptureEnabled = 0 e GameDVR_Enabled = 0 no HKCU.',
    registryOrCommand: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR\\AppCaptureEnabled = 0',
    impacts: ['+FPS', '+Estabilidade'],
    riskLevel: 'safe',
  },

  // Memória e Armazenamento
  {
    id: 'auto_standby_purge',
    category: 'memory',
    title: 'Limpeza Automática de Standby RAM (<15%)',
    description: 'Esvazia a Standby Memory List automaticamente quando a RAM livre cai abaixo de 15%.',
    technicalNote: 'Monitorado a cada 3.5s; invoca NtSetSystemInformation(MemoryPurgeStandbyList).',
    registryOrCommand: 'Win32 NtSetSystemInformation (SystemMemoryListInformation)',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
  },
  {
    id: 'ntfs_last_access',
    category: 'memory',
    title: 'Desativar Carimbo de Último Acesso NTFS',
    description: 'Impede gravações extras de metadados no SSD durante leitura de texturas e mapas.',
    technicalNote: 'Executa fsutil behavior set disablelastaccess 1.',
    registryOrCommand: 'fsutil behavior set disablelastaccess 1',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
  },
  {
    id: 'disable_sysmain',
    category: 'memory',
    title: 'Desativar SysMain (Superfetch) em SSD/NVMe',
    description: 'Evita pré-carregamento redundante em RAM que gera leitura extra em SSDs rápidos.',
    technicalNote: 'Interrompe o serviço SysMain e define startup Disabled (não recomendado para HD mecânico).',
    registryOrCommand: 'sc config SysMain start= disabled',
    impacts: ['+Estabilidade', '+FPS'],
    riskLevel: 'moderate',
  },
  {
    id: 'disable_hibernation',
    category: 'memory',
    title: 'Desativar Hibernação (Liberar hiberfil.sys)',
    description: 'Remove o arquivo oculto de hibernação liberando vários GBs no SSD e evitando desgaste.',
    technicalNote: 'Executa powercfg.exe -h off (desativa Inicialização Rápida e Hibernação).',
    registryOrCommand: 'powercfg.exe -h off',
    impacts: ['+Estabilidade'],
    riskLevel: 'moderate',
  },

  // Sistema e Interface (Performance Pura)
  {
    id: 'remove_menu_delay',
    category: 'system',
    title: 'Remover Atraso de Menus (MenuShowDelay=0)',
    description: 'Zera o atraso padrão de 400ms do Windows ao abrir menus e tooltips.',
    technicalNote: 'Define MenuShowDelay = 0 em HKCU\\Control Panel\\Desktop.',
    registryOrCommand: 'HKCU\\Control Panel\\Desktop\\MenuShowDelay = 0',
    impacts: ['-Latência'],
    riskLevel: 'safe',
  },
  {
    id: 'disable_dwm_transparency',
    category: 'system',
    title: 'Desativar Transparência Pesada do DWM',
    description: 'Desliga efeitos Acrylic/Mica reduzindo uso constante de compositor da GPU em 2º plano.',
    technicalNote: 'Define EnableTransparency = 0 em HKCU\\...\\Themes\\Personalize.',
    registryOrCommand: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\\EnableTransparency = 0',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
  },
  {
    id: 'disable_diagtrack',
    category: 'system',
    title: 'Desativar Serviços de Telemetria (DiagTrack)',
    description: 'Interrompe coleta e envio contínuo de telemetria em segundo plano do Windows.',
    technicalNote: 'Desativa o serviço DiagTrack e define AllowTelemetry = 0 em DataCollection.',
    registryOrCommand: 'sc config DiagTrack start= disabled & AllowTelemetry = 0',
    impacts: ['-Latência', '+FPS'],
    riskLevel: 'moderate',
    proOnly: true,
  },
  {
    id: 'disable_chromium_throttling',
    category: 'system',
    title: 'Bloquear Chrome/Edge Ociosos em 2º Plano',
    description: 'Impede que navegadores mantenham processos residentes consumindo CPU e GPU.',
    technicalNote: 'Define BackgroundModeEnabled = 0 nas políticas do Chrome e Edge.',
    registryOrCommand: 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome & Microsoft\\Edge\\BackgroundModeEnabled = 0',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
  },

  // Windows 11 & Latência Avançada
  {
    id: 'global_timer_win11',
    category: 'win11',
    title: 'Propagação Global de Timer no Win11',
    description: 'Permite que o timer 0.50ms afete jogos em janela/borderless no Windows 11 22H2+.',
    technicalNote: 'Define GlobalTimerResolutionRequests = 1 em Session Manager\\kernel.',
    registryOrCommand: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel\\GlobalTimerResolutionRequests = 1',
    impacts: ['-Latência', '+Estabilidade', 'Reinício'],
    riskLevel: 'moderate',
    requiresRestart: true,
    proOnly: true,
  },
  {
    id: 'disable_vbs_hvci',
    category: 'win11',
    title: 'Desativar VBS / Integridade de Memória (HVCI)',
    description: 'Remove overhead de virtualização do Windows 11 (+5% a +15% em 1% Low FPS).',
    technicalNote: 'Define EnableVirtualizationBasedSecurity = 0 e HVCI Enabled = 0 (reduz isolamento de kernel).',
    registryOrCommand: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\EnableVirtualizationBasedSecurity = 0',
    impacts: ['+FPS', '+Estabilidade', 'Reinício'],
    riskLevel: 'sensitive',
    requiresRestart: true,
  },
  {
    id: 'usb_selective_suspend',
    category: 'win11',
    title: 'Desativar Suspensão Seletiva USB',
    description: 'Evita micro-engasgos e desconexões de mouses 1000Hz–8000Hz mantendo portas USB ativas.',
    technicalNote: 'Define SUB_USB USBSELECTIVESUSPEND = 0 (AC) no plano de energia atual.',
    registryOrCommand: 'powercfg -setacvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0',
    impacts: ['-Latência', '+Estabilidade'],
    riskLevel: 'safe',
  },
  {
    id: 'bcdedit_clean_hpet',
    category: 'win11',
    title: 'Limpar Placebos Antigos de bcdedit / HPET',
    description: 'Remove overrides legados (useplatformclock / disabledynamictick) restaurando TSC nativo.',
    technicalNote: 'Executa bcdedit /deletevalue useplatformclock e disabledynamictick.',
    registryOrCommand: 'bcdedit /deletevalue useplatformclock & disabledynamictick',
    impacts: ['-Latência', 'Reinício'],
    riskLevel: 'safe',
    requiresRestart: true,
  },
  {
    id: 'win_update_active_hours',
    category: 'win11',
    title: 'Horário Ativo Anti-Update em Jogo (18h–02h)',
    description: 'Evita reinicializações e downloads pesados do Windows Update no horário noturno.',
    technicalNote: 'Define ActiveHoursStart=18 e ActiveHoursEnd=2 em WindowsUpdate\\UX\\Settings.',
    registryOrCommand: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings\\ActiveHoursStart = 18',
    impacts: ['+Estabilidade'],
    riskLevel: 'safe',
    proOnly: true,
  },

  // Precisão de Input
  {
    id: 'timer_resolution_05ms',
    category: 'input',
    title: 'Resolução do Timer do Kernel (0.50 ms)',
    description: 'Trava a resolução de interrupção do timer NT em 0.50 ms para menor variância de Frametime.',
    technicalNote: 'Chama ntdll!NtSetTimerResolution(5000, TRUE) via ponte Win32 do VORTEX.',
    registryOrCommand: 'ntdll.dll -> NtSetTimerResolution(5000)',
    impacts: ['-Latência', '+Estabilidade'],
    riskLevel: 'safe',
    proOnly: true,
  },
  {
    id: 'disable_mouse_accel',
    category: 'input',
    title: 'Curva Linear 1:1 do Mouse (Sem Aceleração)',
    description: 'Desativa Aprimorar Precisão do Ponteiro garantindo deslocamento físico 1:1.',
    technicalNote: 'Define MouseSpeed=0, MouseThreshold1=0, MouseThreshold2=0 em HKCU\\Control Panel\\Mouse.',
    registryOrCommand: 'HKCU\\Control Panel\\Mouse\\MouseSpeed = 0',
    impacts: ['-Latência'],
    riskLevel: 'safe',
    proOnly: true,
  },
  {
    id: 'csrss_high_priority',
    category: 'input',
    title: 'Prioridade Alta no Subsistema de Entrada (CSRSS)',
    description: 'Eleva prioridade do CSRSS para despacho imediato HID (recomendado para 6+ threads).',
    technicalNote: 'Define IFEO csrss.exe\\PerfOptions\\CpuPriorityClass = 4 (Alta).',
    registryOrCommand: 'HKLM\\...\\Image File Execution Options\\csrss.exe\\PerfOptions\\CpuPriorityClass = 4',
    impacts: ['-Latência', 'Reinício'],
    riskLevel: 'sensitive',
    requiresRestart: true,
    proOnly: true,
  },
];

let boostState: GameBoostState = {
  engaged: false,
  engagedAt: null,
  suspendedServices: [],
  standbyFreedMb: 0,
  previousPowerPlanGuid: null,
  activeAutoDetectedGame: null,
  estimatedFpsGainPercent: 0,
  estimatedLow1PercentGain: 0,
};

export function getBoostState(): GameBoostState {
  return { ...boostState };
}

export function getAutoGamesList(): AutoDetectGameEntry[] {
  return getPersistedAutoGames();
}

export function addAutoGameEntry(entry: Omit<AutoDetectGameEntry, 'id' | 'lastTriggeredAt'>): AutoDetectGameEntry[] {
  const current = getPersistedAutoGames();
  const cleanExe = entry.exeName.trim();
  const exists = current.some((g) => g.exeName.toLowerCase() === cleanExe.toLowerCase());
  if (!exists && cleanExe) {
    current.unshift({
      ...entry,
      exeName: cleanExe,
      id: `game-${Date.now()}`,
      lastTriggeredAt: null,
    });
    setPersistedAutoGames(current);
  }
  return getPersistedAutoGames();
}

export function removeAutoGameEntry(id: string): AutoDetectGameEntry[] {
  const updated = getPersistedAutoGames().filter((g) => g.id !== id);
  setPersistedAutoGames(updated);
  return updated;
}

export function toggleAutoGameEntry(id: string, enabled: boolean): AutoDetectGameEntry[] {
  const updated = getPersistedAutoGames().map((g) => (g.id === id ? { ...g, enabled } : g));
  setPersistedAutoGames(updated);
  return updated;
}

export async function toggleGameBoost(
  engage: boolean,
  autoDetectedGameName: string | null = null
): Promise<CommandResult<GameBoostState>> {
  const saas = getSaasState();
  const isPro = saas.tier === 'PRO';

  if (engage) {
    await ensureBaselineSnapshot();

    const stateRes = await runPowerShell(`
$active = (powercfg.exe /getactivescheme) 2>$null
$guid = ""
if ($active -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') { $guid = $Matches[1] }
$running = Get-Service -Name DiagTrack,SysMain,WSearch,MapsBroker -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -ExpandProperty Name
Write-Output ("$guid|" + ($running -join ','))
`);
    let prevGuid: string | null = null;
    let runningBloat: string[] = [];
    if (stateRes.ok && stateRes.stdout.includes('|')) {
      const [g, svcs] = stateRes.stdout.split('|');
      prevGuid = g || null;
      runningBloat = svcs ? svcs.split(',').filter(Boolean) : [];
    }

    let elevatedApplied = false;
    if (isPro) {
      const boostScript = `
$ErrorActionPreference = 'SilentlyContinue'
$ult = (powercfg.exe /list | Select-String -Pattern 'Ultimate Performance|Desempenho M')
if (-not $ult) {
  $dup = powercfg.exe -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61
  if ($dup -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
    powercfg.exe /setactive $Matches[1]
  }
} else {
  if ($ult.Line -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
    powercfg.exe /setactive $Matches[1]
  }
}
reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v HwSchMode /t REG_DWORD /d 2 /f | Out-Null
${runningBloat.map((s) => `Stop-Service -Name "${s}" -Force -ErrorAction SilentlyContinue`).join('\n')}
`;
      const elevRes = await runElevatedPowerShell(boostScript);
      elevatedApplied = elevRes.ok;
      if (!elevRes.ok) {
        runningBloat = [];
      }
      await setHighPrecisionTimer(true);
    } else if (runningBloat.length > 0) {
      const freeRes = await runElevatedPowerShell(
        runningBloat.map((s) => `Stop-Service -Name "${s}" -Force -ErrorAction SilentlyContinue`).join('\n')
      );
      elevatedApplied = freeRes.ok;
      if (!freeRes.ok) {
        runningBloat = [];
      }
    }

    const memRes = await purgeStandbyMemory();

    if (!elevatedApplied && !memRes.ok) {
      return {
        ok: false,
        requiresElevation: true,
        error: 'Elevação UAC recusada. Execute como Administrador para aplicar o Modo Jogo completo.',
      };
    }

    boostState = {
      engaged: true,
      engagedAt: Date.now(),
      suspendedServices: runningBloat,
      standbyFreedMb: memRes.freedMb,
      previousPowerPlanGuid: isPro && elevatedApplied ? prevGuid : null,
      activeAutoDetectedGame: autoDetectedGameName,
      estimatedFpsGainPercent: elevatedApplied ? (isPro ? 8 + Math.min(7, runningBloat.length * 2) : 4 + Math.min(3, runningBloat.length)) : 0,
      estimatedLow1PercentGain: elevatedApplied ? (isPro ? 14 + Math.min(10, runningBloat.length * 3) : 6 + Math.min(4, runningBloat.length * 2)) : 0,
    };

    return { ok: true, data: getBoostState() };
  } else {
    const restoreScript = `
$ErrorActionPreference = 'SilentlyContinue'
${boostState.previousPowerPlanGuid ? `powercfg.exe /setactive ${boostState.previousPowerPlanGuid}` : ''}
${boostState.suspendedServices.map((s) => `Start-Service -Name "${s}" -ErrorAction SilentlyContinue`).join('\n')}
`;
    if (boostState.previousPowerPlanGuid || boostState.suspendedServices.length > 0) {
      await runElevatedPowerShell(restoreScript);
    }
    if (isPro) {
      await setHighPrecisionTimer(false);
    }

    boostState = {
      engaged: false,
      engagedAt: null,
      suspendedServices: [],
      standbyFreedMb: 0,
      previousPowerPlanGuid: null,
      activeAutoDetectedGame: null,
      estimatedFpsGainPercent: 0,
      estimatedLow1PercentGain: 0,
    };

    return { ok: true, data: getBoostState() };
  }
}

let inFlightTweaksQuery: Promise<TweakStatus[]> | null = null;

export async function queryAllTweaks(): Promise<TweakStatus[]> {
  if (inFlightTweaksQuery) return inFlightTweaksQuery;

  inFlightTweaksQuery = (async () => {
    const saas = getSaasState();

    const batchScript = `
$ErrorActionPreference = 'SilentlyContinue'
function Get-RegVal($key, $name) {
  $v = [Microsoft.Win32.Registry]::GetValue($key, $name, $null)
  if ($null -eq $v) { return '' }
  return [string]$v
}
$plan = (powercfg.exe /getactivescheme) 2>$null
$isUlt = ($plan -match 'Ultimate Performance') -or ($plan -match 'Desempenho M') -or ($plan -match 'e9a42b02-d5df-448d-aa00-03f14749eb61')
$park = (powercfg.exe /query SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 2>$null | Select-String 'Current AC Power Setting Index').Line
$parkHex = if ($park -match '0x([0-9a-fA-F]+)') { [Convert]::ToInt32($Matches[1], 16) } else { 5 }
$usb = (powercfg.exe /query SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 2>$null | Select-String 'Current AC Power Setting Index').Line
$usbVal = if ($usb -match '0x([0-9a-fA-F]+)') { [Convert]::ToInt32($Matches[1], 16) } else { 1 }
$ntfs = (fsutil behavior query disablelastaccess 2>$null)
$ntfsDisabled = ($ntfs -match '=\\s*1') -or ($ntfs -match '=\\s*3')
$sysmain = (Get-Service SysMain -ErrorAction SilentlyContinue).StartType -eq 'Disabled'
$diag = (Get-Service DiagTrack -ErrorAction SilentlyContinue).StartType -eq 'Disabled'
$hib = -not (Test-Path "$env:SystemDrive\\hiberfil.sys")
$bcd = (bcdedit.exe /enum '{current}' 2>$null)
$bcdClean = -not ($bcd -match 'useplatformclock' -or $bcd -match 'disabledynamictick')

$out = [PSCustomObject]@{
  isUlt = [bool]$isUlt
  minCores = [int]$parkHex
  usbSuspend = [int]$usbVal
  ntfsOff = [bool]$ntfsDisabled
  sysMainOff = [bool]$sysmain
  diagOff = [bool]$diag
  hibOff = [bool]$hib
  bcdClean = [bool]$bcdClean
  win32Prio = Get-RegVal 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl' 'Win32PrioritySeparation'
  powerThrot = Get-RegVal 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling' 'PowerThrottlingOff'
  mmcssResp = Get-RegVal 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' 'SystemResponsiveness'
  hwSch = Get-RegVal 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers' 'HwSchMode'
  gameMode = Get-RegVal 'HKEY_CURRENT_USER\\Software\\Microsoft\\GameBar' 'AutoGameModeEnabled'
  mpoVal = Get-RegVal 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\Dwm' 'OverlayTestMode'
  flipUser = Get-RegVal 'HKEY_CURRENT_USER\\Software\\Microsoft\\DirectX\\UserGpuPreferences' 'DirectXUserGlobalSettings'
  gameDvr = Get-RegVal 'HKEY_CURRENT_USER\\System\\GameConfigStore' 'GameDVR_Enabled'
  appCapture = Get-RegVal 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR' 'AppCaptureEnabled'
  menuDelay = Get-RegVal 'HKEY_CURRENT_USER\\Control Panel\\Desktop' 'MenuShowDelay'
  dwmTrans = Get-RegVal 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' 'EnableTransparency'
  chromeBg = Get-RegVal 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome' 'BackgroundModeEnabled'
  globalTimer = Get-RegVal 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel' 'GlobalTimerResolutionRequests'
  vbsVal = Get-RegVal 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard' 'EnableVirtualizationBasedSecurity'
  activeHrs = Get-RegVal 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings' 'ActiveHoursStart'
  mouseSpeed = Get-RegVal 'HKEY_CURRENT_USER\\Control Panel\\Mouse' 'MouseSpeed'
  csrssPrio = Get-RegVal 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions' 'CpuPriorityClass'
}
$out | ConvertTo-Json -Compress
`;

    const [batchRes, timerInfo] = await Promise.all([
      runPowerShell(batchScript, 7000),
      queryTimerResolution(),
    ]);

    let d: Record<string, unknown> = {};
    if (batchRes.ok && batchRes.stdout) {
      try {
        d = JSON.parse(batchRes.stdout) as Record<string, unknown>;
      } catch {
        d = {};
      }
    }

    const str = (k: string): string | null => {
      const v = d[k];
      if (v === undefined || v === null || v === '') return null;
      return String(v);
    };
    const asNum = (v: string | null): number | null => {
      if (v === null) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const isUlt = Boolean(d.isUlt);
    const minCores = typeof d.minCores === 'number' ? d.minCores : 5;
    const usbSuspend = typeof d.usbSuspend === 'number' ? d.usbSuspend : 1;
    const ntfsOff = Boolean(d.ntfsOff);
    const sysMainOff = Boolean(d.sysMainOff);
    const diagOff = Boolean(d.diagOff);
    const hibOff = Boolean(d.hibOff);
    const bcdClean = d.bcdClean !== false;

    const prioNum = asNum(str('win32Prio')) ?? 2;
    const powerThrotOff = asNum(str('powerThrot')) === 1;
    const mmcssOn = asNum(str('mmcssResp')) === 0;
    const gmRaw = asNum(str('gameMode'));
    const hagsOn = asNum(str('hwSch')) === 2 && (gmRaw === null || gmRaw === 1);
    const mpoOff = asNum(str('mpoVal')) === 5;
    const flipUser = str('flipUser');
    const flipOn = Boolean(flipUser && flipUser.includes('SwapEffectUpgradeEnable=1'));
    const dvrOff = asNum(str('gameDvr')) === 0 && asNum(str('appCapture')) === 0;
    const menuDelay = str('menuDelay');
    const menuZero = menuDelay === '0';
    const dwmTransOff = asNum(str('dwmTrans')) === 0;
    const chromiumOff = asNum(str('chromeBg')) === 0;
    const globalTimerOn = asNum(str('globalTimer')) === 1;
    const vbsOff = asNum(str('vbsVal')) === 0;
    const activeHrsOn = asNum(str('activeHrs')) === 18;
    const mouseAccelOff = str('mouseSpeed') === '0';
    const csrssHigh = asNum(str('csrssPrio')) === 4;
    const timer05 = timerInfo.currentMs <= 0.6;

    const statusMap: Record<string, { enabled: boolean; label: string }> = {
      ultimate_power_plan: { enabled: isUlt, label: isUlt ? 'Desempenho Máximo' : 'Padrão' },
      disable_core_parking: { enabled: minCores >= 100, label: `${minCores}% Ativos` },
      win32_priority_separation: { enabled: prioNum === 0x26, label: `0x${prioNum.toString(16)}` },
      power_throttling_off: { enabled: powerThrotOff, label: powerThrotOff ? 'Desativado' : 'Padrão' },
      mmcss_gaming_priority: { enabled: mmcssOn, label: mmcssOn ? '0% Reserva' : '20% Padrão' },
      game_mode_hags: { enabled: hagsOn, label: hagsOn ? 'HAGS Ativo' : 'Padrão' },
      disable_mpo: { enabled: mpoOff, label: mpoOff ? 'MPO Off' : 'MPO Ativo' },
      windowed_games_flip: { enabled: flipOn, label: flipOn ? 'Flip Model' : 'Padrão' },
      disable_gamebar_dvr: { enabled: dvrOff, label: dvrOff ? 'Desativado' : 'Ativo' },
      auto_standby_purge: {
        enabled: saas.autoStandbyPurgeEnabled,
        label: saas.autoStandbyPurgeEnabled ? `<${saas.autoStandbyThresholdPercent}%` : 'Manual',
      },
      ntfs_last_access: { enabled: ntfsOff, label: ntfsOff ? 'Desativado' : 'Ativo' },
      disable_sysmain: { enabled: sysMainOff, label: sysMainOff ? 'Desativado' : 'Ativo' },
      disable_hibernation: { enabled: hibOff, label: hibOff ? 'Desativada' : 'Ativa' },
      remove_menu_delay: { enabled: menuZero, label: menuZero ? '0 ms' : `${menuDelay ?? '400'} ms` },
      disable_dwm_transparency: { enabled: dwmTransOff, label: dwmTransOff ? 'Desativada' : 'Ativa' },
      disable_diagtrack: { enabled: diagOff, label: diagOff ? 'Suprimido' : 'Ativo' },
      disable_chromium_throttling: { enabled: chromiumOff, label: chromiumOff ? 'Bloqueado' : 'Padrão' },
      global_timer_win11: { enabled: globalTimerOn, label: globalTimerOn ? 'Global Ativo' : 'Por Processo' },
      disable_vbs_hvci: { enabled: vbsOff, label: vbsOff ? 'VBS Off' : 'VBS Ativo' },
      usb_selective_suspend: { enabled: usbSuspend === 0, label: usbSuspend === 0 ? 'Sem Suspensão' : 'Suspensão Ativa' },
      bcdedit_clean_hpet: { enabled: bcdClean, label: bcdClean ? 'TSC Nativo' : 'Override Antigo' },
      win_update_active_hours: { enabled: activeHrsOn, label: activeHrsOn ? '18h–02h' : 'Padrão' },
      timer_resolution_05ms: { enabled: timer05, label: `${timerInfo.currentMs.toFixed(2)} ms` },
      disable_mouse_accel: { enabled: mouseAccelOff, label: mouseAccelOff ? '1:1 Linear' : 'Curva Windows' },
      csrss_high_priority: { enabled: csrssHigh, label: csrssHigh ? 'Alta (4)' : 'Normal' },
    };

    return TWEAK_DEFINITIONS.map((def) => ({
      ...def,
      enabled: statusMap[def.id]?.enabled ?? false,
      supported: true,
      currentValueLabel: statusMap[def.id]?.label ?? 'Desconhecido',
    }));
  })();

  try {
    return await inFlightTweaksQuery;
  } finally {
    inFlightTweaksQuery = null;
  }
}

export function getTweakHistory(): TweakHistoryEntry[] {
  return getPersistedTweakHistory();
}

function buildElevatedScriptForTweak(tweakId: string, enable: boolean): string | null {
  switch (tweakId) {
    case 'ultimate_power_plan':
      return enable
        ? `
$ult = (powercfg.exe /list | Select-String -Pattern 'Ultimate Performance|Desempenho M')
if (-not $ult) {
  $dup = powercfg.exe -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61
  if ($dup -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
    powercfg.exe /setactive $Matches[1]
  }
} else {
  if ($ult.Line -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
    powercfg.exe /setactive $Matches[1]
  }
}`
        : `powercfg.exe /setactive 381b4222-f694-41f0-9685-ff5bb260df2e`;

    case 'disable_core_parking':
      return `powercfg.exe -setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES ${enable ? 100 : 5}; powercfg.exe /setactive SCHEME_CURRENT`;

    case 'win32_priority_separation':
      return `reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v Win32PrioritySeparation /t REG_DWORD /d ${enable ? 0x26 : 2} /f | Out-Null`;

    case 'power_throttling_off':
      return `reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v PowerThrottlingOff /t REG_DWORD /d ${enable ? 1 : 0} /f | Out-Null`;

    case 'mmcss_gaming_priority':
      return enable
        ? `
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v SystemResponsiveness /t REG_DWORD /d 0 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v Priority /t REG_DWORD /d 6 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d High /f | Out-Null`
        : `
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v SystemResponsiveness /t REG_DWORD /d 20 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v Priority /t REG_DWORD /d 2 /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d Medium /f | Out-Null`;

    case 'game_mode_hags':
      return `reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v HwSchMode /t REG_DWORD /d ${enable ? 2 : 1} /f | Out-Null; reg.exe add "HKCU\\Software\\Microsoft\\GameBar" /v AutoGameModeEnabled /t REG_DWORD /d 1 /f | Out-Null`;

    case 'disable_mpo':
      return enable
        ? `reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v OverlayTestMode /t REG_DWORD /d 5 /f | Out-Null`
        : `reg.exe delete "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v OverlayTestMode /f 2>$null`;

    case 'ntfs_last_access':
      return `fsutil behavior set disablelastaccess ${enable ? 1 : 0}`;

    case 'disable_sysmain':
      return enable
        ? `Stop-Service SysMain -Force -ErrorAction SilentlyContinue; sc.exe config SysMain start= disabled | Out-Null`
        : `sc.exe config SysMain start= auto | Out-Null; Start-Service SysMain -ErrorAction SilentlyContinue`;

    case 'disable_hibernation':
      return `powercfg.exe -h ${enable ? 'off' : 'on'}`;

    case 'disable_diagtrack':
      return enable
        ? `Stop-Service DiagTrack -Force -ErrorAction SilentlyContinue; sc.exe config DiagTrack start= disabled | Out-Null; reg.exe add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v AllowTelemetry /t REG_DWORD /d 0 /f | Out-Null`
        : `sc.exe config DiagTrack start= auto | Out-Null; Start-Service DiagTrack -ErrorAction SilentlyContinue; reg.exe delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v AllowTelemetry /f 2>$null`;

    case 'disable_chromium_throttling':
      return enable
        ? `reg.exe add "HKLM\\SOFTWARE\\Policies\\Google\\Chrome" /v BackgroundModeEnabled /t REG_DWORD /d 0 /f | Out-Null; reg.exe add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v BackgroundModeEnabled /t REG_DWORD /d 0 /f | Out-Null`
        : `reg.exe delete "HKLM\\SOFTWARE\\Policies\\Google\\Chrome" /v BackgroundModeEnabled /f 2>$null; reg.exe delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v BackgroundModeEnabled /f 2>$null`;

    case 'global_timer_win11':
      return `reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v GlobalTimerResolutionRequests /t REG_DWORD /d ${enable ? 1 : 0} /f | Out-Null`;

    case 'disable_vbs_hvci':
      return `reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard" /v EnableVirtualizationBasedSecurity /t REG_DWORD /d ${enable ? 0 : 1} /f | Out-Null; reg.exe add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity" /v Enabled /t REG_DWORD /d ${enable ? 0 : 1} /f | Out-Null`;

    case 'usb_selective_suspend':
      return `powercfg.exe -setacvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 ${enable ? 0 : 1}; powercfg.exe /setactive SCHEME_CURRENT`;

    case 'bcdedit_clean_hpet':
      return enable
        ? `bcdedit.exe /deletevalue useplatformclock 2>$null; bcdedit.exe /deletevalue disabledynamictick 2>$null; bcdedit.exe /deletevalue tscsyncpolicy 2>$null`
        : `Write-Output "TSC_NATIVE_ACTIVE"`;

    case 'win_update_active_hours':
      return enable
        ? `reg.exe add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v ActiveHoursStart /t REG_DWORD /d 18 /f | Out-Null; reg.exe add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v ActiveHoursEnd /t REG_DWORD /d 2 /f | Out-Null`
        : `reg.exe add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v ActiveHoursStart /t REG_DWORD /d 8 /f | Out-Null; reg.exe add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v ActiveHoursEnd /t REG_DWORD /d 17 /f | Out-Null`;

    case 'csrss_high_priority':
      return enable
        ? `reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions" /v CpuPriorityClass /t REG_DWORD /d 4 /f | Out-Null`
        : `reg.exe delete "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions" /v CpuPriorityClass /f 2>$null`;

    default:
      return null;
  }
}

async function applyUserSpaceTweak(tweakId: string, enable: boolean): Promise<boolean> {
  if (tweakId === 'auto_standby_purge') {
    updateSaasState({ autoStandbyPurgeEnabled: enable });
    return true;
  }
  if (tweakId === 'timer_resolution_05ms') {
    await setHighPrecisionTimer(enable);
    return true;
  }
  if (tweakId === 'disable_mouse_accel') {
    const val = enable ? '0' : '1';
    const t1 = enable ? '0' : '6';
    const t2 = enable ? '0' : '10';
    await runBinary('reg.exe', ['add', 'HKCU\\Control Panel\\Mouse', '/v', 'MouseSpeed', '/t', 'REG_SZ', '/d', val, '/f']);
    await runBinary('reg.exe', ['add', 'HKCU\\Control Panel\\Mouse', '/v', 'MouseThreshold1', '/t', 'REG_SZ', '/d', t1, '/f']);
    await runBinary('reg.exe', ['add', 'HKCU\\Control Panel\\Mouse', '/v', 'MouseThreshold2', '/t', 'REG_SZ', '/d', t2, '/f']);
    await runPowerShell(`
Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public class VortexMouse {
  [DllImport("user32.dll")]
  public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, int[] pvParam, uint fWinIni);
}
"@
[VortexMouse]::SystemParametersInfo(0x0004, 0, @(${t1}, ${t2}, ${val}), 3) | Out-Null
`);
    return true;
  }
  if (tweakId === 'disable_gamebar_dvr') {
    const dVal = enable ? '0' : '1';
    await runBinary('reg.exe', ['add', 'HKCU\\System\\GameConfigStore', '/v', 'GameDVR_Enabled', '/t', 'REG_DWORD', '/d', dVal, '/f']);
    await runBinary('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', '/v', 'AppCaptureEnabled', '/t', 'REG_DWORD', '/d', dVal, '/f']);
    return true;
  }
  if (tweakId === 'windowed_games_flip') {
    await runBinary('reg.exe', [
      'add',
      'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences',
      '/v',
      'DirectXUserGlobalSettings',
      '/t',
      'REG_SZ',
      '/d',
      enable ? 'SwapEffectUpgradeEnable=1;' : 'SwapEffectUpgradeEnable=0;',
      '/f',
    ]);
    return true;
  }
  if (tweakId === 'remove_menu_delay') {
    await runBinary('reg.exe', [
      'add',
      'HKCU\\Control Panel\\Desktop',
      '/v',
      'MenuShowDelay',
      '/t',
      'REG_SZ',
      '/d',
      enable ? '0' : '400',
      '/f',
    ]);
    return true;
  }
  if (tweakId === 'disable_dwm_transparency') {
    await runBinary('reg.exe', [
      'add',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize',
      '/v',
      'EnableTransparency',
      '/t',
      'REG_DWORD',
      '/d',
      enable ? '0' : '1',
      '/f',
    ]);
    return true;
  }
  return false;
}

export async function applySystemTweak(
  tweakId: string,
  enable: boolean,
  recordHistory = true
): Promise<CommandResult<TweakStatus[]>> {
  const def = TWEAK_DEFINITIONS.find((t) => t.id === tweakId);
  if (!def) return { ok: false, error: `Ajuste desconhecido: ${tweakId}` };

  const saas = getSaasState();
  if (def.proOnly && saas.tier !== 'PRO') {
    return { ok: false, error: 'Esta otimização avançada requer o Estágio PRO.' };
  }

  // Validações inteligentes de segurança por hardware
  if (enable && tweakId === 'disable_sysmain') {
    const snap = await collectTelemetrySnapshot();
    if (snap.disk.interfaceType === 'HDD') {
      return {
        ok: false,
        error: 'SysMain bloqueado para proteção: o disco do sistema é HD mecânico (desativar reduziria o desempenho).',
      };
    }
  }

  if (enable && tweakId === 'csrss_high_priority') {
    const snap = await collectTelemetrySnapshot();
    if (snap.cpu.cores <= 4) {
      return {
        ok: false,
        error: 'CSRSS em prioridade alta bloqueado em CPUs com 4 ou menos threads para evitar engasgos de áudio.',
      };
    }
  }

  const beforeStatus = recordHistory
    ? (await queryAllTweaks()).find((t) => t.id === tweakId)?.enabled ?? !enable
    : !enable;

  const pushHistory = () => {
    if (!recordHistory) return;
    const hist = getPersistedTweakHistory();
    hist.unshift({
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tweakId: def.id,
      tweakTitle: def.title,
      previousEnabled: beforeStatus,
      appliedEnabled: enable,
      timestamp: Date.now(),
    });
    setPersistedTweakHistory(hist);
  };

  await ensureBaselineSnapshot();

  const handledUser = await applyUserSpaceTweak(tweakId, enable);
  if (handledUser) {
    pushHistory();
    return { ok: true, data: await queryAllTweaks() };
  }

  const elevScript = buildElevatedScriptForTweak(tweakId, enable);
  if (!elevScript) {
    return { ok: false, error: `Script não definido para ${tweakId}.` };
  }

  const res = await runElevatedPowerShell(elevScript);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Privilégios de administrador são necessários para alterar este parâmetro.',
    };
  }

  pushHistory();
  return { ok: true, data: await queryAllTweaks() };
}

export async function revertTweakHistoryEntry(
  historyId: string
): Promise<CommandResult<TweakStatus[]>> {
  const hist = getPersistedTweakHistory();
  const entry = hist.find((h) => h.id === historyId);
  if (!entry) {
    return { ok: false, error: 'Registro de alteração não encontrado no histórico.' };
  }
  const res = await applySystemTweak(entry.tweakId, entry.previousEnabled, false);
  if (res.ok) {
    setPersistedTweakHistory(hist.filter((h) => h.id !== historyId));
  }
  return res;
}

export async function applyOptimizationPreset(
  presetId: PresetId
): Promise<CommandResult<{ tweaks: TweakStatus[]; appliedCount: number }>> {
  const saas = getSaasState();
  if (presetId === 'competitive' && saas.tier !== 'PRO') {
    return { ok: false, error: 'O Modo Competitivo completo requer o Estágio PRO.' };
  }

  const presetMap: Record<PresetId, string[]> = {
    safe: [
      'power_throttling_off',
      'windowed_games_flip',
      'auto_standby_purge',
      'ntfs_last_access',
      'disable_gamebar_dvr',
      'remove_menu_delay',
      'disable_dwm_transparency',
      'disable_chromium_throttling',
      'usb_selective_suspend',
      'bcdedit_clean_hpet',
    ],
    lowend: [
      'power_throttling_off',
      'windowed_games_flip',
      'auto_standby_purge',
      'ntfs_last_access',
      'disable_sysmain',
      'disable_hibernation',
      'disable_gamebar_dvr',
      'remove_menu_delay',
      'disable_dwm_transparency',
      'disable_chromium_throttling',
    ],
    competitive: [
      'ultimate_power_plan',
      'disable_core_parking',
      'win32_priority_separation',
      'power_throttling_off',
      'mmcss_gaming_priority',
      'game_mode_hags',
      'disable_mpo',
      'windowed_games_flip',
      'auto_standby_purge',
      'ntfs_last_access',
      'disable_sysmain',
      'disable_diagtrack',
      'disable_gamebar_dvr',
      'remove_menu_delay',
      'disable_dwm_transparency',
      'disable_chromium_throttling',
      'global_timer_win11',
      'usb_selective_suspend',
      'bcdedit_clean_hpet',
      'win_update_active_hours',
      'timer_resolution_05ms',
      'disable_mouse_accel',
    ],
  };

  await ensureBaselineSnapshot();
  const snap = await collectTelemetrySnapshot();
  const ids = (presetMap[presetId] ?? []).filter(
    (id) => !(id === 'disable_sysmain' && snap.disk.interfaceType === 'HDD')
  );

  const currentStatus = await queryAllTweaks();
  const hist = getPersistedTweakHistory();
  const elevatedSnippets: string[] = [];
  let appliedCount = 0;

  for (const id of ids) {
    const elev = buildElevatedScriptForTweak(id, true);
    if (elev) {
      elevatedSnippets.push(elev);
    } else {
      const okUser = await applyUserSpaceTweak(id, true);
      if (okUser) {
        appliedCount++;
        const def = TWEAK_DEFINITIONS.find((d) => d.id === id);
        const prev = currentStatus.find((s) => s.id === id)?.enabled ?? false;
        if (def) {
          hist.unshift({
            id: `hist-${Date.now()}-${id}`,
            tweakId: id,
            tweakTitle: def.title,
            previousEnabled: prev,
            appliedEnabled: true,
            timestamp: Date.now(),
          });
        }
      }
    }
  }

  // Executa todos os ajustes HKLM / powercfg em um único prompt UAC em lote
  if (elevatedSnippets.length > 0) {
    const batchScript = `$ErrorActionPreference = 'Continue'\n${elevatedSnippets.join('\n')}`;
    const batchRes = await runElevatedPowerShell(batchScript);
    if (!batchRes.ok) {
      return {
        ok: false,
        requiresElevation: true,
        error: batchRes.stderr || 'Elevação UAC necessária para aplicar os ajustes de sistema do preset.',
      };
    }

    for (const id of ids) {
      if (buildElevatedScriptForTweak(id, true)) {
        appliedCount++;
        const def = TWEAK_DEFINITIONS.find((d) => d.id === id);
        const prev = currentStatus.find((s) => s.id === id)?.enabled ?? false;
        if (def) {
          hist.unshift({
            id: `hist-${Date.now()}-${id}`,
            tweakId: id,
            tweakTitle: def.title,
            previousEnabled: prev,
            appliedEnabled: true,
            timestamp: Date.now(),
          });
        }
      }
    }
  }

  setPersistedTweakHistory(hist);

  return {
    ok: true,
    data: {
      tweaks: await queryAllTweaks(),
      appliedCount,
    },
  };
}

export async function queryMsiDevices(): Promise<MsiDeviceInfo[]> {
  const script = `
$items = @()
$pnp = Get-PnpDevice -Status OK -ErrorAction SilentlyContinue | Where-Object {
  ($_.Class -eq 'Display' -and $_.InstanceId -like 'PCI*') -or
  ($_.FriendlyName -match 'xHCI|USB 3\\.') -or
  ($_.Class -eq 'Net' -and $_.InstanceId -like 'PCI*')
}
foreach ($d in $pnp) {
  $regPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($d.InstanceId)\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties"
  $msi = $false
  $lim = $null
  if (Test-Path $regPath) {
    $p = Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue
    if ($p.MSISupported -eq 1) { $msi = $true }
    if ($p.MessageNumberLimit) { $lim = [int]$p.MessageNumberLimit }
  }
  $type = if ($d.Class -eq 'Display') { 'GPU' } elseif ($d.Class -eq 'Net') { 'NETWORK' } else { 'USB_XHCI' }
  $items += [PSCustomObject]@{
    name = $d.FriendlyName
    pnpDeviceId = $d.InstanceId
    msiSupported = $msi
    interruptLimit = $lim
    deviceType = $type
  }
}
$items | ConvertTo-Json -Compress
`;
  const res = await runPowerShell(script, 8000);
  if (!res.ok || !res.stdout) return [];
  try {
    const parsed = JSON.parse(res.stdout);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function setDeviceMsiMode(
  pnpDeviceId: string,
  enable: boolean
): Promise<CommandResult<MsiDeviceInfo[]>> {
  if (getSaasState().tier !== 'PRO') {
    return { ok: false, error: 'O modo de interrupção PCIe MSI requer o plano PRO.' };
  }
  await ensureBaselineSnapshot();
  const cleanId = pnpDeviceId.trim();
  if (!/^PCI\\[A-Za-z0-9_&-]+(?:\\[A-Za-z0-9_&-]+)*$/.test(cleanId)) {
    return { ok: false, error: 'Identificador de dispositivo PCI inválido.' };
  }
  const script = `
$base = 'HKLM\\SYSTEM\\CurrentControlSet\\Enum\\${cleanId}\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties'
reg.exe add $base /v MSISupported /t REG_DWORD /d ${enable ? 1 : 0} /f
`;
  const res = await runElevatedPowerShell(script);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Elevação necessária para gravar chaves PCI Interrupt Management.',
    };
  }
  return { ok: true, data: await queryMsiDevices() };
}

export async function checkRunningAutoGames(): Promise<string | null> {
  const enabledGames = getPersistedAutoGames().filter((g) => g.enabled);
  if (enabledGames.length === 0) return null;

  try {
    const { stdout } = await execFileAsync('tasklist.exe', ['/fo', 'csv', '/nh'], {
      windowsHide: true,
      timeout: 3000,
    });
    const lower = stdout.toLowerCase();
    for (const game of enabledGames) {
      if (lower.includes(`"${game.exeName.toLowerCase()}"`)) {
        const updated = getPersistedAutoGames().map((item) =>
          item.id === game.id ? { ...item, lastTriggeredAt: Date.now() } : item
        );
        setPersistedAutoGames(updated);
        return game.name;
      }
    }
  } catch {
    // ignore transient tasklist error
  }
  return null;
}

export async function scanSystemBottlenecks(): Promise<BottleneckFinding[]> {
  const [tweaks, timerInfo, adapters, cleanerCats, telemetrySnap] = await Promise.all([
    queryAllTweaks(),
    queryTimerResolution(),
    getNetworkAdapters(),
    scanCleanerCategories(),
    collectTelemetrySnapshot(),
  ]);

  const findTweak = (id: string) => tweaks.find((t) => t.id === id);
  const shaderCat = cleanerCats.find((c) => c.id === 'gpu_shaders');
  const tempCat = cleanerCats.find((c) => c.id === 'os_temp');
  const nagleActiveCount = adapters.filter((a) => !a.nagleDisabled).length;

  const powerTweak = findTweak('ultimate_power_plan');
  const parkingTweak = findTweak('disable_core_parking');
  const prioTweak = findTweak('win32_priority_separation');
  const hagsTweak = findTweak('game_mode_hags');
  const vbsTweak = findTweak('disable_vbs_hvci');
  const bcdTweak = findTweak('bcdedit_clean_hpet');
  const mouseTweak = findTweak('disable_mouse_accel');

  const monitorHz = telemetrySnap.system.monitorHz;
  const ramMhz = telemetrySnap.memory.ramSpeedMhz;
  const ramType = telemetrySnap.memory.ramType;

  const findings: BottleneckFinding[] = [
    {
      id: 'bn-timer',
      title: 'Resolução do Timer do Kernel',
      category: 'KERNEL',
      impactLevel: 'ALTO',
      status: timerInfo.currentMs <= 0.6 ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: `${timerInfo.currentMs.toFixed(2)} ms`,
      recommendedTarget: '0.50 ms',
      impactSummary: 'Reduz variância de Frametime e atraso de despacho entre quadros.',
      proOnly: true,
      targetModule: 'inputlag',
    },
    {
      id: 'bn-vbs',
      title: 'VBS / Integridade de Memória (HVCI)',
      category: 'KERNEL',
      impactLevel: 'ALTO',
      status: vbsTweak?.enabled ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: vbsTweak?.currentValueLabel ?? 'VBS Ativo',
      recommendedTarget: 'VBS Desativado (+5% a +15% 1% Low)',
      impactSummary: 'Hypervisor ativo reduz desempenho de CPU em jogos competitivos.',
      proOnly: false,
      targetModule: 'optimizer',
    },
    {
      id: 'bn-power',
      title: 'Plano de Energia & Core Parking',
      category: 'KERNEL',
      impactLevel: 'ALTO',
      status: powerTweak?.enabled && parkingTweak?.enabled ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: `${powerTweak?.currentValueLabel ?? 'Padrão'} (${parkingTweak?.currentValueLabel ?? 'Estacionado'})`,
      recommendedTarget: 'Desempenho Máximo / 100% Ativos',
      impactSummary: 'Elimina picos de latência ao acordar núcleos durante confrontos intensos.',
      proOnly: true,
      targetModule: 'optimizer',
    },
    {
      id: 'bn-priority',
      title: 'Prioridade de Primeiro Plano (Quantum 0x26)',
      category: 'KERNEL',
      impactLevel: 'ALTO',
      status: prioTweak?.enabled && hagsTweak?.enabled ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: `${prioTweak?.currentValueLabel ?? 'Padrão'} / ${hagsTweak?.currentValueLabel ?? 'Padrão'}`,
      recommendedTarget: '0x26 Hex + HAGS Ativo',
      impactSummary: 'Prioriza threads do jogo ativo e transfere agendamento de VRAM para a GPU.',
      proOnly: true,
      targetModule: 'optimizer',
    },
    {
      id: 'bn-shaders',
      title: 'Acúmulo de Shader Cache da GPU',
      category: 'GPU_CACHE',
      impactLevel: 'ALTO',
      status: (shaderCat?.reclaimableBytes ?? 0) > 150 * 1024 * 1024 ? 'BOTTLENECK' : 'OPTIMAL',
      currentReading: `${((shaderCat?.reclaimableBytes ?? 0) / (1024 * 1024)).toFixed(0)} MB em cache`,
      recommendedTarget: 'Limpo (< 150 MB após updates)',
      impactSummary: 'Previne micro-travamentos causados por shaders antigos de DirectX/NVIDIA/AMD.',
      proOnly: true,
      targetModule: 'cleaner',
    },
    {
      id: 'bn-bcdedit',
      title: 'Flags Legadas de bcdedit / HPET',
      category: 'KERNEL',
      impactLevel: 'MÉDIO',
      status: bcdTweak?.enabled ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: bcdTweak?.currentValueLabel ?? 'TSC Nativo',
      recommendedTarget: 'TSC Nativo (sem overrides antigos)',
      impactSummary: 'Overrides antigos como useplatformclock degradam latência no Win11.',
      proOnly: false,
      targetModule: 'optimizer',
    },
    {
      id: 'bn-nagle',
      title: 'Agrupamento de Pacotes TCP (Nagle)',
      category: 'NETWORK',
      impactLevel: 'MÉDIO',
      status: adapters.length === 0 || nagleActiveCount === 0 ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: nagleActiveCount > 0 ? `${nagleActiveCount} adaptador(es) agrupando TCP` : 'TCPNoDelay Ativo',
      recommendedTarget: 'TCPNoDelay = 1 (Envio Imediato)',
      impactSummary: 'Despacha pacotes de jogo imediatamente sem espera artificial de ACK.',
      proOnly: true,
      targetModule: 'inputlag',
    },
    {
      id: 'bn-monitor',
      title: 'Taxa de Atualização do Monitor (Hz)',
      category: 'HARDWARE',
      impactLevel: 'MÉDIO',
      status: monitorHz != null && monitorHz <= 60 ? 'BOTTLENECK' : 'OPTIMAL',
      currentReading: monitorHz != null ? `${monitorHz} Hz (${telemetrySnap.system.monitorRes})` : 'Não detectado',
      recommendedTarget: 'Máximo suportado pelo painel (144Hz+)',
      impactSummary: 'Monitores de alta taxa frequentemente ficam presos em 60Hz no Windows.',
      proOnly: false,
      targetModule: 'drivers',
    },
    {
      id: 'bn-ram-xmp',
      title: 'Frequência da Memória RAM (XMP / EXPO)',
      category: 'HARDWARE',
      impactLevel: 'MÉDIO',
      status:
        ramMhz != null && ((ramType === 'DDR4' && ramMhz <= 2400) || (ramType === 'DDR5' && ramMhz <= 4800))
          ? 'BOTTLENECK'
          : 'OPTIMAL',
      currentReading: ramMhz != null ? `${ramType} • ${ramMhz} MHz` : `${ramType} (MHz N/D)`,
      recommendedTarget: ramType === 'DDR5' ? 'EXPO/XMP >= 5600 MHz' : 'XMP >= 3000 MHz na BIOS',
      impactSummary: 'Clock base JEDEC limita o 1% Low FPS em jogos competitivos de CPU.',
      proOnly: false,
      targetModule: 'drivers',
    },
    {
      id: 'bn-mouse',
      title: 'Curva de Aceleração do Mouse',
      category: 'KERNEL',
      impactLevel: 'MÉDIO',
      status: mouseTweak?.enabled ? 'OPTIMAL' : 'BOTTLENECK',
      currentReading: mouseTweak?.currentValueLabel ?? 'Curva Windows',
      recommendedTarget: '1:1 Linear Puro',
      impactSummary: 'Remove escala de velocidade do sistema para mira consistente.',
      proOnly: true,
      targetModule: 'inputlag',
    },
    {
      id: 'bn-temp',
      title: 'Temporários do Sistema & Lixeira',
      category: 'MEMORY',
      impactLevel: 'BAIXO',
      status: (tempCat?.reclaimableBytes ?? 0) > 400 * 1024 * 1024 ? 'BOTTLENECK' : 'OPTIMAL',
      currentReading: `${((tempCat?.reclaimableBytes ?? 0) / (1024 * 1024)).toFixed(0)} MB acumulados`,
      recommendedTarget: 'Limpo via Limpeza Essencial',
      impactSummary: 'Libera espaço em disco e reduz handles temporários ociosos.',
      proOnly: false,
      targetModule: 'cleaner',
    },
  ];

  const impactRank: Record<BottleneckFinding['impactLevel'], number> = {
    ALTO: 0,
    MÉDIO: 1,
    BAIXO: 2,
  };

  return findings.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'BOTTLENECK' ? -1 : 1;
    return impactRank[a.impactLevel] - impactRank[b.impactLevel];
  });
}
