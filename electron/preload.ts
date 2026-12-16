import { contextBridge, ipcRenderer } from 'electron';
import type { VortexAPI } from '../src/types/vortex';

const api: VortexAPI = {
  windowControl: (action) => ipcRenderer.invoke('vortex:window-control', action),
  isMaximized: () => ipcRenderer.invoke('vortex:window-is-maximized'),
  getSystemStatus: () => ipcRenderer.invoke('vortex:system-status'),
  requestElevation: () => ipcRenderer.invoke('vortex:request-elevation'),
  getTelemetry: () => ipcRenderer.invoke('vortex:telemetry-snapshot'),

  getGameBoostState: () => ipcRenderer.invoke('vortex:boost-state'),
  toggleGameBoost: (engage) => ipcRenderer.invoke('vortex:boost-toggle', engage),
  getAutoGames: () => ipcRenderer.invoke('vortex:auto-games-list'),
  addAutoGame: (entry) => ipcRenderer.invoke('vortex:auto-games-add', entry),
  pickGameExecutable: () => ipcRenderer.invoke('vortex:auto-games-pick'),
  removeAutoGame: (id) => ipcRenderer.invoke('vortex:auto-games-remove', id),
  toggleAutoGameEnabled: (id, enabled) => ipcRenderer.invoke('vortex:auto-games-toggle', id, enabled),

  getTweaks: () => ipcRenderer.invoke('vortex:tweaks-list'),
  applyTweak: (tweakId, enable) => ipcRenderer.invoke('vortex:tweaks-apply', tweakId, enable),
  applyPreset: (presetId) => ipcRenderer.invoke('vortex:tweaks-preset', presetId),
  getTweakHistory: () => ipcRenderer.invoke('vortex:tweaks-history'),
  revertTweakHistoryEntry: (historyId) => ipcRenderer.invoke('vortex:tweaks-revert', historyId),
  getMsiDevices: () => ipcRenderer.invoke('vortex:msi-list'),
  setMsiMode: (pnpDeviceId, enable) => ipcRenderer.invoke('vortex:msi-set', pnpDeviceId, enable),

  getStartupApps: () => ipcRenderer.invoke('vortex:startup-list'),
  toggleStartupApp: (entry, enable) => ipcRenderer.invoke('vortex:startup-toggle', entry, enable),
  getDriverInventory: () => ipcRenderer.invoke('vortex:drivers-list'),
  openOfficialDriverPage: (vendor) => ipcRenderer.invoke('vortex:drivers-open', vendor),
  generateCs2Autoexec: (opts) => ipcRenderer.invoke('vortex:cs2-autoexec-gen', opts),
  saveCs2Autoexec: (cfgContent) => ipcRenderer.invoke('vortex:cs2-autoexec-save', cfgContent),

  getUwpApps: () => ipcRenderer.invoke('vortex:uwp-list'),
  removeUwpApp: (packageName) => ipcRenderer.invoke('vortex:uwp-remove', packageName),
  removeRecommendedUwpApps: () => ipcRenderer.invoke('vortex:uwp-remove-rec'),
  restoreUwpApp: (packageName) => ipcRenderer.invoke('vortex:uwp-restore', packageName),
  getEssentialRuntimes: () => ipcRenderer.invoke('vortex:runtimes-list'),
  installEssentialRuntime: (wingetId) => ipcRenderer.invoke('vortex:runtimes-install', wingetId),
  discoverInstalledGames: () => ipcRenderer.invoke('vortex:games-discover'),
  restartComputerNow: () => ipcRenderer.invoke('vortex:system-restart'),

  getDnsBenchmarks: () => ipcRenderer.invoke('vortex:dns-benchmark'),
  applyDns: (primary, secondary) => ipcRenderer.invoke('vortex:dns-apply', primary, secondary),
  resetDnsDhcp: () => ipcRenderer.invoke('vortex:dns-reset'),
  getNetworkAdapters: () => ipcRenderer.invoke('vortex:net-adapters'),
  setNagleDisabled: (interfaceGuid, disable) => ipcRenderer.invoke('vortex:net-nagle', interfaceGuid, disable),
  probeHostPing: (host, region) => ipcRenderer.invoke('vortex:net-ping', host, region),

  scanCleanerCategories: () => ipcRenderer.invoke('vortex:cleaner-scan'),
  runCleaner: (categoryIds) => ipcRenderer.invoke('vortex:cleaner-run', categoryIds),

  getBackups: () => ipcRenderer.invoke('vortex:safety-list'),
  createSafetySnapshot: (label, triggerRestorePoint) =>
    ipcRenderer.invoke('vortex:safety-create', label, triggerRestorePoint),
  restoreWindowsDefaults: (snapshotId) => ipcRenderer.invoke('vortex:safety-restore', snapshotId),

  getSaasState: () => ipcRenderer.invoke('vortex:saas-state'),
  activateProLicense: (licenseKey, email) => ipcRenderer.invoke('vortex:saas-activate', licenseKey, email),
  deactivateToFree: () => ipcRenderer.invoke('vortex:saas-deactivate'),
  revalidateProLicense: () => ipcRenderer.invoke('vortex:saas-revalidate'),
  getCheckoutUrl: () => ipcRenderer.invoke('vortex:saas-checkout-url'),
  syncCloudProfiles: () => ipcRenderer.invoke('vortex:saas-sync'),
  updateSaasSettings: (patch) => ipcRenderer.invoke('vortex:saas-update', patch),
  scanSystemBottlenecks: () => ipcRenderer.invoke('vortex:bottleneck-scan'),
  getProfiles: () => ipcRenderer.invoke('vortex:profiles-list'),
  saveProfile: (profile) => ipcRenderer.invoke('vortex:profiles-save', profile),
  applyProfile: (profileId) => ipcRenderer.invoke('vortex:profiles-apply', profileId),
  exportProfileJson: (profileId) => ipcRenderer.invoke('vortex:profiles-export', profileId),
  importProfileJson: () => ipcRenderer.invoke('vortex:profiles-import'),
  getBenchmarkHistory: () => ipcRenderer.invoke('vortex:bench-list'),
  saveBenchmarkRun: (run) => ipcRenderer.invoke('vortex:bench-save', run),
  openExternalUrl: (url) => ipcRenderer.invoke('vortex:open-external', url),
};

contextBridge.exposeInMainWorld('vortexAPI', api);
