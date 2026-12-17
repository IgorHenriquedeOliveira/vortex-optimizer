# Script assistido para publicar o backend SaaS do VORTEX no Supabase em 1 passo
param(
  [Parameter(Mandatory=$true)][string]$ProjectRef,
  [Parameter(Mandatory=$false)][string]$ResendApiKey = "",
  [Parameter(Mandatory=$false)][string]$MailFrom = "VORTEX <onboarding@resend.dev>",
  [Parameter(Mandatory=$false)][string]$KiwifyToken = "",
  [Parameter(Mandatory=$false)][string]$HotmartHottok = "",
  [Parameter(Mandatory=$false)][string]$LemonSecret = ""
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command supabase -ErrorAction SilentlyContinue)) {
  Write-Host "[VORTEX SaaS] Supabase CLI nao encontrado. Instale com: winget install Supabase.CLI" -ForegroundColor Yellow
  exit 1
}

Write-Host "[1/4] Vinculando projeto Supabase ($ProjectRef)..."
supabase link --project-ref $ProjectRef

Write-Host "[2/4] Aplicando schema SQL (licenses, license_activations, cloud_profiles, webhook_events)..."
supabase db push

Write-Host "[3/4] Configurando segredos das Edge Functions..."
$secrets = @(
  "VORTEX_MAIL_FROM=$MailFrom",
  "VORTEX_DOWNLOAD_URL=https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Setup-1.1.0.exe"
)
if ($ResendApiKey) { $secrets += "RESEND_API_KEY=$ResendApiKey" }
if ($KiwifyToken) { $secrets += "KIWIFY_WEBHOOK_TOKEN=$KiwifyToken" }
if ($HotmartHottok) { $secrets += "HOTMART_HOTTOK=$HotmartHottok" }
if ($LemonSecret) { $secrets += "LEMONSQUEEZY_WEBHOOK_SECRET=$LemonSecret" }
supabase secrets set @secrets

Write-Host "[4/4] Publicando Edge Functions (license-api e payment-webhook)..."
supabase functions deploy license-api --no-verify-jwt
supabase functions deploy payment-webhook --no-verify-jwt

Write-Host "`n[OK] Backend publicado!" -ForegroundColor Green
Write-Host "License API URL: https://$ProjectRef.supabase.co/functions/v1/license-api"
Write-Host "Webhook Kiwify:  https://$ProjectRef.supabase.co/functions/v1/payment-webhook?provider=kiwify"
