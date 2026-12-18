const fs = require('node:fs');
const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

const KEEP_LOCALES = new Set(['pt-BR.pak', 'en-US.pak']);

/**
 * Hook afterPack do electron-builder:
 * 1. Remove pacotes de idioma nao utilizados e HTML de licencas do Chromium (~48 MB economizados).
 * 2. Grava Electron Fuses no binario para impedir depuracao, injecao NODE_OPTIONS e execucao fora do ASAR.
 */
exports.default = async function afterPack(context) {
  const appOutDir = context.appOutDir;

  // 1. Limpeza de locales excedentes (~38 MB no diretorio instalado)
  const localesDir = path.join(appOutDir, 'locales');
  if (fs.existsSync(localesDir)) {
    for (const file of fs.readdirSync(localesDir)) {
      if (!KEEP_LOCALES.has(file)) {
        fs.rmSync(path.join(localesDir, file), { force: true });
      }
    }
  }

  // Remove arquivo HTML extenso de licencas do Chromium (~8.75 MB)
  const chromiumLicenses = path.join(appOutDir, 'LICENSES.chromium.html');
  if (fs.existsSync(chromiumLicenses)) {
    fs.rmSync(chromiumLicenses, { force: true });
  }

  // 2. Aplicar Electron Fuses no executavel principal (Windows)
  if (context.electronPlatformName === 'win32') {
    const exeName = `${context.packager.appInfo.productFilename}.exe`;
    const exePath = path.join(appOutDir, exeName);

    if (fs.existsSync(exePath)) {
      await flipFuses(exePath, {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableCookieEncryption]: true,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
        [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
      });
      console.log('[VORTEX Security] Electron Fuses aplicados em:', exePath);
    }
  }
};
