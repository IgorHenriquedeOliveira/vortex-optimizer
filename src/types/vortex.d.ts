export type ModuleId =
  | 'dashboard'
  | 'optimizer'
  | 'inputlag'
  | 'cleaner'
  | 'drivers'
  | 'benchmarks'
  | 'safety';

export type PresetId = 'safe' | 'competitive' | 'lowend';

export type SaasTier = 'FREE' | 'PRO';

export type TweakImpact = '+FPS' | '+Estabilidade' | '-Latência' | 'Reinício';

export interface TelemetrySnapshot {
  timestamp: number;
  cpu: {
    brand: string;
    cores: number;
    physicalCores: number;
    loadPercent: number;
    clockGhz: number;
    baseClockGhz: number;
    tempC: number | null;
  };
  gpu: {
    name: string;
    vendor: string;
    loadPercent: number | null;
    vramUsedGb: number;
    vramTotalGb: number;
    tempC: number | null;
    driverVersion: string;
  };
  memory: {
    usedGb: number;
    totalGb: number;
    freeGb: number;
    standbyGb: number;
    usagePercent: number;
    ramType: string;
    ramSpeedMhz: number | null;
  };
  disk: {
    driveLetter: string;
    usedGb: number;
    totalGb: number;
    usagePercent: number;
    ioMbps: number;
    diskModel: string;
    interfaceType: string;
  };
  system: {
    timerResolutionMs: number;
    minTimerMs: number;
    maxTimerMs: number;
    dpcHealth: 'OPTIMAL' | 'ELEVATED' | 'CRITICAL';
    activePowerPlan: string;
    activeProcessCount: number;
    isAdmin: boolean;
    osBuild: string;
    osName: string;
    osRelease: string;
    uptimeFormatted: string;
    monitorHz: number | null;
    monitorRes: string;
  };
}

export interface GameBoostState {
  engaged: boolean;
  engagedAt: number | null;
  suspendedServices: string[];
  standbyFreedMb: number;
  previousPowerPlanGuid: string | null;
  activeAutoDetectedGame: string | null;
  estimatedFpsGainPercent: number;
  estimatedLow1PercentGain: number;
}

export interface AutoDetectGameEntry {
  id: string;
  name: string;
  exeName: string;
  exePath: string;
  enabled: boolean;
  lastTriggeredAt: number | null;
}

export interface TweakDefinition {
  id: string;
  category: 'cpu' | 'gpu' | 'memory' | 'system' | 'win11' | 'input';
  title: string;
  description: string;
  technicalNote: string;
  registryOrCommand: string;
  impacts: TweakImpact[];
  riskLevel: 'safe' | 'moderate' | 'sensitive';
  requiresRestart?: boolean;
  proOnly?: boolean;
}

export interface TweakStatus extends TweakDefinition {
  enabled: boolean;
  supported: boolean;
  currentValueLabel: string;
}

export interface MsiDeviceInfo {
  name: string;
  pnpDeviceId: string;
  msiSupported: boolean;
  interruptLimit: number | null;
  deviceType: 'GPU' | 'USB_XHCI' | 'NETWORK';
}

export interface DnsProviderBenchmark {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  pingMs: number | null;
  status: 'OK' | 'TIMEOUT' | 'UNTESTED';
  active: boolean;
}

export interface NetworkAdapterSetting {
  interfaceGuid: string;
  description: string;
  ipAddress: string;
  nagleDisabled: boolean;
}

export interface CleanerCategory {
  id: 'gpu_shaders' | 'os_temp' | 'launcher_caches';
  title: string;
  subtitle: string;
  proOnly?: boolean;
  reclaimableBytes: number;
  fileCount: number;
  paths: { label: string; path: string; bytes: number; files: number }[];
  notice?: string;
}

export interface BottleneckFinding {
  id: string;
  title: string;
  category: 'KERNEL' | 'NETWORK' | 'GPU_CACHE' | 'MEMORY' | 'HARDWARE';
  impactLevel: 'ALTO' | 'MÉDIO' | 'BAIXO';
  status: 'OPTIMAL' | 'BOTTLENECK';
  currentReading: string;
  recommendedTarget: string;
  impactSummary: string;
  proOnly: boolean;
  targetModule: ModuleId;
}

export interface TweakHistoryEntry {
  id: string;
  tweakId: string;
  tweakTitle: string;
  previousEnabled: boolean;
  appliedEnabled: boolean;
  timestamp: number;
}

