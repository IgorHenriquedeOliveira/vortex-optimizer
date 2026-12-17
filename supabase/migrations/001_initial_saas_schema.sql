-- VORTEX SaaS — Schema inicial de licenciamento, ativações por HWID, perfis em nuvem e webhooks
-- Execute no SQL Editor do seu projeto Supabase (ou via `supabase db push`).

create extension if not exists pgcrypto;

create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  license_key text not null unique,
  license_hash text not null unique,
  customer_email text not null,
  customer_name text,
  plan text not null default 'PRO' check (plan in ('PRO')),
  status text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  max_devices integer not null default 1 check (max_devices >= 1 and max_devices <= 10),
  order_id text,
  payment_provider text not null default 'manual' check (
    payment_provider in ('kiwify', 'hotmart', 'stripe', 'lemonsqueezy', 'manual')
  ),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_licenses_email on public.licenses (lower(customer_email));
create index if not exists idx_licenses_order on public.licenses (payment_provider, order_id);

create table if not exists public.license_activations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses (id) on delete cascade,
  device_id text not null,
  hardware_badge text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (license_id, device_id)
);

create index if not exists idx_activations_license on public.license_activations (license_id);

create table if not exists public.cloud_profiles (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses (id) on delete cascade,
  device_id text not null,
  profiles jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (license_id, device_id)
);

create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- Atualiza updated_at automaticamente
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_licenses_updated on public.licenses;
create trigger trg_licenses_updated
before update on public.licenses
for each row execute function public.touch_updated_at();

-- Bloqueia acesso direto anônimo; apenas Edge Functions com service_role manipulam essas tabelas
alter table public.licenses enable row level security;
alter table public.license_activations enable row level security;
alter table public.cloud_profiles enable row level security;
alter table public.webhook_events enable row level security;
