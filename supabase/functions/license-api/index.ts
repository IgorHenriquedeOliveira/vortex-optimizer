// Supabase Edge Function: license-api
// Ativação, revalidação com assinatura assimétrica Ed25519, proteção anti-brute-force e cloud sync.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const OFFLINE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function maskKey(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (cleaned.length < 14) return 'VRTX-••••-••••-••••';
  return `${cleaned.slice(0, 9)}••••-${cleaned.slice(-4)}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signPayloadEd25519(
  supabase: ReturnType<typeof createClient>,
  payload: Record<string, unknown>
): Promise<string> {
  let privB64 = (Deno.env.get('VORTEX_ED25519_PRIVATE_KEY') ?? '').trim();
  if (!privB64) {
    const { data, error } = await supabase
      .rpc('_internal_get_signing_key', { p_id: 'ed25519-v1' })
      .maybeSingle();
    if (error || !data?.private_key_pkcs8_b64) {
      throw new Error('Chave privada Ed25519 indisponível no servidor.');
    }
    privB64 = String(data.private_key_pkcs8_b64).trim();
  }

  const key = await crypto.subtle.importKey(
    'pkcs8',
    base64ToBytes(privB64),
    { name: 'Ed25519' },
    false,
    ['sign']
  );

  const canonical = JSON.stringify({
    tier: payload.tier,
    deviceId: payload.deviceId,
    licenseHash: payload.licenseHash,
    licenseKeyMasked: payload.licenseKeyMasked,
    email: payload.email,
    provider: payload.provider,
    issuedAt: payload.issuedAt,
    lastVerifiedAt: payload.lastVerifiedAt,
    offlineGraceUntil: payload.offlineGraceUntil,
  });

  const sig = await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(canonical));
  return bytesToHex(new Uint8Array(sig));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ valid: false, error: 'Método não permitido.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return json({ valid: false, error: 'Servidor SaaS mal configurado.' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  let body: {
    action?: string;
    license_key?: string;
    license_hash?: string;
    device_id?: string;
    hardware_badge?: string;
    email?: string;
    issued_at?: number;
    profiles?: unknown[];
  };

  try {
    body = await req.json();
  } catch {
    return json({ valid: false, error: 'JSON inválido.' }, 400);
  }

  const action = body.action ?? 'activate';
  const deviceId = (body.device_id ?? '').trim();
  const licenseHash = (body.license_hash ?? '').trim();

  if (!deviceId || !licenseHash) {
    return json({ valid: false, error: 'device_id e license_hash são obrigatórios.' }, 400);
  }

  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip') ||
    deviceId;
  const rateBucket = `lic:${clientIp.slice(0, 48)}`;

  const { data: license, error: licErr } = await supabase
    .from('licenses')
    .select('*')
    .eq('license_hash', licenseHash)
    .maybeSingle();

  if (licErr || !license) {
    const { data: rl } = await supabase
      .rpc('_internal_check_rate_limit', {
        p_bucket: rateBucket,
        p_max_attempts: 10,
        p_window_seconds: 900,
        p_lock_seconds: 900,
      })
      .maybeSingle();
    if (rl && rl.allowed === false) {
      return json(
        {
          valid: false,
          error: `Muitas tentativas inválidas. Aguarde ${Math.ceil((rl.retry_after_seconds ?? 900) / 60)} min.`,
        },
        429
      );
    }
    return json({ valid: false, revoked: true, error: 'Chave de licença não encontrada.' }, 401);
  }

  if (license.status !== 'active') {
    return json(
      {
        valid: false,
        revoked: true,
        error:
          license.status === 'revoked'
            ? 'Esta licença foi revogada (reembolso ou cancelamento).'
            : 'Esta licença expirou.',
      },
      403
    );
  }

  if (license.expires_at && new Date(license.expires_at).getTime() < Date.now()) {
    await supabase.from('licenses').update({ status: 'expired' }).eq('id', license.id);
    return json({ valid: false, revoked: true, error: 'Esta licença expirou.' }, 403);
  }

  const provider = license.payment_provider === 'manual' ? 'supabase' : license.payment_provider;

  if (action === 'activate') {
    const email = (body.email ?? '').trim().toLowerCase();
    if (email && license.customer_email && email !== license.customer_email.toLowerCase()) {
      const { data: rl } = await supabase
        .rpc('_internal_check_rate_limit', {
          p_bucket: rateBucket,
          p_max_attempts: 10,
          p_window_seconds: 900,
          p_lock_seconds: 900,
        })
        .maybeSingle();
      if (rl && rl.allowed === false) {
        return json({ valid: false, error: 'Limite de tentativas excedido. Aguarde 15 minutos.' }, 429);
      }
      return json(
        { valid: false, error: 'O e-mail informado não corresponde ao comprador da chave.' },
        403
      );
    }

    const { data: existingActivations } = await supabase
      .from('license_activations')
      .select('id, device_id')
      .eq('license_id', license.id);

    const list = existingActivations ?? [];
    const alreadyOnDevice = list.some((a) => a.device_id === deviceId);

    if (!alreadyOnDevice && list.length >= license.max_devices) {
      return json(
        {
          valid: false,
          error: `Limite de ${license.max_devices} dispositivo(s) atingido. Desvincule o PC anterior primeiro.`,
        },
        403
      );
    }

    await supabase.from('license_activations').upsert(
      {
        license_id: license.id,
        device_id: deviceId,
        hardware_badge: body.hardware_badge ?? null,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'license_id,device_id' }
    );

    await supabase.rpc('_internal_reset_rate_limit', { p_bucket: rateBucket });

    const now = Date.now();
    const unsignedToken = {
      tier: 'PRO',
      deviceId,
      licenseHash,
      licenseKeyMasked: maskKey(String(license.license_key ?? '')),
      email: license.customer_email || email,
      provider,
      issuedAt: now,
      lastVerifiedAt: now,
      offlineGraceUntil: now + OFFLINE_GRACE_MS,
    };

    const signature = await signPayloadEd25519(supabase, unsignedToken);

    return json({
      valid: true,
      provider,
      customer_email: license.customer_email,
      max_devices: license.max_devices,
      used_devices: alreadyOnDevice ? list.length : list.length + 1,
      signedToken: {
        ...unsignedToken,
        signature,
      },
    });
  }

  if (action === 'verify') {
    const { data: act } = await supabase
      .from('license_activations')
      .select('id')
      .eq('license_id', license.id)
      .eq('device_id', deviceId)
      .maybeSingle();

    if (!act) {
      return json({ valid: false, revoked: true, error: 'Dispositivo desvinculado.' }, 401);
    }

    await supabase
      .from('license_activations')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', act.id);

    const now = Date.now();
    const unsignedToken = {
      tier: 'PRO',
      deviceId,
      licenseHash,
      licenseKeyMasked: maskKey(String(license.license_key ?? '')),
      email: license.customer_email || (body.email ?? ''),
      provider,
      issuedAt: typeof body.issued_at === 'number' && body.issued_at > 0 ? body.issued_at : now,
      lastVerifiedAt: now,
      offlineGraceUntil: now + OFFLINE_GRACE_MS,
    };

    const signature = await signPayloadEd25519(supabase, unsignedToken);

    return json({
      valid: true,
      revoked: false,
      signedToken: {
        ...unsignedToken,
        signature,
      },
    });
  }

  if (action === 'deactivate') {
    await supabase
      .from('license_activations')
      .delete()
      .eq('license_id', license.id)
      .eq('device_id', deviceId);

    return json({ valid: true, deactivated: true });
  }

  if (action === 'sync-profiles') {
    const { data: act } = await supabase
      .from('license_activations')
      .select('id')
      .eq('license_id', license.id)
      .eq('device_id', deviceId)
      .maybeSingle();

    if (!act) {
      return json({ valid: false, error: 'Dispositivo não autorizado.' }, 401);
    }

    await supabase.from('cloud_profiles').upsert(
      {
        license_id: license.id,
        device_id: deviceId,
        profiles: Array.isArray(body.profiles) ? body.profiles : [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'license_id,device_id' }
    );

    return json({ valid: true, synced: true });
  }

  return json({ valid: false, error: 'Ação desconhecida.' }, 400);
});