export interface StartupAppEntry {
  id: string;
  name: string;
  command: string;
  hive: 'HKCU' | 'HKLM';
  enabled: boolean;
}

export interface DriverInventory {
  gpuName: string;
  gpuVendor: 'NVIDIA' | 'AMD' | 'INTEL' | 'OUTRO';
  gpuDriverVersion: string;
  gpuDriverDate: string;
  cpuName: string;
  cpuVendor: 'AMD' | 'INTEL' | 'OUTRO';
  motherboard: string;
  biosVersion: string;
}

export interface Cs2AutoexecOptions {
  preset: 'competitive' | 'balanced';
  maxFps: number;
  disableTelemetryHud: boolean;
  followRecoil: boolean;
  silencerDetachOff: boolean;
}

export interface UwpAppEntry {
  id: string;
  packageName: string;
  displayName: string;
  description: string;
  recommendedRemove: boolean;
  installed: boolean;
}

export interface EssentialRuntimeEntry {
  id: string;
  wingetId: string;
  name: string;
  category: 'Runtime' | 'Utilitário';
  description: string;
  installed: boolean;
}

export interface DiscoveredGameEntry {
  name: string;
  exeName: string;
  exePath: string;
  launcher: 'Steam' | 'Epic Games' | 'Riot Games';
}

export interface CleanResult {
  freedBytes: number;
  deletedFiles: number;
  skippedLockedFiles: number;
  categoriesCleaned: string[];
  shaderNotice: boolean;
  timestamp: number;
}

export interface BackupSnapshot {
  id: string;
  createdAt: number;
  label: string;
  regFiles: string[];
  serviceStates?: Record<string, string>;
  restorePointTriggered: boolean;
  restorePointMessage: string;
  totalSizeBytes: number;
}

export interface BenchmarkRun {
  id: string;
  timestamp: number;
  label: 'Baseline' | 'Pós-Boost';
  durationSec: number;
  avgFps: number;
  low1PercentFps: number;
  frameTimeAvgMs: number;
  frameTimeP99Ms: number;
  cpuOpsPerSec: number;
  boostEngaged: boolean;
}

export interface OptimizationProfile {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  tweaks: Record<string, boolean>;
  dnsPrimary?: string;
  dnsSecondary?: string;
  autoBoostEnabled: boolean;
}

export interface SaasState {
  tier: SaasTier;
  userEmail: string;
  licenseKeyMasked: string | null;
  machineFingerprint: string;
  hardwareProfileBadge: string;
  lastCloudSyncAt: number | null;
  cloudSyncEnabled: boolean;
  autoStandbyPurgeEnabled: boolean;
  autoStandbyThresholdPercent: number;
  licenseProvider?: 'supabase' | 'lemonsqueezy' | 'gumroad' | 'kiwify' | 'hotmart' | 'stripe';
  offlineGraceUntil?: number | null;
  offlineGraceDaysRemaining?: number;
}

export interface CommandResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  requiresElevation?: boolean;
}

export interface PingProbeResult {
  host: string;
  region: string;
  rttMs: number | null;
  lost: boolean;
  timestamp: number;
}

export interface VortexAPI {
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  isMaximized: () => Promise<boolean>;
  getSystemStatus: () => Promise<{ isAdmin: boolean; osBuild: string; hardwareBadge: string }>;
  requestElevation: () => Promise<CommandResult>;
  getTelemetry: () => Promise<TelemetrySnapshot>;

  // Game Boost & Auto-Detect
  getGameBoostState: () => Promise<GameBoostState>;
  toggleGameBoost: (engage: boolean) => Promise<CommandResult<GameBoostState>>;
  getAutoGames: () => Promise<AutoDetectGameEntry[]>;
  addAutoGame: (entry: Omit<AutoDetectGameEntry, 'id' | 'lastTriggeredAt'>) => Promise<AutoDetectGameEntry[]>;
  pickGameExecutable: () => Promise<{ name: string; exeName: string; exePath: string } | null>;
  removeAutoGame: (id: string) => Promise<AutoDetectGameEntry[]>;
  toggleAutoGameEnabled: (id: string, enabled: boolean) => Promise<AutoDetectGameEntry[]>;

  // Optimizer & Input Lag Tweaks
  getTweaks: () => Promise<TweakStatus[]>;
  applyTweak: (tweakId: string, enable: boolean) => Promise<CommandResult<TweakStatus[]>>;
  applyPreset: (presetId: PresetId) => Promise<CommandResult<{ tweaks: TweakStatus[]; appliedCount: number }>>;
  getTweakHistory: () => Promise<TweakHistoryEntry[]>;
  revertTweakHistoryEntry: (historyId: string) => Promise<CommandResult<TweakStatus[]>>;
  getMsiDevices: () => Promise<MsiDeviceInfo[]>;
  setMsiMode: (pnpDeviceId: string, enable: boolean) => Promise<CommandResult<MsiDeviceInfo[]>>;

