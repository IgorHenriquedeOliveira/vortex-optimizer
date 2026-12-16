import type { CommandResult, SaasState, SaasTier } from '../types/vortex';

export const PRO_CHECKOUT_URL =
  'https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest';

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
  const cleaned = key.trim().toUpperCase();
  return LICENSE_KEY_PATTERN.test(cleaned) || cleaned === 'VORTEX-PRO-2026';
}

export async function activateLicenseKey(
  licenseKey: string,
  email?: string
): Promise<CommandResult<SaasState>> {
  const cleaned = licenseKey.trim().toUpperCase();
  if (!validateLicenseFormat(cleaned)) {
    return {
      ok: false,
      error: 'Formato de chave inválido. Utilize XXXX-XXXX-XXXX-XXXX (ex.: VRTX-9400-COMP-2026).',
    };
  }
  return window.vortexAPI.activateProLicense(cleaned, email);
}

export async function simulateLicenseTier(tier: SaasTier): Promise<SaasState> {
  return window.vortexAPI.simulateTierPreview(tier);
}

export function openExternalCheckout(): void {
  if (typeof window.vortexAPI?.openExternalUrl === 'function') {
    void window.vortexAPI.openExternalUrl(PRO_CHECKOUT_URL);
    return;
  }
  window.open(PRO_CHECKOUT_URL, '_blank', 'noopener,noreferrer');
}
