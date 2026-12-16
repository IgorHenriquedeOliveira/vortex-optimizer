#!/usr/bin/env node
/**
 * Gerador administrativo de chaves de licença VORTEX PRO (VRTX-XXXX-XXXX-XXXX).
 * Uso: node scripts/generate-keys.mjs [quantidade] [email-cliente]
 */
import crypto from 'node:crypto';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const count = Math.max(1, Math.min(100, Number(process.argv[2] || 1)));
const emailArg = (process.argv[3] || 'cliente@email.com').trim().toLowerCase();

function createKey() {
  const bytes = crypto.randomBytes(12);
  const seg = (offset) =>
    Array.from(bytes.subarray(offset, offset + 4))
      .map((b) => CHARS[b % CHARS.length])
      .join('');
  return `VRTX-${seg(0)}-${seg(4)}-${seg(8)}`;
}

function hashKey(key) {
  return crypto.createHash('sha256').update(`VORTEX-KEY::${key}`).digest('hex');
}

console.log('-- Chaves geradas (guarde com segurança; execute o SQL no Supabase SQL Editor)\n');
for (let i = 0; i < count; i++) {
  const key = createKey();
  const hash = hashKey(key);
  console.log(`-- [${i + 1}] CHAVE: ${key}`);
  console.log(
    `INSERT INTO public.licenses (license_key, license_hash, customer_email, status, max_devices, payment_provider) VALUES ('${key}', '${hash}', '${emailArg}', 'active', 1, 'manual');`
  );
}
