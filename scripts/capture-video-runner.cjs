const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', path.join(os.tmpdir(), `vortex-video-user-${Date.now()}`));

const ROOT = path.resolve(__dirname, '..');
const FRAMES_DIR = process.env.VORTEX_FRAMES_DIR || path.join(os.tmpdir(), 'vortex-video-frames');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function registerDemoVideoIpc() {
  let boostEngaged = false;
  let tick = 0;

  const { TWEAK_DEFINITIONS } = require(path.join(ROOT, 'dist-electron', 'services', 'optimizer.js'));
  const enabledDefaults = new Set([
    'ultimate_power_plan',
    'disable_core_parking',
    'win32_priority_separation',
    'power_throttling_off',
    'mmcss_gaming_priority',
    'game_mode_hags',
    'disable_mpo',
    'windowed_games_flip',
    'disable_gamebar_dvr',
    'auto_standby_purge',
    'ntfs_last_access',
    'disable_sysmain',
    'remove_menu_delay',
    'disable_dwm_transparency',
    'disable_chromium_throttling',
    'global_timer_win11',
    'usb_selective_suspend',
    'bcdedit_clean_hpet',
    'timer_resolution_05ms',
    'disable_mouse_accel',
  ]);

  ipcMain.handle('vortex:window-control', () => {});
  ipcMain.handle('vortex:window-is-maximized', () => false);
  ipcMain.handle('vortex:system-status', () => ({
    isAdmin: true,
    osBuild: 'Windows 11 Pro (24H2)',
    hardwareBadge: 'Ryzen 7 7800X3D • RTX 4070 SUPER',
  }));
  ipcMain.handle('vortex:request-elevation', () => ({ ok: true }));

  ipcMain.handle('vortex:telemetry-snapshot', () => {
    tick += 1;
    const wave = Math.sin(tick * 0.7);
    const wave2 = Math.cos(tick * 0.9);
    const cpuBase = boostEngaged ? 14 : 26;
    const gpuBase = boostEngaged ? 11 : 19;
    const ramUsed = boostEngaged ? 8.1 : 10.6;
    const standbyGb = boostEngaged ? 0.35 : 2.18;

    return {
      timestamp: Date.now(),
      cpu: {
        brand: 'AMD Ryzen 7 7800X3D 8-Core',
        cores: 16,
        physicalCores: 8,
        loadPercent: Math.round(cpuBase + wave * 3),
        clockGhz: Number((boostEngaged ? 5.02 + wave * 0.03 : 4.65 + wave * 0.08).toFixed(2)),
        baseClockGhz: 4.2,
        tempC: Number((56.2 + wave * 1.1).toFixed(1)),
      },
      gpu: {
        name: 'NVIDIA GeForce RTX 4070 SUPER',
        vendor: 'NVIDIA',
        loadPercent: Math.round(gpuBase + wave2 * 2),
        vramUsedGb: 1.4,
        vramTotalGb: 12,
        tempC: Math.round(43 + wave2),
        driverVersion: '566.36',
      },
      memory: {
        usedGb: Number((ramUsed + wave * 0.1).toFixed(1)),
        totalGb: 32,
        freeGb: Number((32 - ramUsed).toFixed(1)),
        standbyGb,
        usagePercent: Math.round(((ramUsed + wave * 0.1) / 32) * 100),
        ramType: 'DDR5',
        ramSpeedMhz: 6000,
      },
      disk: {
        driveLetter: 'C:',
        usedGb: 312,
        totalGb: 1000,
        usagePercent: 31,
        ioMbps: Number((12.4 + Math.abs(wave2) * 6.5).toFixed(1)),
        diskModel: 'Samsung SSD 990 PRO 1TB',
        interfaceType: 'NVME',
      },
      system: {
        timerResolutionMs: boostEngaged ? 0.5 : 1.0,
        minTimerMs: 15.63,
        maxTimerMs: 0.5,
        dpcHealth: boostEngaged ? 'OPTIMAL' : 'ELEVATED',
        activePowerPlan: boostEngaged ? 'Desempenho Máximo' : 'Equilibrado',
        activeProcessCount: boostEngaged ? 112 : 148,
        isAdmin: true,
        osBuild: 'Windows 11 Pro (24H2)',
        osName: 'Windows 11 Pro',
        osRelease: '24H2',
        uptimeFormatted: '4h 18min',
        monitorHz: 240,
        monitorRes: '1920x1080',
      },
    };
  });

  const getBoostState = () => ({
    engaged: boostEngaged,
    engagedAt: boostEngaged ? Date.now() - 4000 : null,
    suspendedServices: boostEngaged ? ['DiagTrack', 'WSearch', 'MapsBroker'] : [],
    standbyFreedMb: boostEngaged ? 1840 : 0,
    previousPowerPlanGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
    activeAutoDetectedGame: boostEngaged ? 'Counter-Strike 2' : null,
    estimatedFpsGainPercent: 12,
    estimatedLow1PercentGain: 21,
  });

  ipcMain.handle('vortex:boost-state', () => getBoostState());
  ipcMain.handle('vortex:boost-toggle', (_ev, engage) => {
    boostEngaged = typeof engage === 'boolean' ? engage : !boostEngaged;
    return { ok: true, data: getBoostState() };
  });

  ipcMain.handle('vortex:auto-games-list', () => [
    {
      id: 'cs2',
      name: 'Counter-Strike 2',
      exeName: 'cs2.exe',
      exePath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe',
      enabled: true,
      lastTriggeredAt: boostEngaged ? Date.now() : null,
    },
    {
      id: 'val',
      name: 'VALORANT',
      exeName: 'VALORANT-Win64-Shipping.exe',
      exePath: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe',
      enabled: true,
      lastTriggeredAt: null,
    },
  ]);

  ipcMain.handle('vortex:tweaks-list', () =>
    TWEAK_DEFINITIONS.map((d) => ({
      ...d,
      enabled: enabledDefaults.has(d.id),
      supported: true,
      currentValueLabel: enabledDefaults.has(d.id) ? 'Otimizado' : 'Padrão',
    }))
  );
  ipcMain.handle('vortex:tweaks-apply', (_ev, id, enable) => {
    if (enable) enabledDefaults.add(id);
    else enabledDefaults.delete(id);
    return {
      ok: true,
      data: TWEAK_DEFINITIONS.map((d) => ({
        ...d,
        enabled: enabledDefaults.has(d.id),
        supported: true,
        currentValueLabel: enabledDefaults.has(d.id) ? 'Otimizado' : 'Padrão',
      })),
    };
  });
  ipcMain.handle('vortex:tweaks-history', () => []);
  ipcMain.handle('vortex:msi-list', () => [
    {
      name: 'NVIDIA GeForce RTX 4070 SUPER',
      pnpDeviceId: 'PCI\\VEN_10DE&DEV_2783&SUBSYS_4070',
      msiSupported: true,
      interruptLimit: 16,
      deviceType: 'GPU',
    },
    {
      name: 'AMD USB 3.10 eXtensible Host Controller',
      pnpDeviceId: 'PCI\\VEN_1022&DEV_149C&SUBSYS_XHCI',
      msiSupported: true,
      interruptLimit: 8,
      deviceType: 'USB_XHCI',
    },
  ]);
  ipcMain.handle('vortex:dns-benchmark', () => [
    { id: 'cloudflare', name: 'Cloudflare', primary: '1.1.1.1', secondary: '1.0.0.1', pingMs: 9, status: 'OK', active: true },
    { id: 'google', name: 'Google Public DNS', primary: '8.8.8.8', secondary: '8.8.4.4', pingMs: 14, status: 'OK', active: false },
    { id: 'quad9', name: 'Quad9', primary: '9.9.9.9', secondary: '149.112.112.112', pingMs: 22, status: 'OK', active: false },
  ]);
  ipcMain.handle('vortex:net-adapters', () => [
    {
      interfaceGuid: '{A4B2E100-7F41-4A12-B100-001122334455}',
      description: 'Realtek Gaming 2.5GbE Family Controller',
      ipAddress: '192.168.1.42',
      nagleDisabled: true,
    },
  ]);
  ipcMain.handle('vortex:cleaner-scan', () => [
    {
      id: 'gpu_shaders',
      title: 'Shader Cache da GPU',
      subtitle: 'NVIDIA DXCache/GLCache, AMD DxCache e DirectX D3DSCache',
      proOnly: true,
      reclaimableBytes: 914358272,
      fileCount: 312,
      paths: [
        { label: 'NVIDIA DXCache', path: 'AppData\\Local\\NVIDIA\\DXCache', bytes: 642120000, files: 194 },
        { label: 'DirectX Shader Cache', path: 'AppData\\Local\\D3DSCache', bytes: 272238272, files: 118 },
      ],
    },
    {
      id: 'os_temp',
      title: 'Temporários do Windows & Lixeira',
      subtitle: '%TEMP%, Windows Temp, Prefetch, Otimização de Entrega e Lixeira',
      reclaimableBytes: 1245184000,
      fileCount: 1840,
      paths: [
        { label: 'Temporários (%TEMP%)', path: 'AppData\\Local\\Temp', bytes: 890000000, files: 1420 },
        { label: 'Lixeira do Windows', path: 'Shell:\\RecycleBin', bytes: 355184000, files: 420 },
      ],
    },
    {
      id: 'launcher_caches',
      title: 'Cache de Launchers',
      subtitle: 'Cache web Steam, Epic Games, logs Riot Client e Battle.net',
      reclaimableBytes: 512000000,
      fileCount: 4120,
      paths: [
        { label: 'Steam WebHelper Cache', path: 'AppData\\Local\\Steam\\htmlcache', bytes: 512000000, files: 4120 },
      ],
    },
  ]);
  ipcMain.handle('vortex:startup-list', () => []);
  ipcMain.handle('vortex:cs2-autoexec-gen', () => ({
    cfgContent: 'fps_max 400\nengine_low_latency_sleep_after_client_tick true\nrate 786432\nhost_writeconfig',
    launchOptions: '-novid -nojoy +exec autoexec.cfg',
  }));
  ipcMain.handle('vortex:safety-list', () => [
    {
      id: 'snap-demo',
      createdAt: Date.now() - 3600000,
      label: 'Snapshot Inicial do Sistema',
      regFiles: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
      restorePointTriggered: true,
      restorePointMessage: 'Ponto de Restauração do Windows criado com sucesso.',
      totalSizeBytes: 248000,
    },
  ]);
  ipcMain.handle('vortex:saas-state', () => ({
    tier: 'PRO',
    userEmail: 'operador@vortex.gg',
    licenseKeyMasked: 'VRTX-9400••••-2026',
    machineFingerprint: '7800X3D-4070S-990P',
    hardwareProfileBadge: 'Ryzen 7 7800X3D • RTX 4070 SUPER',
    lastCloudSyncAt: Date.now(),
    cloudSyncEnabled: true,
    autoStandbyPurgeEnabled: true,
    autoStandbyThresholdPercent: 15,
    devPreviewSimulated: false,
  }));
  ipcMain.handle('vortex:profiles-list', () => []);
  ipcMain.handle('vortex:bench-list', () => [
    {
      id: 'b-post',
      timestamp: Date.now() - 60000,
      label: 'Pós-Boost',
      durationSec: 30,
      avgFps: 242,
      low1PercentFps: 196,
      frameTimeAvgMs: 4.13,
      frameTimeP99Ms: 5.1,
      cpuOpsPerSec: 1850000,
      boostEngaged: true,
    },
    {
      id: 'b-base',
      timestamp: Date.now() - 180000,
      label: 'Baseline',
      durationSec: 30,
      avgFps: 214,
      low1PercentFps: 148,
      frameTimeAvgMs: 4.67,
      frameTimeP99Ms: 6.75,
      cpuOpsPerSec: 1620000,
      boostEngaged: false,
    },
  ]);
  ipcMain.handle('vortex:bottleneck-scan', () => [
    {
      id: 'bn-timer',
      title: 'Resolução do Timer do Kernel',
      category: 'KERNEL',
      impactLevel: 'ALTO',
      status: 'OPTIMAL',
      currentReading: '0.50 ms',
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
      status: 'BOTTLENECK',
      currentReading: 'VBS Ativo',
      recommendedTarget: 'VBS Desativado (+5% a +15% 1% Low)',
      impactSummary: 'Hypervisor ativo reduz desempenho de CPU em jogos competitivos.',
      proOnly: false,
      targetModule: 'optimizer',
    },
    {
      id: 'bn-nagle',
      title: 'Agrupamento de Pacotes TCP (Nagle)',
      category: 'NETWORK',
      impactLevel: 'MÉDIO',
      status: 'OPTIMAL',
      currentReading: 'TCPNoDelay Ativo',
      recommendedTarget: 'TCPNoDelay = 1',
      impactSummary: 'Despacha pacotes de jogo imediatamente sem espera artificial de ACK.',
      proOnly: true,
      targetModule: 'inputlag',
    },
  ]);
}

