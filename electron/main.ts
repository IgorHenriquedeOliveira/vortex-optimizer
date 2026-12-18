import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AutoDetectGameEntry,
  BenchmarkRun,
  CleanerCategory,
  Cs2AutoexecOptions,
  OptimizationProfile,
  PresetId,
  SaasState,
  StartupAppEntry,
} from '../src/types/vortex';
import { executeCleaner, scanCleanerCategories } from './services/cleaner';
import { checkIsAdmin, resetAdminCache, runElevatedPowerShell } from './services/exec';
import { purgeStandbyMemory, stopTimerHolder } from './services/nativeBridge';
import {
  applyDnsConfiguration,
  benchmarkDnsProviders,
  getNetworkAdapters,
  probeHostPing,
  resetDnsToDhcp,
  setNagleAlgorithmDisabled,
} from './services/network';
import {
  addAutoGameEntry,
  applyOptimizationPreset,
  applySystemTweak,
  checkRunningAutoGames,
  getAutoGamesList,
  getBoostState,
  getTweakHistory,
  queryAllTweaks,
  queryMsiDevices,
  removeAutoGameEntry,
  revertTweakHistoryEntry,
  scanSystemBottlenecks,
  setDeviceMsiMode,
  toggleAutoGameEntry,
  toggleGameBoost,
} from './services/optimizer';
import {
  discoverInstalledGames,
  generateCs2AutoexecContent,
  getDriverInventory,
  getEssentialRuntimes,
  getStartupApps,
  getUwpApps,
  installEssentialRuntime,
  openOfficialDriverPage,
  removeRecommendedUwpApps,
  removeUwpApp,
  restartComputerNow,
  restoreUwpApp,
  toggleStartupApp,
} from './services/systemTools';
import { SAAS_CONFIG } from './saasConfig';
import {
  activateProLicense,
  deactivateToFree,
  ensureSaasInitialized,
  getBenchmarkHistory,
  getProfiles,
  getSaasState,
  importProfileFromObject,
  initSaasStore,
  revalidateCurrentLicense,
  saveBenchmarkRun,
  saveProfile,
  syncCloudProfiles,
  updateSaasState,
} from './services/saas';
import {
  createSafetySnapshot,
  ensureBaselineSnapshot,
  listBackups,
  restoreWindowsDefaults,
} from './services/safetyVault';
import { collectTelemetrySnapshot, getSystemStatusSummary, stopTelemetryWorker } from './services/telemetry';

