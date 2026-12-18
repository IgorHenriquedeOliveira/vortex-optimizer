import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { machineIdSync } from 'node-machine-id';
import { SAAS_CONFIG } from '../saasConfig';
import type { OptimizationProfile, SaasTier } from '../../src/types/vortex';

export type LicenseProviderName = 'supabase' | 'lemonsqueezy' | 'gumroad' | 'kiwify' | 'hotmart' | 'stripe';

export interface SignedLicenseToken {
  tier: SaasTier;
  deviceId: string;
  licenseHash: string;
  licenseKeyMasked: string;
  email: string;
  provider: LicenseProviderName;
  issuedAt: number;
  lastVerifiedAt: number;
  offlineGraceUntil: number;
  signature: string;
}

export interface ServerValidationResult {
  valid: boolean;
  revoked?: boolean;
  provider: LicenseProviderName;
  email?: string;
  signedToken?: SignedLicenseToken;
  error?: string;
}

const LICENSE_KEY_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function getTokenPath(): string {
  return path.join(app.getPath('userData'), 'license-token.json');
}

/**
 * Gera um identificador determinístico do dispositivo ("ID do Dispositivo")
 * combinando machine-id + dados de hardware com hash SHA-256.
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
    .update(`VORTEX-HWID-V2::${machineSeed}`)
    .digest('hex')
    .toUpperCase();
  return `VTX-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
}

function hashLicenseKey(cleanedKey: string): string {
  return crypto.createHash('sha256').update(`VORTEX-KEY::${cleanedKey}`).digest('hex');
}

function canonicalTokenMessage(payload: Omit<SignedLicenseToken, 'signature'>): Buffer {
  return Buffer.from(
    JSON.stringify({
      tier: payload.tier,
      deviceId: payload.deviceId,
      licenseHash: payload.licenseHash,
      licenseKeyMasked: payload.licenseKeyMasked,
      email: payload.email,
      provider: payload.provider,
      issuedAt: payload.issuedAt,
      lastVerifiedAt: payload.lastVerifiedAt,
      offlineGraceUntil: payload.offlineGraceUntil,
    }),
    'utf8'
  );
}

/**
 * Verifica criptograficamente a assinatura Ed25519 emitida pela Edge Function usando
 * exclusivamente a chave pública embarcada (nenhuma chave privada existe no cliente).
 */
export function verifyEd25519TokenSignature(token: SignedLicenseToken): boolean {
  try {
    if (!token || !token.signature || !/^[0-9a-f]{128}$/i.test(token.signature)) {
      return false;
    }
    const pubKey = crypto.createPublicKey(SAAS_CONFIG.licensePublicKeyPem);
    const message = canonicalTokenMessage({
      tier: token.tier,
      deviceId: token.deviceId,
      licenseHash: token.licenseHash,
      licenseKeyMasked: token.licenseKeyMasked,
      email: token.email,
      provider: token.provider,
      issuedAt: token.issuedAt,
      lastVerifiedAt: token.lastVerifiedAt,
      offlineGraceUntil: token.offlineGraceUntil,
    });
    const sigBuf = Buffer.from(token.signature, 'hex');
    return crypto.verify(null, message, pubKey, sigBuf);
  } catch {
    return false;
  }
}

export function isValidLicenseKeyFormat(rawKey: string): boolean {
  return LICENSE_KEY_REGEX.test(rawKey.trim().toUpperCase());
}

export function maskLicenseKey(cleanedKey: string): string {
  return `${cleanedKey.slice(0, 9)}••••-${cleanedKey.slice(-4)}`;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (SAAS_CONFIG.supabaseAnonKey) {
    headers.Authorization = `Bearer ${SAAS_CONFIG.supabaseAnonKey}`;
    headers.apikey = SAAS_CONFIG.supabaseAnonKey;
  }
  return headers;
}

/**
 * Valida e ativa uma chave PRO diretamente contra o servidor SaaS (Supabase Edge Function).
 * Aceita somente tokens assinados pelo servidor em Ed25519 vinculados a este Device ID.
 */