async function clickSidebar(win, label) {
  await win.webContents.executeJavaScript(`
    (() => {
      const btns = Array.from(document.querySelectorAll('aside button'));
      const target = btns.find(b => b.textContent && b.textContent.includes(${JSON.stringify(label)}));
      if (target) target.click();
    })();
  `);
}

async function clickButtonText(win, textMatch) {
  await win.webContents.executeJavaScript(`
    (() => {
      const btns = Array.from(document.querySelectorAll('main button'));
      const target = btns.find(b => b.textContent && b.textContent.includes(${JSON.stringify(textMatch)}));
      if (target) target.click();
    })();
  `);
}

app.whenReady().then(async () => {
  await fs.rm(FRAMES_DIR, { recursive: true, force: true });
  await fs.mkdir(FRAMES_DIR, { recursive: true });
  registerDemoVideoIpc();

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: true,
    frame: false,
    backgroundColor: '#0B0B0C',
    webPreferences: {
      preload: path.join(ROOT, 'dist-electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  await win.loadFile(path.join(ROOT, 'dist', 'index.html'));
  await sleep(1800);

  let frameIndex = 0;
  const wc = win.webContents;

  async function captureFrames(count, delayMs = 110) {
    for (let i = 0; i < count; i++) {
      frameIndex += 1;
      const img = await wc.capturePage();
      const name = `frame-${String(frameIndex).padStart(4, '0')}.png`;
      await fs.writeFile(path.join(FRAMES_DIR, name), img.toPNG());
      await sleep(delayMs);
    }
  }

  // 1. Painel: estado baseline -> acionar Turbo Boost
  console.log('[Video] Cena 1: Painel & Turbo Boost...');
  await captureFrames(10, 120);
  await clickButtonText(win, 'Ativar Modo Jogo');
  await sleep(300);
  await captureFrames(18, 120);

  // 2. Otimizações: Universal -> Windows 11 & USB/BCD
  console.log('[Video] Cena 2: Otimizações de Kernel...');
  await clickSidebar(win, 'Otimizações');
  await sleep(350);
  await captureFrames(12, 110);
  await clickButtonText(win, 'Windows 11');
  await sleep(250);
  await captureFrames(10, 110);

  // 3. Input Lag & Rede: Timer 0.5ms, MSI Mode, DNS Ping
  console.log('[Video] Cena 3: Input Lag & Rede...');
  await clickSidebar(win, 'Input Lag & Rede');
  await sleep(350);
  await captureFrames(16, 110);

  // 4. Limpeza & Boot: Shader Cache da GPU
  console.log('[Video] Cena 4: Limpeza Profunda...');
  await clickSidebar(win, 'Limpeza & Boot');
  await sleep(350);
  await captureFrames(14, 110);

  // 5. Raio-X & Testes: Polling Rate interativo + Antes vs Depois
  console.log('[Video] Cena 5: Raio-X & Polling Rate...');
  await clickSidebar(win, 'Raio-X & Testes');
  await sleep(350);
  await captureFrames(8, 100);

  // Simula movimento de mouse dentro da arena de Polling Rate (.arena-grid)
  const arenaRect = await win.webContents.executeJavaScript(`
    (() => {
      const el = document.querySelector('.arena-grid');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })();
  `);

  if (arenaRect && arenaRect.width > 50) {
    for (let step = 0; step < 16; step++) {
      for (let sub = 0; sub < 5; sub++) {
        const t = (step * 5 + sub) * 0.25;
        const x = Math.round(arenaRect.left + arenaRect.width * 0.5 + Math.cos(t) * arenaRect.width * 0.34);
        const y = Math.round(arenaRect.top + arenaRect.height * 0.5 + Math.sin(t * 1.4) * arenaRect.height * 0.3);
        wc.sendInputEvent({ type: 'mouseMove', x, y });
        await sleep(4);
      }
      await captureFrames(1, 60);
    }
  } else {
    await captureFrames(12, 100);
  }

  console.log(`[Video] Captured ${frameIndex} frames into ${FRAMES_DIR}`);
  win.close();
  app.quit();
});
