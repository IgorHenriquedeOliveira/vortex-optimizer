// Supabase Edge Function: license-api
// Gerencia ativação de chaves, heartbeat de verificação, desvinculação de PC e backup em nuvem.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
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

  const { data: license, error: licErr } = await supabase
    .from('licenses')
    .select('*')
    .eq('license_hash', licenseHash)
    .maybeSingle();

  if (licErr || !license) {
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

  if (action === 'activate') {
    const email = (body.email ?? '').trim().toLowerCase();
    if (email && license.customer_email && email !== license.customer_email.toLowerCase()) {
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

    return json({
      valid: true,
      provider: license.payment_provider === 'manual' ? 'supabase' : license.payment_provider,
      customer_email: license.customer_email,
      max_devices: license.max_devices,
      used_devices: alreadyOnDevice ? list.length : list.length + 1,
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

    return json({ valid: true, revoked: false });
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