let mainWindow: BrowserWindow | null = null;
let backgroundWatchersInterval: NodeJS.Timeout | null = null;
let lastAutoBoostTriggeredByVortex = false;
let lastAutoStandbyPurgeAt = 0;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1120,
    minHeight: 720,
    show: true,
    frame: false,
    backgroundColor: '#090A0D',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  mainWindow.show();
  mainWindow.focus();

  mainWindow.webContents.once('dom-ready', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-fail-load', (_evt, errorCode, errorDescription) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const html = `<body style="margin:0;background:#0A0B0E;color:#F3F4F6;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh"><div style="max-width:440px;padding:24px;border:1px solid #22262F;border-radius:6px;background:#111317"><h2 style="margin:0 0 8px;font-size:16px">Erro ao carregar interface do VORTEX</h2><p style="margin:0;color:#8B92A0;font-size:13px">Código: ${errorCode} (${errorDescription}). Reinstale pelo instalador oficial.</p></div></body>`;
    void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startBackgroundWatchers(): void {
  if (backgroundWatchersInterval) clearInterval(backgroundWatchersInterval);

  backgroundWatchersInterval = setInterval(async () => {
    try {
      const saas = getSaasState();

      // 1. Auto-Game Detection (Pro feature or active watcher)
      if (saas.tier === 'PRO') {
        const runningGame = await checkRunningAutoGames();
        const boost = getBoostState();
        if (runningGame && !boost.engaged) {
          lastAutoBoostTriggeredByVortex = true;
          await toggleGameBoost(true, runningGame);
        } else if (!runningGame && boost.engaged && lastAutoBoostTriggeredByVortex) {
          lastAutoBoostTriggeredByVortex = false;
          await toggleGameBoost(false, null);
        }
      }

      // 2. Auto-Purge Standby RAM when free memory < threshold (default 15%)
      if (saas.autoStandbyPurgeEnabled && Date.now() - lastAutoStandbyPurgeAt > 45000) {
        const snap = await collectTelemetrySnapshot();
        const freePercent = (snap.memory.freeGb / Math.max(1, snap.memory.totalGb)) * 100;
        if (freePercent < saas.autoStandbyThresholdPercent && snap.memory.standbyGb > 1.0) {
          lastAutoStandbyPurgeAt = Date.now();
          await purgeStandbyMemory();
        }
      }
    } catch {
      // ignore watcher cycle error
    }
  }, 5000);
}

function registerIpcHandlers(): void {
  ipcMain.handle('vortex:window-control', (_evt, action: 'minimize' | 'maximize' | 'close') => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
  });

  ipcMain.handle('vortex:window-is-maximized', () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle('vortex:system-status', () => getSystemStatusSummary());

  ipcMain.handle('vortex:request-elevation', async () => {
    const already = await checkIsAdmin();
    if (already) return { ok: true };

    if (app.isPackaged) {
      const exe = process.execPath.replace(/'/g, "''");
      const relaunch = await runElevatedPowerShell(
        `Start-Process -FilePath '${exe}' -Verb RunAs`
      );
      if (relaunch.ok) {
        setTimeout(() => app.quit(), 400);
        return { ok: true };
      }
      return {
        ok: false,
        error: relaunch.stderr || 'Prompt UAC cancelado pelo usuário.',
      };
    }

    const res = await runElevatedPowerShell('Write-Output "VORTEX_UAC_VERIFIED"');
    resetAdminCache();
    return res.ok
      ? { ok: true }
      : { ok: false, error: res.stderr || 'Prompt UAC cancelado pelo usuário.' };
  });

  ipcMain.handle('vortex:telemetry-snapshot', () => collectTelemetrySnapshot());

  // Game Boost & Auto-Detect
  ipcMain.handle('vortex:boost-state', () => getBoostState());
  ipcMain.handle('vortex:boost-toggle', async (_evt, engage: boolean) => {
    lastAutoBoostTriggeredByVortex = false;
    return toggleGameBoost(engage);
  });
  ipcMain.handle('vortex:auto-games-list', () => getAutoGamesList());
  ipcMain.handle('vortex:auto-games-add', (_evt, entry: Omit<AutoDetectGameEntry, 'id' | 'lastTriggeredAt'>) =>
    addAutoGameEntry(entry)
  );
  ipcMain.handle('vortex:auto-games-pick', async () => {
    if (!mainWindow) return null;
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Executável do Jogo (.exe)',
      filters: [{ name: 'Executável Windows', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || picked.filePaths.length === 0) return null;
    const exePath = picked.filePaths[0];
    const exeName = path.basename(exePath);
    const name = exeName.replace(/\.exe$/i, '').replace(/[-_]/g, ' ');
    return { name, exeName, exePath };
  });
  ipcMain.handle('vortex:auto-games-remove', (_evt, id: string) => removeAutoGameEntry(id));
  ipcMain.handle('vortex:auto-games-toggle', (_evt, id: string, enabled: boolean) =>
    toggleAutoGameEntry(id, enabled)
  );

  // Tweaks, Presets, Histórico & Modo MSI
  ipcMain.handle('vortex:tweaks-list', () => queryAllTweaks());
  ipcMain.handle('vortex:tweaks-apply', (_evt, tweakId: string, enable: boolean) =>
    applySystemTweak(tweakId, enable)
  );
  ipcMain.handle('vortex:tweaks-preset', (_evt, presetId: PresetId) =>
    applyOptimizationPreset(presetId)
  );
  ipcMain.handle('vortex:tweaks-history', () => getTweakHistory());
  ipcMain.handle('vortex:tweaks-revert', (_evt, historyId: string) =>
    revertTweakHistoryEntry(historyId)
  );
  ipcMain.handle('vortex:msi-list', () => queryMsiDevices());
  ipcMain.handle('vortex:msi-set', (_evt, pnpDeviceId: string, enable: boolean) =>
    setDeviceMsiMode(pnpDeviceId, enable)
  );

  // Inicialização, Drivers & Autoexec CS2
  ipcMain.handle('vortex:startup-list', () => getStartupApps());
  ipcMain.handle('vortex:startup-toggle', (_evt, entry: StartupAppEntry, enable: boolean) =>
    toggleStartupApp(entry, enable)
  );
  ipcMain.handle('vortex:drivers-list', () => getDriverInventory());
  ipcMain.handle('vortex:drivers-open', (_evt, vendor: 'NVIDIA' | 'AMD' | 'INTEL') =>
    openOfficialDriverPage(vendor)
  );
  ipcMain.handle('vortex:cs2-autoexec-gen', (_evt, opts: Cs2AutoexecOptions) =>
    generateCs2AutoexecContent(opts)
  );
  ipcMain.handle('vortex:cs2-autoexec-save', async (_evt, cfgContent: string) => {
    if (!mainWindow) return { ok: false, error: 'Janela indisponível.' };
    const saved = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar autoexec.cfg (CS2)',
      defaultPath: 'autoexec.cfg',
      filters: [{ name: 'Arquivo CFG', extensions: ['cfg'] }],
    });
    if (saved.canceled || !saved.filePath) {
      return { ok: false, error: 'Salvamento cancelado.' };
    }
    await fs.writeFile(saved.filePath, cfgContent, 'utf8');
    return { ok: true, data: saved.filePath };
  });

  // Apps UWP, Runtimes Winget, Descoberta de Jogos & Reinício
  ipcMain.handle('vortex:uwp-list', () => getUwpApps());
  ipcMain.handle('vortex:uwp-remove', (_evt, packageName: string) => removeUwpApp(packageName));
  ipcMain.handle('vortex:uwp-remove-rec', () => removeRecommendedUwpApps());
  ipcMain.handle('vortex:uwp-restore', (_evt, packageName: string) => restoreUwpApp(packageName));
  ipcMain.handle('vortex:runtimes-list', () => getEssentialRuntimes());
  ipcMain.handle('vortex:runtimes-install', (_evt, wingetId: string) =>
    installEssentialRuntime(wingetId)
  );
  ipcMain.handle('vortex:games-discover', () => discoverInstalledGames());
  ipcMain.handle('vortex:system-restart', () => restartComputerNow());

  // Network & DNS
  ipcMain.handle('vortex:dns-benchmark', () => benchmarkDnsProviders());
  ipcMain.handle('vortex:dns-apply', (_evt, primary: string, secondary: string) =>
    applyDnsConfiguration(primary, secondary)
  );
  ipcMain.handle('vortex:dns-reset', () => resetDnsToDhcp());
  ipcMain.handle('vortex:net-adapters', () => getNetworkAdapters());
  ipcMain.handle('vortex:net-nagle', (_evt, interfaceGuid: string, disable: boolean) =>
    setNagleAlgorithmDisabled(interfaceGuid, disable)
  );
  ipcMain.handle('vortex:net-ping', (_evt, host: string, region: string) =>
    probeHostPing(host, region)
  );

  // Cleaner
  ipcMain.handle('vortex:cleaner-scan', () => scanCleanerCategories());
  ipcMain.handle('vortex:cleaner-run', async (_evt, categoryIds: CleanerCategory['id'][]) => {
    const result = await executeCleaner(categoryIds);
    return { ok: true, data: result };
  });

  // Safety & Rollback
  ipcMain.handle('vortex:safety-list', () => listBackups());
  ipcMain.handle('vortex:safety-create', (_evt, label: string, triggerRestorePoint = true) =>
    createSafetySnapshot(label, triggerRestorePoint)
  );
  ipcMain.handle('vortex:safety-restore', (_evt, snapshotId?: string) =>
    restoreWindowsDefaults(snapshotId)
  );

  // SaaS, Profiles & Benchmarks
  ipcMain.handle('vortex:saas-state', async () => {
    await ensureSaasInitialized();
    return getSaasState();
  });
  ipcMain.handle('vortex:saas-activate', (_evt, licenseKey: string, email?: string) =>
    activateProLicense(licenseKey, email)
  );
  ipcMain.handle('vortex:saas-deactivate', () => deactivateToFree());
  ipcMain.handle('vortex:saas-revalidate', () => revalidateCurrentLicense());
  ipcMain.handle('vortex:saas-checkout-url', () => SAAS_CONFIG.checkoutUrl);
  ipcMain.handle('vortex:saas-sync', () => syncCloudProfiles());
  ipcMain.handle('vortex:saas-update', (_evt, patch: Partial<SaasState>) => updateSaasState(patch));
  ipcMain.handle('vortex:bottleneck-scan', () => scanSystemBottlenecks());
  ipcMain.handle('vortex:profiles-list', () => getProfiles());
  ipcMain.handle('vortex:profiles-save', (_evt, profile: Omit<OptimizationProfile, 'id' | 'createdAt'>) =>
    saveProfile(profile)
  );
  ipcMain.handle('vortex:profiles-apply', async (_evt, profileId: string) => {
    const profile = getProfiles().find((p) => p.id === profileId);
    if (!profile) return { ok: false, error: 'Perfil não encontrado.' };
    await ensureBaselineSnapshot();
    let appliedCount = 0;
    const saas = getSaasState();
    for (const [tweakId, enabled] of Object.entries(profile.tweaks)) {
      const res = await applySystemTweak(tweakId, enabled);
      if (res.ok) appliedCount++;
    }
    if (profile.dnsPrimary && profile.dnsSecondary && saas.tier === 'PRO') {
      await applyDnsConfiguration(profile.dnsPrimary, profile.dnsSecondary);
    }
    return { ok: true, data: { appliedCount } };
  });
  ipcMain.handle('vortex:profiles-export', async (_evt, profileId: string) => {
    const profile = getProfiles().find((p) => p.id === profileId);
    if (!profile || !mainWindow) return { ok: false, error: 'Perfil não encontrado.' };
    const saved = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar Perfil de Otimização VORTEX',
      defaultPath: `${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.vortex.json`,
      filters: [{ name: 'Perfil VORTEX JSON', extensions: ['json'] }],
    });
    if (saved.canceled || !saved.filePath) return { ok: false, error: 'Exportação cancelada.' };
    await fs.writeFile(saved.filePath, JSON.stringify(profile, null, 2), 'utf8');
    return { ok: true, data: saved.filePath };
  });
  ipcMain.handle('vortex:profiles-import', async () => {
    if (!mainWindow) return { ok: false, error: 'Janela indisponível.' };
    const opened = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar Perfil de Otimização VORTEX',
      filters: [{ name: 'Perfil VORTEX JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (opened.canceled || opened.filePaths.length === 0) {
      return { ok: false, error: 'Importação cancelada.' };
    }
    const raw = await fs.readFile(opened.filePaths[0], 'utf8');
    return importProfileFromObject(JSON.parse(raw));
  });
  ipcMain.handle('vortex:bench-list', () => getBenchmarkHistory());
  ipcMain.handle('vortex:bench-save', (_evt, run: Omit<BenchmarkRun, 'id'>) => saveBenchmarkRun(run));
  ipcMain.handle('vortex:open-external', async (_evt, url: string) => {
    if (typeof url === 'string' && /^https:\/\/[a-zA-Z0-9.-]+/.test(url.trim())) {
      await shell.openExternal(url.trim());
    }
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  startBackgroundWatchers();

  void (async () => {
    try {
      const status = await getSystemStatusSummary();
      await initSaasStore(status.hardwareBadge);
    } catch {
      // keep app responsive if init encounters transient delay
    }
  })();

  // Adia a criação do snapshot inicial em 3.5s para não competir com o primeiro render da UI
  setTimeout(() => {
    void ensureBaselineSnapshot().catch(() => {});
  }, 3500);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (backgroundWatchersInterval) clearInterval(backgroundWatchersInterval);
  stopTelemetryWorker();
  stopTimerHolder();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
