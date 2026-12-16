import type { CommandResult, SaasState } from '../types/vortex';

export const DEFAULT_CHECKOUT_URL =
  'https://github.com/IgorHenriquedeOliveira/vortex-optimizer#vers%C3%A3o-gratuita-vs-vers%C3%A3o-pro';

export const LICENSE_KEY_PATTERN = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function normalizeLicenseKey(raw: string): string {
  const alnum = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  const parts: string[] = [];
  for (let i = 0; i < alnum.length; i += 4) {
    parts.push(alnum.slice(i, i + 4));
  }
  return parts.join('-');
}

export function validateLicenseFormat(key: string): boolean {
  return LICENSE_KEY_PATTERN.test(key.trim().toUpperCase());
}

export async function activateLicenseKey(
  licenseKey: string,
  email: string
): Promise<CommandResult<SaasState>> {
  const cleaned = licenseKey.trim().toUpperCase();
  if (!validateLicenseFormat(cleaned)) {
    return {
      ok: false,
      error: 'Formato de chave inválido. Utilize XXXX-XXXX-XXXX-XXXX.',
    };
  }
  return window.vortexAPI.activateProLicense(cleaned, email.trim());
}

export async function openExternalCheckout(): Promise<void> {
  let targetUrl = DEFAULT_CHECKOUT_URL;
  try {
    if (typeof window.vortexAPI?.getCheckoutUrl === 'function') {
      const configured = await window.vortexAPI.getCheckoutUrl();
      if (configured && configured.startsWith('https://')) {
        targetUrl = configured;
      }
    }
  } catch {
    // usa fallback padrão
  }

  if (typeof window.vortexAPI?.openExternalUrl === 'function') {
    await window.vortexAPI.openExternalUrl(targetUrl);
    return;
  }
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}
