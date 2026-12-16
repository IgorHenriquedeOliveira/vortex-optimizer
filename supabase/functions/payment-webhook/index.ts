// Supabase Edge Function: payment-webhook
// Processa pagamentos aprovados e reembolsos da Kiwify, Hotmart, Stripe e LemonSqueezy,
// gera chaves únicas VRTX-XXXX-XXXX-XXXX e envia o e-mail de entrega via Resend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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

async function hmacSha256Hex(secret: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sendDeliveryEmail(opts: {
  email: string;
  name?: string;
  licenseKey: string;
}) {
  const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
  if (!resendKey) return;

  const from = Deno.env.get('VORTEX_MAIL_FROM') ?? 'VORTEX <onboarding@resend.dev>';
  const downloadUrl =
    Deno.env.get('VORTEX_DOWNLOAD_URL') ??
    'https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest';

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [opts.email],
      subject: 'Sua Chave de Licença VORTEX Pro está pronta',
      html: `
        <div style="font-family:Inter,Arial,sans-serif;background:#0A0B0E;color:#F3F4F6;padding:32px;border-radius:6px;">
          <h2 style="margin:0 0 12px;color:#10B981;">VORTEX — Licença Pro Ativada</h2>
          <p style="color:#8B92A0;font-size:14px;">Olá${opts.name ? `, ${opts.name}` : ''}. Obrigado por adquirir o VORTEX Pro.</p>
          <div style="margin:20px 0;padding:16px;background:#111317;border:1px solid #22262F;border-radius:6px;">
            <div style="font-size:11px;color:#8B92A0;margin-bottom:6px;">SUA CHAVE DE LICENÇA</div>
            <div style="font-family:monospace;font-size:20px;font-weight:700;letter-spacing:2px;color:#F3F4F6;">${opts.licenseKey}</div>
          </div>
          <p style="font-size:13px;color:#8B92A0;">1. Baixe o instalador oficial: <a href="${downloadUrl}" style="color:#10B981;">${downloadUrl}</a></p>
          <p style="font-size:13px;color:#8B92A0;">2. Abra o VORTEX, acesse <strong>Licença</strong>, informe este e-mail (<strong>${opts.email}</strong>) e cole a chave acima.</p>
        </div>
      `,
    }),
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Método não permitido.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return json({ error: 'Variáveis Supabase ausentes.' }, 500);
  }

  const url = new URL(req.url);
  const provider = (url.searchParams.get('provider') ?? 'kiwify').toLowerCase();
  const rawBody = await req.text();

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Payload inválido.' }, 400);
  }

  // Verificação de assinatura por gateway
  if (provider === 'kiwify') {
    const token = Deno.env.get('KIWIFY_WEBHOOK_TOKEN');
    if (token && payload.webhook_token !== token && url.searchParams.get('token') !== token) {
      return json({ error: 'Token Kiwify inválido.' }, 401);
    }
  } else if (provider === 'hotmart') {
    const hottok = Deno.env.get('HOTMART_HOTTOK');
    if (hottok && req.headers.get('x-hotmart-hottok') !== hottok) {
      return json({ error: 'Hottok inválido.' }, 401);
    }
  } else if (provider === 'lemonsqueezy') {
    const secret = Deno.env.get('LEMONSQUEEZY_WEBHOOK_SECRET');
    const sig = req.headers.get('x-signature') ?? '';
    if (secret && (await hmacSha256Hex(secret, rawBody)) !== sig) {
      return json({ error: 'Assinatura LemonSqueezy inválida.' }, 401);
    }
  } else if (provider === 'stripe') {
    const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
    if (secret && !req.headers.get('stripe-signature')) {
      return json({ error: 'Assinatura Stripe ausente.' }, 401);
    }
  } else {
    return json({ error: 'Provider não suportado.' }, 400);
  }

  // Normalização do evento entre gateways
  let eventType: 'grant' | 'revoke' | 'ignore' = 'ignore';
  let eventId = '';
  let orderId = '';
  let email = '';
  let customerName = '';

  if (provider === 'kiwify') {
    const status = String(payload.order_status ?? payload.webhook_event_type ?? '').toLowerCase();
    orderId = String(payload.order_id ?? '');
    eventId = `${orderId}:${status}`;
    email = String(payload.Customer?.email ?? payload.customer?.email ?? '').trim().toLowerCase();
    customerName = String(payload.Customer?.full_name ?? payload.customer?.name ?? '');
    if (status.includes('paid') || status.includes('approved')) eventType = 'grant';
    if (status.includes('refund') || status.includes('chargedback') || status.includes('canceled')) {
      eventType = 'revoke';
    }
  } else if (provider === 'hotmart') {
    const ev = String(payload.event ?? '').toUpperCase();
    orderId = String(payload.data?.purchase?.transaction ?? '');
    eventId = String(payload.id ?? `${orderId}:${ev}`);
    email = String(payload.data?.buyer?.email ?? '').trim().toLowerCase();
    customerName = String(payload.data?.buyer?.name ?? '');
    if (ev === 'PURCHASE_APPROVED' || ev === 'PURCHASE_COMPLETE') eventType = 'grant';
    if (ev === 'PURCHASE_REFUNDED' || ev === 'PURCHASE_CHARGEBACK' || ev === 'PURCHASE_CANCELED') {
      eventType = 'revoke';
    }
  } else if (provider === 'lemonsqueezy') {
    const ev = String(payload.meta?.event_name ?? '');
    orderId = String(payload.data?.id ?? '');
    eventId = `${orderId}:${ev}`;
    email = String(payload.data?.attributes?.user_email ?? '').trim().toLowerCase();
    customerName = String(payload.data?.attributes?.user_name ?? '');
    if (ev === 'order_created' || ev === 'subscription_created') eventType = 'grant';
    if (ev === 'order_refunded' || ev === 'subscription_expired' || ev === 'subscription_cancelled') {
      eventType = 'revoke';
    }
  } else if (provider === 'stripe') {
    const ev = String(payload.type ?? '');
    eventId = String(payload.id ?? '');
    orderId = String(payload.data?.object?.id ?? '');
    email = String(payload.data?.object?.customer_details?.email ?? '').trim().toLowerCase();
    customerName = String(payload.data?.object?.customer_details?.name ?? '');
    if (ev === 'checkout.session.completed' || ev === 'invoice.paid') eventType = 'grant';
    if (ev === 'charge.refunded' || ev === 'customer.subscription.deleted') eventType = 'revoke';
  }

  if (eventType === 'ignore' || !orderId) {
    return json({ ok: true, ignored: true });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  // Idempotência para evitar criação duplicada em reenvios do gateway
  const { error: dupErr } = await supabase.from('webhook_events').insert({
    provider,
    event_id: eventId,
    event_type: eventType,
    payload,
  });
  if (dupErr) {
    return json({ ok: true, duplicate: true });
  }

  if (eventType === 'grant' && email) {
    const licenseKey = generateLicenseKey();
    const licenseHash = await sha256Hex(`VORTEX-KEY::${licenseKey}`);

    const { error: insErr } = await supabase.from('licenses').insert({
      license_key: licenseKey,
      license_hash: licenseHash,
      customer_email: email,
      customer_name: customerName || null,
      status: 'active',
      max_devices: 1,
      order_id: orderId,
      payment_provider: provider,
    });

    if (insErr) {
      return json({ error: 'Falha ao gravar licença no banco.' }, 500);
    }

    await sendDeliveryEmail({ email, name: customerName, licenseKey });
    return json({ ok: true, granted: true });
  }

  if (eventType === 'revoke') {
    await supabase
      .from('licenses')
      .update({ status: 'revoked' })
      .eq('payment_provider', provider)
      .eq('order_id', orderId);
    return json({ ok: true, revoked: true });
  }

  return json({ ok: true });
});
