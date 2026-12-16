import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AutoDetectGameEntry,
  BenchmarkRun,
  CommandResult,
  OptimizationProfile,
  SaasState,
  TweakHistoryEntry,
} from '../../src/types/vortex';
import { SAAS_CONFIG } from '../saasConfig';
import {
  activateLicenseOnServer,
  deactivateLicenseOnServer,
  getDeviceId,
  issueSignedLicenseToken,
  loadVerifiedLicenseToken,
  revalidateLicenseOnServer,
  syncProfilesToSaasServer,
} from './licenseGuard';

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
    dnsPrimary: '1.1.1.1',
    dnsSecondary: '1.0.0.1',
    tweaks: {
      game_mode_hags: true,
      windowed_games_flip: true,
      auto_standby_purge: true,
      ntfs_last_access: true,
      disable_gamebar_dvr: true,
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

let store: PersistedStore = {
  saas: {
    tier: 'FREE',
    userEmail: '',
    licenseKeyMasked: null,
    machineFingerprint: getDeviceId(),
    hardwareProfileBadge: 'Detectando hardware...',
    lastCloudSyncAt: null,
    cloudSyncEnabled: false,
    autoStandbyPurgeEnabled: true,
    autoStandbyThresholdPercent: 15,
  },
  profiles: DEFAULT_PROFILES,
  benchmarks: [],
  autoGames: [],
  tweakHistory: [],
};

let initPromise: Promise<void> | null = null;

function getStoreFile(): string {
  return path.join(app.getPath('userData'), 'vortex-state.json');
}

export async function initSaasStore(hardwareBadge: string): Promise<void> {
  initPromise = (async () => {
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
      // primeira execução
    }

    let verifiedToken = await loadVerifiedLicenseToken();
    if (verifiedToken && Date.now() - verifiedToken.lastVerifiedAt > SAAS_CONFIG.heartbeatIntervalMs) {
      const check = await revalidateLicenseOnServer(verifiedToken);
      if (check.status === 'revoked') {
        verifiedToken = null;
      } else if (check.refreshedToken) {
        verifiedToken = check.refreshedToken;
      }
    }

    if (verifiedToken) {
      const graceRemainingDays = Math.max(
        0,
        Math.ceil((verifiedToken.offlineGraceUntil - Date.now()) / (24 * 60 * 60 * 1000))
      );
      store.saas = {
        ...store.saas,
        tier: 'PRO',
        userEmail: verifiedToken.email || store.saas.userEmail,
        licenseKeyMasked: verifiedToken.licenseKeyMasked,
        cloudSyncEnabled: true,
        licenseProvider: verifiedToken.provider,
        offlineGraceUntil: verifiedToken.offlineGraceUntil,
        offlineGraceDaysRemaining: graceRemainingDays,
      };
    } else {
      store.saas = {
        ...store.saas,
        tier: 'FREE',
        licenseKeyMasked: null,
        cloudSyncEnabled: false,
        licenseProvider: undefined,
        offlineGraceUntil: null,
        offlineGraceDaysRemaining: undefined,
      };
    }

    store.saas.hardwareProfileBadge = hardwareBadge;
    store.saas.machineFingerprint = getDeviceId();
    await persistStore();
  })();

  await initPromise;
}

export async function ensureSaasInitialized(): Promise<void> {
  if (initPromise) {
    await initPromise;
  }
}

async function persistStore(): Promise<void> {
  try {
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await fs.writeFile(getStoreFile(), JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // ignora falha de escrita transitória
  }
}

export function getSaasState(): SaasState {
  return { ...store.saas };
}

export function updateSaasState(patch: Partial<SaasState>): SaasState {
  // Nunca permite escalonamento de tier via patch de preferências da UI
  const {
    tier: _ignoredTier,
    licenseKeyMasked: _ignoredMask,
    offlineGraceUntil: _ignoredGrace,
    offlineGraceDaysRemaining: _ignoredDays,
    ...safePatch
  } = patch;
  store.saas = { ...store.saas, ...safePatch };
  void persistStore();
  return getSaasState();
}

export async function activateProLicense(
  licenseKey: string,
  email = ''
): Promise<CommandResult<SaasState>> {
  const deviceId = getDeviceId();
  const validation = await activateLicenseOnServer({
    licenseKey,
    deviceId,
    hardwareBadge: store.saas.hardwareProfileBadge,
    email,
  });

  if (!validation.valid) {
    return {
      ok: false,
      error: validation.error || 'Não foi possível validar sua chave de licença.',
    };
  }

  const finalEmail = validation.email?.trim() || email.trim() || store.saas.userEmail;
  const token = await issueSignedLicenseToken({
    licenseKey,
    email: finalEmail,
    provider: validation.provider,
  });

  store.saas = {
    ...store.saas,
    tier: 'PRO',
    licenseKeyMasked: token.licenseKeyMasked,
    userEmail: finalEmail,
    machineFingerprint: deviceId,
    cloudSyncEnabled: true,
    lastCloudSyncAt: Date.now(),
    licenseProvider: token.provider,
    offlineGraceUntil: token.offlineGraceUntil,
    offlineGraceDaysRemaining: SAAS_CONFIG.offlineGraceDays,
  };
  await persistStore();
  return { ok: true, data: getSaasState() };
}

export async function revalidateCurrentLicense(): Promise<CommandResult<SaasState>> {
  const token = await loadVerifiedLicenseToken();
  if (!token) {
    return { ok: true, data: await deactivateToFree() };
  }
  const result = await revalidateLicenseOnServer(token);
  if (result.status === 'revoked') {
    return {
      ok: false,
      data: await deactivateToFree(),
      error: 'Esta licença foi revogada ou expirou no servidor.',
    };
  }
  if (result.refreshedToken) {
    store.saas.offlineGraceUntil = result.refreshedToken.offlineGraceUntil;
    store.saas.offlineGraceDaysRemaining = SAAS_CONFIG.offlineGraceDays;
    await persistStore();
  }
  return { ok: true, data: getSaasState() };
}

export async function deactivateToFree(): Promise<SaasState> {
  const currentToken = await loadVerifiedLicenseToken();
  await deactivateLicenseOnServer(currentToken);
  store.saas = {
    ...store.saas,
    tier: 'FREE',
    licenseKeyMasked: null,
    cloudSyncEnabled: false,
    licenseProvider: undefined,
    offlineGraceUntil: null,
    offlineGraceDaysRemaining: undefined,
  };
  await persistStore();
  return getSaasState();
}

export async function syncCloudProfiles(): Promise<CommandResult<SaasState>> {
  if (store.saas.tier !== 'PRO') {
    return { ok: false, error: 'A sincronização em nuvem requer a Versão Pro ativa.' };
  }
  const token = await loadVerifiedLicenseToken();
  if (!token) {
    return { ok: false, error: 'Token de licença não encontrado para sincronização.' };
  }
  const syncRes = await syncProfilesToSaasServer(token, store.profiles);
  if (!syncRes.ok) {
    return { ok: false, error: syncRes.error };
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
