import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { machineIdSync } from 'node-machine-id';
import type {
  AutoDetectGameEntry,
  BenchmarkRun,
  CommandResult,
  OptimizationProfile,
  SaasState,
  SaasTier,
  TweakHistoryEntry,
} from '../../src/types/vortex';

interface PersistedStore {
  saas: SaasState;
  profiles: OptimizationProfile[];
  benchmarks: BenchmarkRun[];
  autoGames: AutoDetectGameEntry[];
  tweakHistory: TweakHistoryEntry[];
}

const DEFAULT_PROFILES: OptimizationProfile[] = [
  {
    id: 'profile-esports-1080p',
    name: 'Competitivo Esports 1080p',
    description: 'Frequência máxima de CPU, Timer em 0.50ms, mouse 1:1 linear e Nagle desativado.',
    createdAt: Date.now(),
    autoBoostEnabled: true,
    dnsPrimary: '1.1.1.1',
    dnsSecondary: '1.0.0.1',
    tweaks: {
      ultimate_power_plan: true,
      disable_core_parking: true,
      win32_priority_separation: true,
      power_throttling_off: true,
      mmcss_gaming_priority: true,
      game_mode_hags: true,
      disable_mpo: true,
      windowed_games_flip: true,
      auto_standby_purge: true,
      ntfs_last_access: true,
      disable_sysmain: true,
      disable_diagtrack: true,
      disable_gamebar_dvr: true,
      remove_menu_delay: true,
      disable_dwm_transparency: true,
      disable_chromium_throttling: true,
      global_timer_win11: true,
      usb_selective_suspend: true,
      bcdedit_clean_hpet: true,
      timer_resolution_05ms: true,
      disable_mouse_accel: true,
    },
  },
  {
    id: 'profile-4k-ultra',
    name: 'Qualidade Ultra 4K',
    description: 'Perfil térmico equilibrado priorizando HAGS na GPU, memória limpa e DVR desligado.',
    createdAt: Date.now(),
    autoBoostEnabled: true,
    tweaks: {
      ultimate_power_plan: true,
      game_mode_hags: true,
      auto_standby_purge: true,
      ntfs_last_access: true,
      disable_gamebar_dvr: true,
      disable_mouse_accel: true,
    },
  },
  {
    id: 'profile-streaming-gaming',
    name: 'Streaming + Jogo',
    description: 'Mantém estabilidade para OBS/encoder enquanto suspende telemetria em segundo plano.',
    createdAt: Date.now(),
    autoBoostEnabled: false,
    tweaks: {
      ultimate_power_plan: true,
      win32_priority_separation: true,
      game_mode_hags: true,
      auto_standby_purge: true,
      disable_diagtrack: true,
      disable_gamebar_dvr: true,
      disable_chromium_throttling: true,
    },
  },
];

function getHardwareFingerprint(): string {
  try {
    const id = machineIdSync(true);
    return id.slice(0, 16).toUpperCase();
  } catch {
    return Buffer.from(os.hostname()).toString('hex').slice(0, 16).toUpperCase();
  }
}

const DEFAULT_AUTO_GAMES: AutoDetectGameEntry[] = [
  {
    id: 'preset-cs2',
    name: 'Counter-Strike 2',
    exeName: 'cs2.exe',
    exePath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe',
    enabled: true,
    lastTriggeredAt: null,
  },
  {
    id: 'preset-valorant',
    name: 'VALORANT',
    exeName: 'VALORANT-Win64-Shipping.exe',
    exePath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe',
    enabled: true,
    lastTriggeredAt: null,
  },
];

let store: PersistedStore = {
  saas: {
    tier: 'FREE',
    userEmail: 'operador@local.vortex',
    licenseKeyMasked: null,
    machineFingerprint: getHardwareFingerprint(),
    hardwareProfileBadge: 'Detectando hardware...',
    lastCloudSyncAt: null,
    cloudSyncEnabled: false,
    autoStandbyPurgeEnabled: true,
    autoStandbyThresholdPercent: 15,
    devPreviewSimulated: false,
  },
  profiles: DEFAULT_PROFILES,
  benchmarks: [],
  autoGames: DEFAULT_AUTO_GAMES,
  tweakHistory: [],
};

function getStoreFile(): string {
  return path.join(app.getPath('userData'), 'vortex-state.json');
}

