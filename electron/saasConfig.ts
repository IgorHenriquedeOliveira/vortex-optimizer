/**
 * Configuração central do backend SaaS do VORTEX (Supabase Edge Functions).
 */
export const SAAS_CONFIG = {
  /** URL pública da Edge Function `license-api` no Supabase. */
  licenseApiUrl: (
    process.env.VORTEX_LICENSE_API_URL ||
    'https://tiplzacefdhzjdfuzxfx.supabase.co/functions/v1/license-api'
  ).trim(),

  /** Chave publishable pública do projeto Supabase. */
  supabaseAnonKey: (
    process.env.VORTEX_SUPABASE_ANON_KEY ||
    'sb_publishable_ux1dWE4Gc8uX6MCuIw6kog_YgEthqtX'
  ).trim(),

  /** Chave pública Ed25519 (SPKI PEM) usada pelo app para validar tokens assinados pelo servidor. */
  licensePublicKeyPem:
    '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAoEMboNemwJt78UZ+NVYn1K2bXgqVV80+fVToiX2C7+E=\n-----END PUBLIC KEY-----',

  /** Endpoint externo de checkout (atualize quando cadastrar seu produto no gateway). */
  checkoutUrl: (
    process.env.VITE_PRO_CHECKOUT_URL ||
    'https://igorhenriquedeoliveira.github.io/vortex-optimizer/#comparativo'
  ).trim(),

  /** Tolerância máxima offline (em dias) após uma ativação online validada pelo servidor. */
  offlineGraceDays: 14,

  /** Intervalo mínimo entre revalidações silenciosas de heartbeat com o servidor (ms). */
  heartbeatIntervalMs: 6 * 60 * 60 * 1000,
} as const;
