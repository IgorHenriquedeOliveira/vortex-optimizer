// Supabase Edge Function: admin-api
// Painel administrativo protegido com CORS restrito e rate-limiting anti-brute-force.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://igorhenriquedeoliveira.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8080',
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://igorhenriquedeoliveira.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-token',
    'Content-Type': 'application/json',
  };
}

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: buildCorsHeaders(req) });
}

const KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateLicenseKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const seg = (start: number) =>
    Array.from(bytes.slice(start, start + 4))
      .map((b) => KEY_CHARS[b % KEY_CHARS.length])
      .join('');
  return `VRTX-${seg(0)}-${seg(4)}-${seg(8)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signAdminSession(secret: string, expMs: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = String(expMs);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `vtxadm.${payload}.${hex}`;
}

async function verifyAdminSession(secret: string, token: string): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'vtxadm') return false;
  const expMs = Number(parts[1]);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return false;
  const expected = await signAdminSession(secret, expMs);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return diff === 0;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: buildCorsHeaders(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Método não permitido.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const adminPassword = Deno.env.get('VORTEX_ADMIN_PASSWORD') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return json(req, { ok: false, error: 'Configuração Supabase ausente.' }, 500);
  }

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return json(req, { ok: false, error: 'JSON inválido.' }, 400);
  }

  const action = String(body.action ?? '');
  const supabase = createClient(supabaseUrl, serviceKey);

  // 1. Login por senha mestra com proteção anti-brute-force (6 tentativas -> bloqueio 15 min)
  if (action === 'login') {
    if (!adminPassword) {
      return json(
        req,
        {
          ok: false,
          needsSecretSetup: true,
          error:
            'Defina a secret VORTEX_ADMIN_PASSWORD no painel do Supabase (Edge Functions -> Secrets) antes de entrar.',
        },
        503
      );
    }

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'global-admin';
    const rateBucket = `adm:${clientIp.slice(0, 48)}`;

    const candidate = String(body.password ?? '');
    if (!constantTimeEqual(candidate, adminPassword)) {
      const { data: rl } = await supabase
        .rpc('_internal_check_rate_limit', {
          p_bucket: rateBucket,
          p_max_attempts: 6,
          p_window_seconds: 900,
          p_lock_seconds: 900,
        })
        .maybeSingle();

      if (rl && rl.allowed === false) {
        return json(
          req,
          {
            ok: false,
            error: `Muitas tentativas inválidas. Acesso bloqueado por ${Math.ceil((rl.retry_after_seconds ?? 900) / 60)} min.`,
          },
          429
        );
      }

      return json(req, { ok: false, error: 'Senha administrativa incorreta.' }, 401);
    }

    await supabase.rpc('_internal_reset_rate_limit', { p_bucket: rateBucket });

    const expMs = Date.now() + 12 * 60 * 60 * 1000;
    const token = await signAdminSession(serviceKey, expMs);
    return json(req, { ok: true, token, expiresAt: expMs });
  }

  // 2. Autenticação das demais rotas via x-admin-token (HMAC) OU Supabase Auth JWT (app_metadata.role === 'admin')
  const adminToken = req.headers.get('x-admin-token') ?? '';
  let authorized = false;

  if (adminToken && (await verifyAdminSession(serviceKey, adminToken))) {
    authorized = true;
  } else {
    const authHeader = req.headers.get('authorization') ?? '';
    const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (jwt && jwt.includes('.')) {
      const { data: userData } = await supabase.auth.getUser(jwt);
      if (userData?.user?.app_metadata?.role === 'admin') {
        authorized = true;
      }
    }
  }

  if (!authorized) {
    return json(req, { ok: false, error: 'Sessão expirada ou não autorizada.' }, 401);
  }

  // 3. Ações de gestão
  if (action === 'list') {
    const [licRes, actRes, whRes] = await Promise.all([
      supabase.from('licenses').select('*').order('created_at', { ascending: false }).limit(250),
      supabase.from('license_activations').select('*').order('last_seen_at', { ascending: false }),
      supabase
        .from('webhook_events')
        .select('id, provider, event_id, event_type, created_at')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (licRes.error) {
      return json(req, { ok: false, error: licRes.error.message }, 500);
    }

    const actsByLic = new Map<string, any[]>();
    for (const act of actRes.data ?? []) {
      const list = actsByLic.get(act.license_id) ?? [];
      list.push(act);
      actsByLic.set(act.license_id, list);
    }

    const items = (licRes.data ?? []).map((lic) => ({
      ...lic,
      activations: actsByLic.get(lic.id) ?? [],
    }));

    const stats = {
      total: items.length,
      active: items.filter((i) => i.status === 'active').length,
      revoked: items.filter((i) => i.status === 'revoked').length,
      boundDevices: (actRes.data ?? []).length,
    };

    return json(req, { ok: true, stats, licenses: items, webhooks: whRes.data ?? [] });
  }

  if (action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const customerName = String(body.name ?? '').trim();
    const maxDevices = Math.max(1, Math.min(10, Number(body.maxDevices || 1)));
    const provider = ['manual', 'kiwify', 'hotmart', 'stripe', 'lemonsqueezy'].includes(String(body.provider))
      ? String(body.provider)
      : 'manual';

    if (!email || !email.includes('@')) {
      return json(req, { ok: false, error: 'Informe um e-mail válido para vincular a licença.' }, 400);
    }

    const licenseKey = generateLicenseKey();
    const licenseHash = await sha256Hex(`VORTEX-KEY::${licenseKey}`);

    const { data: inserted, error } = await supabase
      .from('licenses')
      .insert({
        license_key: licenseKey,
        license_hash: licenseHash,
        customer_email: email,
        customer_name: customerName || null,
        status: 'active',
        max_devices: maxDevices,
        payment_provider: provider,
      })
      .select('*')
      .single();

    if (error) {
      return json(req, { ok: false, error: error.message }, 500);
    }

    return json(req, { ok: true, license: { ...inserted, activations: [] } });
  }

  if (action === 'set-status') {
    const licenseId = String(body.licenseId ?? '');
    const status = String(body.status ?? '');
    if (!licenseId || !['active', 'revoked', 'expired'].includes(status)) {
      return json(req, { ok: false, error: 'Parâmetros inválidos.' }, 400);
    }
    const { error } = await supabase.from('licenses').update({ status }).eq('id', licenseId);
    if (error) return json(req, { ok: false, error: error.message }, 500);
    return json(req, { ok: true });
  }

  if (action === 'set-max-devices') {
    const licenseId = String(body.licenseId ?? '');
    const maxDevices = Math.max(1, Math.min(10, Number(body.maxDevices || 1)));
    if (!licenseId) return json(req, { ok: false, error: 'licenseId obrigatório.' }, 400);
    const { error } = await supabase.from('licenses').update({ max_devices: maxDevices }).eq('id', licenseId);
    if (error) return json(req, { ok: false, error: error.message }, 500);
    return json(req, { ok: true });
  }

  if (action === 'unlink-device') {
    const licenseId = String(body.licenseId ?? '');
    const deviceId = body.deviceId ? String(body.deviceId) : null;
    if (!licenseId) return json(req, { ok: false, error: 'licenseId obrigatório.' }, 400);

    let q = supabase.from('license_activations').delete().eq('license_id', licenseId);
    if (deviceId) q = q.eq('device_id', deviceId);
    const { error } = await q;
    if (error) return json(req, { ok: false, error: error.message }, 500);
    return json(req, { ok: true });
  }

  if (action === 'delete') {
    const licenseId = String(body.licenseId ?? '');
    if (!licenseId) return json(req, { ok: false, error: 'licenseId obrigatório.' }, 400);
    const { error } = await supabase.from('licenses').delete().eq('id', licenseId);
    if (error) return json(req, { ok: false, error: error.message }, 500);
    return json(req, { ok: true });
  }

  return json(req, { ok: false, error: 'Ação desconhecida.' }, 400);
});
