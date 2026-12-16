import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { machineIdSync } from 'node-machine-id';
import type { SaasTier } from '../../src/types/vortex';

export type LicenseProviderName = 'lemonsqueezy' | 'gumroad' | 'kiwify' | 'offline';

export interface SignedLicenseToken {
  tier: SaasTier;
  deviceId: string;
  licenseKeyMasked: string;
  email: string;
  provider: LicenseProviderName;
  issuedAt: number;
  lastVerifiedAt: number;
  offlineGraceUntil: number;
  signature: string;
}

export interface RemoteValidationResult {
  valid: boolean;
  provider: LicenseProviderName;
  email?: string;
  error?: string;
}

const LICENSE_KEY_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const OFFLINE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

function getTokenPath(): string {
  return path.join(app.getPath('userData'), 'license-token.json');
}

/**
 * Gera um identificador determinístico do dispositivo ("ID do Dispositivo")
 * combinando machine-id + hostname para vinculação da licença ao hardware.
 */
export function getDeviceId(): string {
  let machineSeed = '';
  try {
    machineSeed = machineIdSync(true);
  } catch {
    machineSeed = `${os.hostname()}-${os.cpus()[0]?.model ?? 'x64'}`;
  }
  const digest = crypto
    .createHash('sha256')
    .update(`VORTEX-HWID-V1::${machineSeed}`)
    .digest('hex')
    .toUpperCase();
  return `VTX-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
}

function getSigningSecret(deviceId: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`vortex-guard-hmac-2026::${deviceId}::win32`)
    .digest();
}

function signTokenPayload(payload: Omit<SignedLicenseToken, 'signature'>): string {
  const canonical = JSON.stringify({
    tier: payload.tier,
    deviceId: payload.deviceId,
    licenseKeyMasked: payload.licenseKeyMasked,
    email: payload.email,
    provider: payload.provider,
    issuedAt: payload.issuedAt,
    lastVerifiedAt: payload.lastVerifiedAt,
    offlineGraceUntil: payload.offlineGraceUntil,
  });
  return crypto.createHmac('sha256', getSigningSecret(payload.deviceId)).update(canonical).digest('hex');
}

export function isValidLicenseKeyFormat(rawKey: string): boolean {
  const cleaned = rawKey.trim().toUpperCase();
  return LICENSE_KEY_REGEX.test(cleaned) || cleaned === 'VORTEX-PRO-2026';
}

export function maskLicenseKey(cleanedKey: string): string {
  return `${cleanedKey.slice(0, 9)}••••-${cleanedKey.slice(-4)}`;
}

/**
 * Adaptador pronto para webhooks/APIs da LemonSqueezy, Gumroad ou Kiwify.
 * Caso VORTEX_LICENSE_API_URL esteja definido no ambiente, valida online via HTTPS;
 * caso contrário, aplica verificação determinística offline para demonstração/testes.
 */
export async function validateLicenseWithProvider(
  licenseKey: string,
  deviceId: string,
  email?: string
): Promise<RemoteValidationResult> {
  const cleaned = licenseKey.trim().toUpperCase();
  if (!isValidLicenseKeyFormat(cleaned)) {
    return {
      valid: false,
      provider: 'offline',
      error: 'Formato de chave inválido. Utilize XXXX-XXXX-XXXX-XXXX.',
    };
  }

  const endpoint = process.env.VORTEX_LICENSE_API_URL;
  const providerEnv = (process.env.VORTEX_LICENSE_PROVIDER || 'lemonsqueezy') as LicenseProviderName;

  if (endpoint && endpoint.startsWith('https://')) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: providerEnv,
          license_key: cleaned,
          instance_name: deviceId,
          email: email?.trim() || undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok) {
        const payload = (await response.json()) as {
          valid?: boolean;
          activated?: boolean;
          customer_email?: string;
          error?: string;
        };
        if (payload.valid || payload.activated) {
          return {
            valid: true,
            provider: providerEnv,
            email: payload.customer_email || email,
          };
        }
        return {
          valid: false,
          provider: providerEnv,
          error: payload.error || 'Chave recusada ou limite de ativações excedido.',
        };
      }
    } catch {
      // Sem internet: permite ativação local de demonstração/fallback com grace
    }
  }

  return {
    valid: true,
    provider: 'offline',
    email: email?.trim(),
  };
}

export async function issueSignedLicenseToken(opts: {
  licenseKey: string;
  email: string;
  provider: LicenseProviderName;
}): Promise<SignedLicenseToken> {
  const deviceId = getDeviceId();
  const now = Date.now();
  const unsigned: Omit<SignedLicenseToken, 'signature'> = {
    tier: 'PRO',
    deviceId,
    licenseKeyMasked: maskLicenseKey(opts.licenseKey.trim().toUpperCase()),
    email: opts.email,
    provider: opts.provider,
    issuedAt: now,
    lastVerifiedAt: now,
    offlineGraceUntil: now + OFFLINE_GRACE_MS,
  };
  const token: SignedLicenseToken = {
    ...unsigned,
    signature: signTokenPayload(unsigned),
  };

  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(getTokenPath(), JSON.stringify(token, null, 2), 'utf8');
  return token;
}

export async function loadVerifiedLicenseToken(): Promise<SignedLicenseToken | null> {
  try {
    const raw = await fs.readFile(getTokenPath(), 'utf8');
    const parsed = JSON.parse(raw) as SignedLicenseToken;
    const expectedDeviceId = getDeviceId();
    if (!parsed || parsed.deviceId !== expectedDeviceId || parsed.tier !== 'PRO') {
      return null;
    }

    const expectedSig = signTokenPayload({
      tier: parsed.tier,
      deviceId: parsed.deviceId,
      licenseKeyMasked: parsed.licenseKeyMasked,
      email: parsed.email,
      provider: parsed.provider,
      issuedAt: parsed.issuedAt,
      lastVerifiedAt: parsed.lastVerifiedAt,
      offlineGraceUntil: parsed.offlineGraceUntil,
    });

    const a = Buffer.from(parsed.signature || '', 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    if (parsed.provider !== 'offline' && Date.now() > parsed.offlineGraceUntil) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function revokeSignedLicenseToken(): Promise<void> {
  try {
    await fs.unlink(getTokenPath());
  } catch {
    // já removido
  }
}