  // Startup Apps, Drivers & CS2 Autoexec
  getStartupApps: () => Promise<StartupAppEntry[]>;
  toggleStartupApp: (entry: StartupAppEntry, enable: boolean) => Promise<CommandResult<StartupAppEntry[]>>;
  getDriverInventory: () => Promise<DriverInventory>;
  openOfficialDriverPage: (vendor: 'NVIDIA' | 'AMD' | 'INTEL') => Promise<void>;
  generateCs2Autoexec: (opts: Cs2AutoexecOptions) => Promise<{ cfgContent: string; launchOptions: string }>;
  saveCs2Autoexec: (cfgContent: string) => Promise<CommandResult<string>>;

  // Apps UWP, Runtimes Winget & Biblioteca Automática
  getUwpApps: () => Promise<UwpAppEntry[]>;
  removeUwpApp: (packageName: string) => Promise<CommandResult<UwpAppEntry[]>>;
  removeRecommendedUwpApps: () => Promise<CommandResult<UwpAppEntry[]>>;
  restoreUwpApp: (packageName: string) => Promise<CommandResult<UwpAppEntry[]>>;
  getEssentialRuntimes: () => Promise<EssentialRuntimeEntry[]>;
  installEssentialRuntime: (wingetId: string) => Promise<CommandResult<EssentialRuntimeEntry[]>>;
  discoverInstalledGames: () => Promise<DiscoveredGameEntry[]>;
  restartComputerNow: () => Promise<CommandResult>;

  // Network & DNS
  getDnsBenchmarks: () => Promise<DnsProviderBenchmark[]>;
  applyDns: (primary: string, secondary: string) => Promise<CommandResult<DnsProviderBenchmark[]>>;
  resetDnsDhcp: () => Promise<CommandResult<DnsProviderBenchmark[]>>;
  getNetworkAdapters: () => Promise<NetworkAdapterSetting[]>;
  setNagleDisabled: (interfaceGuid: string, disable: boolean) => Promise<CommandResult<NetworkAdapterSetting[]>>;
  probeHostPing: (host: string, region: string) => Promise<PingProbeResult>;

  // Cleaner
  scanCleanerCategories: () => Promise<CleanerCategory[]>;
  runCleaner: (categoryIds: CleanerCategory['id'][]) => Promise<CommandResult<CleanResult>>;

  // Safety & Rollback
  getBackups: () => Promise<BackupSnapshot[]>;
  createSafetySnapshot: (label: string, triggerRestorePoint?: boolean) => Promise<CommandResult<BackupSnapshot>>;
  restoreWindowsDefaults: (snapshotId?: string) => Promise<CommandResult<{ restoredFiles: number; message: string }>>;

  // SaaS, Profiles & Benchmarks
  getSaasState: () => Promise<SaasState>;
  activateProLicense: (licenseKey: string, email?: string) => Promise<CommandResult<SaasState>>;
  deactivateToFree: () => Promise<SaasState>;
  revalidateProLicense: () => Promise<CommandResult<SaasState>>;
  getCheckoutUrl: () => Promise<string>;
  syncCloudProfiles: () => Promise<CommandResult<SaasState>>;
  updateSaasSettings: (patch: Partial<SaasState>) => Promise<SaasState>;
  scanSystemBottlenecks: () => Promise<BottleneckFinding[]>;
  getProfiles: () => Promise<OptimizationProfile[]>;
  saveProfile: (profile: Omit<OptimizationProfile, 'id' | 'createdAt'>) => Promise<OptimizationProfile[]>;
  applyProfile: (profileId: string) => Promise<CommandResult<{ appliedCount: number }>>;
  exportProfileJson: (profileId: string) => Promise<CommandResult<string>>;
  importProfileJson: () => Promise<CommandResult<OptimizationProfile[]>>;
  getBenchmarkHistory: () => Promise<BenchmarkRun[]>;
  saveBenchmarkRun: (run: Omit<BenchmarkRun, 'id'>) => Promise<BenchmarkRun[]>;
  openExternalUrl: (url: string) => Promise<void>;
}

declare global {
  interface Window {
    vortexAPI: VortexAPI;
  }
}
