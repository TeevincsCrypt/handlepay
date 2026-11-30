-- HandlePay application database (Supabase / Postgres).
-- On-chain contracts are the source of truth for funds, identities and automations.
-- This database stores profiles, verification records, link codes, AI instructions and an index.
-- Access is server-side only (service role key). RLS is enabled with no public policies.

create extension if not exists "pgcrypto";

create table if not exists users (
  wallet_address text primary key check (wallet_address = lower(wallet_address)),
  display_name text,
  avatar_url text,
  notification_prefs jsonb not null default '{"telegram_payments": true, "telegram_automations": true}',
  created_at timestamptz not null default now()
);

create table if not exists linked_identities (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null references users(wallet_address) on delete cascade,
  platform text not null check (platform in ('farcaster', 'telegram')),
  platform_user_id text not null,            -- Farcaster FID / Telegram user id
  normalized_handle text not null,           -- lowercase, no "@"
  display_name text,
  avatar_url text,
  verification_status text not null check (verification_status in ('verified', 'registered', 'revoked')),
  verified_at timestamptz not null default now(),
  metadata jsonb not null default '{}',      -- e.g. { "fid": 1, "chat_id": 123 }
  unique (platform, platform_user_id),
  unique (platform, normalized_handle),      -- farcaster:@alice and telegram:@alice are distinct
  unique (platform, wallet_address)
);

create table if not exists telegram_link_codes (
  code_hash text primary key,                -- sha256 of the one-time code; the code itself is never stored
  wallet_address text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table if not exists saved_wallets (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null,
  label text not null,
  address text not null,
  created_at timestamptz not null default now(),
  unique (wallet_address, label)
);

create table if not exists ai_instructions (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null,
  source text not null check (source in ('web', 'telegram')),
  original_prompt text not null,
  parsed_instruction jsonb not null,
  validation_status text not null check (validation_status in ('valid', 'invalid', 'needs_clarification')),
  validation_errors jsonb not null default '[]',
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  transaction_hash text,
  created_at timestamptz not null default now()
);
create index if not exists ai_instructions_wallet on ai_instructions (wallet_address, created_at desc);

-- Payments indexed only after the receipt is read from chain.
create table if not exists payment_transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_hash text not null unique,
  sender_wallet text not null,
  recipient_wallet text not null,
  recipient_identity text,
  token_address text not null,
  amount numeric not null,
  chain_id integer not null,
  status text not null check (status in ('confirmed', 'failed')),
  created_at timestamptz not null default now()
);

-- Automations and their executions live on-chain (HandlePayAutomation getters + events);
-- these optional tables can cache them for analytics.
create table if not exists automations (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null,
  automation_type text not null check (automation_type in ('split', 'scheduled')),
  configuration jsonb not null,
  status text not null,
  contract_automation_id numeric not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists automation_executions (
  id uuid primary key default gen_random_uuid(),
  contract_automation_id numeric not null,
  trigger_transaction_hash text,             -- origin PaymentSent tx (null for Cron)
  callback_transaction_hash text not null unique,
  status text not null check (status in ('executed', 'failed', 'skipped')),
  executed_at timestamptz not null default now()
);

create table if not exists notifications_sent (
  key text primary key,
  created_at timestamptz not null default now()
);

alter table users enable row level security;
alter table linked_identities enable row level security;
alter table telegram_link_codes enable row level security;
alter table saved_wallets enable row level security;
alter table ai_instructions enable row level security;
alter table payment_transactions enable row level security;
alter table automations enable row level security;
alter table automation_executions enable row level security;
alter table notifications_sent enable row level security;

-- Newer Supabase projects don't automatically grant API roles access to tables created in SQL.
-- HandlePay's server uses the service_role key only; anon/authenticated get no access (RLS, no policies).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
