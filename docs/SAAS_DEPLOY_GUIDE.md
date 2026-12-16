# Guia de Implantação do SaaS — VORTEX

Este guia mostra como colocar o servidor real de licenças do **VORTEX** no ar em poucos minutos usando **Supabase** (banco PostgreSQL + Edge Functions) e conectá-lo ao instalador `.exe`.

---

## Passo 1: Criar o Projeto e o Banco no Supabase
1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra **SQL Editor** no painel do Supabase, cole o conteúdo de [`supabase/migrations/001_initial_saas_schema.sql`](../supabase/migrations/001_initial_saas_schema.sql) e execute (`Run`).
   - Isso cria as tabelas `licenses`, `license_activations`, `cloud_profiles` e `webhook_events` com Row-Level Security ativado.

---

## Passo 2: Fazer Deploy das Edge Functions
Instale o CLI do Supabase (`npm i -g supabase` ou via Scoop/Winget), faça login e publique as duas funções:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF

# Configure os segredos no servidor (NUNCA no código do app desktop)
supabase secrets set \
  RESEND_API_KEY="re_..." \
  VORTEX_MAIL_FROM="VORTEX <licencas@seudominio.com>" \
  VORTEX_DOWNLOAD_URL="https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Setup-1.0.1.exe" \
  KIWIFY_WEBHOOK_TOKEN="seu_token_kiwify"

# Publique as funções
supabase functions deploy license-api --no-verify-jwt
supabase functions deploy payment-webhook --no-verify-jwt
```

---

## Passo 3: Conectar Seu Gateway de Pagamento
Configure a URL abaixo nos webhooks do seu checkout:

- **Kiwify:** `https://SEU_REF.supabase.co/functions/v1/payment-webhook?provider=kiwify`
- **Hotmart:** `https://SEU_REF.supabase.co/functions/v1/payment-webhook?provider=hotmart`
- **LemonSqueezy:** `https://SEU_REF.supabase.co/functions/v1/payment-webhook?provider=lemonsqueezy`
- **Stripe:** `https://SEU_REF.supabase.co/functions/v1/payment-webhook?provider=stripe`

Sempre que uma compra for aprovada, o webhook gera uma chave única `VRTX-XXXX-XXXX-XXXX`, salva o hash na tabela `licenses` e envia o e-mail automático ao comprador. Em reembolsos ou chargebacks, o status é alterado para `revoked` e o app reverte automaticamente para a Versão Gratuita.

---

## Passo 4: Gerar Chaves Manuais (Amigos, Cortesias ou Influenciadores)
Você pode criar quantas chaves quiser localmente rodando:

```bash
node scripts/generate-keys.mjs 1 amigo@email.com
```

Copie o comando `INSERT INTO public.licenses ...` gerado no terminal e rode no **SQL Editor** do Supabase.

---

## Passo 5: Compilar o Instalador Comercial Conectado ao Servidor
Antes de rodar `npm run dist`, configure [`electron/saasConfig.ts`](../electron/saasConfig.ts) (ou variáveis de ambiente de build) com:
1. `licenseApiUrl`: `https://SEU_REF.supabase.co/functions/v1/license-api`
2. `supabaseAnonKey`: sua chave pública `anon` do Supabase
3. `checkoutUrl`: link real da sua página de pagamento (Kiwify / Hotmart / LemonSqueezy / Stripe)

Em seguida gere o instalador final com `npm run dist`.