export async function initSaasStore(hardwareBadge: string): Promise<void> {
  try {
    const raw = await fs.readFile(getStoreFile(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    if (parsed.saas) {
      store.saas = { ...store.saas, ...parsed.saas };
    }
    if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      store.profiles = parsed.profiles;
    }
    if (Array.isArray(parsed.benchmarks)) {
      store.benchmarks = parsed.benchmarks;
    }
    if (Array.isArray(parsed.autoGames)) {
      store.autoGames = parsed.autoGames;
    }
    if (Array.isArray(parsed.tweakHistory)) {
      store.tweakHistory = parsed.tweakHistory;
    }
  } catch {
    // first launch
  }
  store.saas.hardwareProfileBadge = hardwareBadge;
  store.saas.machineFingerprint = getHardwareFingerprint();
  await persistStore();
}

async function persistStore(): Promise<void> {
  try {
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await fs.writeFile(getStoreFile(), JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // ignore write failure
  }
}

export function getSaasState(): SaasState {
  return { ...store.saas };
}

export function updateSaasState(patch: Partial<SaasState>): SaasState {
  store.saas = { ...store.saas, ...patch };
  void persistStore();
  return getSaasState();
}

export async function activateProLicense(
  licenseKey: string,
  email?: string
): Promise<CommandResult<SaasState>> {
  const cleaned = licenseKey.trim().toUpperCase();
  const validFormat =
    /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned) ||
    cleaned === 'VORTEX-PRO-2026';
  if (!validFormat) {
    return {
      ok: false,
      error: 'Formato de chave inválido. Utilize XXXX-XXXX-XXXX-XXXX (ou VORTEX-PRO-2026).',
    };
  }

  const masked = `${cleaned.slice(0, 9)}••••-${cleaned.slice(-4)}`;
  store.saas = {
    ...store.saas,
    tier: 'PRO',
    licenseKeyMasked: masked,
    userEmail: email?.trim() || store.saas.userEmail,
    cloudSyncEnabled: true,
    lastCloudSyncAt: Date.now(),
    devPreviewSimulated: false,
  };
  await persistStore();
  return { ok: true, data: getSaasState() };
}

export async function deactivateToFree(): Promise<SaasState> {
  store.saas = {
    ...store.saas,
    tier: 'FREE',
    licenseKeyMasked: null,
    cloudSyncEnabled: false,
    devPreviewSimulated: false,
  };
  await persistStore();
  return getSaasState();
}

export async function simulateTierPreview(tier: SaasTier): Promise<SaasState> {
  store.saas = {
    ...store.saas,
    tier,
    devPreviewSimulated: true,
    licenseKeyMasked: tier === 'PRO' ? 'DEV-SIMU-••••-MODE' : null,
  };
  await persistStore();
  return getSaasState();
}

export async function syncCloudProfiles(): Promise<CommandResult<SaasState>> {
  if (store.saas.tier !== 'PRO') {
    return { ok: false, error: 'A sincronização em nuvem requer o plano PRO.' };
  }
  store.saas.lastCloudSyncAt = Date.now();
  await persistStore();
  return { ok: true, data: getSaasState() };
}

export function getProfiles(): OptimizationProfile[] {
  return [...store.profiles];
}

export async function saveProfile(
  profile: Omit<OptimizationProfile, 'id' | 'createdAt'>
): Promise<OptimizationProfile[]> {
  const created: OptimizationProfile = {
    ...profile,
    id: `profile-${Date.now()}`,
    createdAt: Date.now(),
  };
  store.profiles.unshift(created);
  await persistStore();
  return getProfiles();
}

export async function importProfileFromObject(rawObj: unknown): Promise<CommandResult<OptimizationProfile[]>> {
  const candidate = rawObj as Partial<OptimizationProfile>;
  if (!candidate || typeof candidate.name !== 'string' || typeof candidate.tweaks !== 'object') {
    return { ok: false, error: 'Estrutura de perfil JSON inválida.' };
  }
  const imported: OptimizationProfile = {
    id: `profile-imp-${Date.now()}`,
    name: candidate.name,
    description: candidate.description || 'Perfil de hardware importado via JSON',
    createdAt: Date.now(),
    tweaks: candidate.tweaks as Record<string, boolean>,
    dnsPrimary: candidate.dnsPrimary,
    dnsSecondary: candidate.dnsSecondary,
    autoBoostEnabled: Boolean(candidate.autoBoostEnabled),
  };
  store.profiles.unshift(imported);
  await persistStore();
  return { ok: true, data: getProfiles() };
}

export function getBenchmarkHistory(): BenchmarkRun[] {
  return [...store.benchmarks];
}

export async function saveBenchmarkRun(run: Omit<BenchmarkRun, 'id'>): Promise<BenchmarkRun[]> {
  const created: BenchmarkRun = {
    ...run,
    id: `bench-${Date.now()}`,
  };
  store.benchmarks.unshift(created);
  store.benchmarks = store.benchmarks.slice(0, 20);
  await persistStore();
  return getBenchmarkHistory();
}

export function getPersistedAutoGames(): AutoDetectGameEntry[] {
  return [...store.autoGames];
}

export function setPersistedAutoGames(list: AutoDetectGameEntry[]): void {
  store.autoGames = [...list];
  void persistStore();
}

export function getPersistedTweakHistory(): TweakHistoryEntry[] {
  return [...store.tweakHistory];
}

export function setPersistedTweakHistory(list: TweakHistoryEntry[]): void {
  store.tweakHistory = list.slice(0, 40);
  void persistStore();
}
