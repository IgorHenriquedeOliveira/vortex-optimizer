const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', path.join(os.tmpdir(), `vortex-capture-${Date.now()}`));

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'media');
const ICON_OUT = path.join(ROOT, 'assets', 'brand', 'icon.png');
const LOGO_SVG = path.join(ROOT, 'assets', 'brand', 'logo-mark.svg');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function captureCdpPng(win, outPath, width, height, scale = 2) {
  const wc = win.webContents;
  if (scale > 1) {
    if (!wc.debugger.isAttached()) {
      wc.debugger.attach('1.3');
    }
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false,
    });
    await sleep(300);
    const { data } = await wc.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png',
    });
    await fs.writeFile(outPath, Buffer.from(data, 'base64'));
  } else {
    await sleep(250);
    const img = await wc.capturePage();
    await fs.writeFile(outPath, img.toPNG());
  }
}

function registerDemoTelemetryIpc() {
  const demoSnapshot = {
    timestamp: Date.now(),
    cpu: {
      brand: 'AMD Ryzen 7 7800X3D 8-Core',
      cores: 16,
      physicalCores: 8,
      loadPercent: 18,
      clockGhz: 4.95,
      baseClockGhz: 4.2,
      tempC: 58.4,
    },
    gpu: {
      name: 'NVIDIA GeForce RTX 4070 SUPER',
      vendor: 'NVIDIA',
      loadPercent: 12,
      vramUsedGb: 1.4,
      vramTotalGb: 12,
      tempC: 44,
      driverVersion: '566.36',
    },
    memory: {
      usedGb: 9.4,
      totalGb: 32,
      freeGb: 22.6,
      standbyGb: 1.15,
      usagePercent: 29,
      ramType: 'DDR5',
      ramSpeedMhz: 6000,
    },
    disk: {
      driveLetter: 'C:',
      usedGb: 312,
      totalGb: 1000,
      usagePercent: 31,
      ioMbps: 14.2,
      diskModel: 'Samsung SSD 990 PRO 1TB',
      interfaceType: 'NVME',
    },
    system: {
      timerResolutionMs: 0.5,
      minTimerMs: 15.63,
      maxTimerMs: 0.5,
      dpcHealth: 'OPTIMAL',
      activePowerPlan: 'Desempenho Máximo',
      activeProcessCount: 118,
      isAdmin: true,
      osBuild: 'Windows 11 Pro (24H2)',
      osName: 'Windows 11 Pro',
      osRelease: '24H2',
      uptimeFormatted: '4h 18min',
      monitorHz: 240,
      monitorRes: '1920x1080',
    },
  };

  ipcMain.handle('vortex:window-control', () => {});
  ipcMain.handle('vortex:window-is-maximized', () => false);
  ipcMain.handle('vortex:system-status', () => ({
    isAdmin: true,
    osBuild: 'Windows 11 Pro (24H2)',
    hardwareBadge: 'Ryzen 7 7800X3D • RTX 4070 SUPER',
  }));
  ipcMain.handle('vortex:request-elevation', () => ({ ok: true }));
  ipcMain.handle('vortex:telemetry-snapshot', () => ({ ...demoSnapshot, timestamp: Date.now() }));
  ipcMain.handle('vortex:boost-state', () => ({
    engaged: true,
    engagedAt: Date.now() - 120000,
    suspendedServices: ['DiagTrack', 'WSearch'],
    standbyFreedMb: 1840,
    previousPowerPlanGuid: '381b4222-f694-41f0-9685-ff5bb260df2e',
    activeAutoDetectedGame: 'Counter-Strike 2',
    estimatedFpsGainPercent: 12,
    estimatedLow1PercentGain: 21,
  }));
  ipcMain.handle('vortex:auto-games-list', () => [
    {
      id: 'cs2',
      name: 'Counter-Strike 2',
      exeName: 'cs2.exe',
      exePath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe',
      enabled: true,
      lastTriggeredAt: Date.now(),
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
  ipcMain.handle('vortex:tweaks-list', () =>
    TWEAK_DEFINITIONS.map((d) => ({
      ...d,
      enabled: enabledDefaults.has(d.id),
      supported: true,
      currentValueLabel: enabledDefaults.has(d.id) ? 'Otimizado' : 'Padrão',
    }))
  );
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

app.whenReady().then(async () => {
  await fs.mkdir(OUT_DIR, { recursive: true });
  registerDemoTelemetryIpc();

  // 1. Renderiza assets/brand/logo-mark.svg para assets/brand/icon.png (512x512)
  console.log('[Capture] Rendering icon.png...');
  const iconWin = new BrowserWindow({
    width: 512,
    height: 512,
    show: true,
    frame: false,
    transparent: true,
  });
  const svgContent = await fs.readFile(LOGO_SVG, 'utf8');
  await iconWin.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(
      `<html><body style="margin:0;background:transparent;overflow:hidden;">${svgContent}</body></html>`
    )}`
  );
  await captureCdpPng(iconWin, ICON_OUT, 512, 512, 1);
  iconWin.close();
  console.log('[Capture] Saved icon.png');

  // 2. Captura telas do app construído em 1440x900 @ 2x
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
  await sleep(2200);

  const targets = [
    { label: 'Painel', file: 'dashboard.png' },
    { label: 'Otimizações', file: 'optimizer.png' },
    { label: 'Input Lag & Rede', file: 'input-lag.png' },
    { label: 'Limpeza & Boot', file: 'cleaner.png' },
    { label: 'Raio-X & Testes', file: 'benchmark.png' },
  ];

  for (const t of targets) {
    console.log('[Capture] Navigating to:', t.label);
    await win.webContents.executeJavaScript(`
      (() => {
        const btns = Array.from(document.querySelectorAll('aside button'));
        const target = btns.find(b => b.textContent && b.textContent.includes(${JSON.stringify(t.label)}));
        if (target) target.click();
      })();
    `);
    await sleep(600);
    await captureCdpPng(win, path.join(OUT_DIR, t.file), 1440, 900, 2);
    console.log('[Capture] Saved:', t.file);
  }

  win.close();
  app.quit();
});
