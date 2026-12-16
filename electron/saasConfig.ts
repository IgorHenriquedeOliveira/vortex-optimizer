/**
 * Configuração central do backend SaaS do VORTEX.
 * Defina as variáveis de ambiente antes do empacotamento comercial (`npm run dist`)
 * ou preencha os valores padrão de produção antes de compilar.
 */
export const SAAS_CONFIG = {
  /** URL pública da Edge Function `license-api` no Supabase (HTTPS obrigatório em produção). */
  licenseApiUrl: (process.env.VORTEX_LICENSE_API_URL || '').trim(),

  /** Chave pública (anon key) do projeto Supabase para autenticar chamadas à Edge Function. */
  supabaseAnonKey: (process.env.VORTEX_SUPABASE_ANON_KEY || '').trim(),

  /** Endpoint externo de checkout (Kiwify, Hotmart, Stripe ou LemonSqueezy). */
  checkoutUrl: (
    process.env.VITE_PRO_CHECKOUT_URL ||
    'https://github.com/IgorHenriquedeOliveira/vortex-optimizer#vers%C3%A3o-gratuita-vs-vers%C3%A3o-pro'
  ).trim(),

  /** Tolerância máxima offline (em dias) após uma ativação online validada pelo servidor. */
  offlineGraceDays: 14,

  /** Intervalo mínimo entre revalidações silenciosas de heartbeat com o servidor (ms). */
  heartbeatIntervalMs: 6 * 60 * 60 * 1000,
} as const;