export async function activateLicenseOnServer(opts: {
  licenseKey: string;
  deviceId: string;
  hardwareBadge: string;
  email: string;
}): Promise<ServerValidationResult> {
  const cleaned = opts.licenseKey.trim().toUpperCase();
  if (!isValidLicenseKeyFormat(cleaned)) {
    return {
      valid: false,
      provider: 'supabase',
      error: 'Formato de chave inválido. Utilize XXXX-XXXX-XXXX-XXXX.',
    };
  }

  const endpoint = SAAS_CONFIG.licenseApiUrl;
  if (!endpoint || !endpoint.startsWith('https://')) {
    return {
      valid: false,
      provider: 'supabase',
      error:
        'Servidor de licenciamento SaaS não configurado (defina VORTEX_LICENSE_API_URL antes da compilação comercial).',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        action: 'activate',
        license_key: cleaned,
        license_hash: hashLicenseKey(cleaned),
        device_id: opts.deviceId,
        hardware_badge: opts.hardwareBadge,
        email: opts.email.trim(),
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const payload = (await response.json().catch(() => ({}))) as {
      valid?: boolean;
      provider?: LicenseProviderName;
      customer_email?: string;
      signedToken?: SignedLicenseToken;
      error?: string;
    };

    if (!response.ok || !payload.valid || !payload.signedToken) {
      return {
        valid: false,
        provider: payload.provider ?? 'supabase',
        error: payload.error || 'Chave inválida, revogada ou limite de dispositivos atingido.',
      };
    }

    if (
      payload.signedToken.deviceId !== opts.deviceId ||
      !verifyEd25519TokenSignature(payload.signedToken)
    ) {
      return {
        valid: false,
        provider: 'supabase',
        error: 'Assinatura criptográfica do servidor inválida para este dispositivo.',
      };
    }

    return {
      valid: true,
      provider: payload.provider ?? 'supabase',
      email: payload.customer_email || opts.email.trim(),
      signedToken: payload.signedToken,
    };
  } catch {
    return {
      valid: false,
      provider: 'supabase',
      error: 'Sem conexão com o servidor de licenças. Conecte-se à internet para ativar.',
    };
  }
}

/**
 * Revalida silenciosamente um token local já ativo com o servidor (heartbeat).
 * Revoga o acesso imediatamente caso o servidor retorne status revogado/expirado.
 */
export async function revalidateLicenseOnServer(token: SignedLicenseToken): Promise<{
  status: 'valid' | 'revoked' | 'offline';
  refreshedToken?: SignedLicenseToken;
}> {
  const endpoint = SAAS_CONFIG.licenseApiUrl;
  if (!endpoint || !endpoint.startsWith('https://')) {
    return { status: 'offline' };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        action: 'verify',
        license_hash: token.licenseHash,
        device_id: token.deviceId,
        email: token.email,
        issued_at: token.issuedAt,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const payload = (await response.json().catch(() => ({}))) as {
      valid?: boolean;
      revoked?: boolean;
      signedToken?: SignedLicenseToken;
    };

    if (response.status === 401 || response.status === 403 || payload.revoked || payload.valid === false) {
      await revokeLocalLicenseToken();
      return { status: 'revoked' };
    }

    if (
      response.ok &&
      payload.valid &&
      payload.signedToken &&
      payload.signedToken.deviceId === getDeviceId() &&
      verifyEd25519TokenSignature(payload.signedToken)
    ) {
      await saveVerifiedLicenseToken(payload.signedToken);
      return { status: 'valid', refreshedToken: payload.signedToken };
    }

    return { status: 'offline' };
  } catch {
    return { status: 'offline' };
  }
}

export async function deactivateLicenseOnServer(token: SignedLicenseToken | null): Promise<void> {
  const endpoint = SAAS_CONFIG.licenseApiUrl;
  if (token && endpoint && endpoint.startsWith('https://')) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      await fetch(endpoint, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          action: 'deactivate',
          license_hash: token.licenseHash,
          device_id: token.deviceId,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
    } catch {
      // prossegue removendo localmente caso offline
    }
  }
  await revokeLocalLicenseToken();
}

export async function syncProfilesToSaasServer(
  token: SignedLicenseToken,
  profiles: OptimizationProfile[]
): Promise<{ ok: boolean; error?: string }> {
  const endpoint = SAAS_CONFIG.licenseApiUrl;
  if (!endpoint || !endpoint.startsWith('https://')) {
    return { ok: false, error: 'Endpoint de sincronização em nuvem não configurado.' };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        action: 'sync-profiles',
        license_hash: token.licenseHash,
        device_id: token.deviceId,
        profiles,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) {
      return { ok: false, error: 'Falha ao sincronizar perfis com o servidor.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Sem conexão para sincronizar perfis na nuvem.' };
  }
}

export async function saveVerifiedLicenseToken(token: SignedLicenseToken): Promise<SignedLicenseToken> {
  const expectedDeviceId = getDeviceId();
  if (token.deviceId !== expectedDeviceId || !verifyEd25519TokenSignature(token)) {
    throw new Error('Token de licença não passou na verificação Ed25519.');
  }
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(getTokenPath(), JSON.stringify(token, null, 2), 'utf8');
  return token;
}

export async function loadVerifiedLicenseToken(): Promise<SignedLicenseToken | null> {
  try {
    const raw = await fs.readFile(getTokenPath(), 'utf8');
    const parsed = JSON.parse(raw) as SignedLicenseToken;
    const expectedDeviceId = getDeviceId();
    if (!parsed || parsed.deviceId !== expectedDeviceId || parsed.tier !== 'PRO' || !parsed.licenseHash) {
      return null;
    }
    if (!verifyEd25519TokenSignature(parsed)) {
      return null;
    }
    if (Date.now() > parsed.offlineGraceUntil) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function revokeLocalLicenseToken(): Promise<void> {
  try {
    await fs.unlink(getTokenPath());
  } catch {
    // já removido
  }
}
