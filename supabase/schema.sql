-- ============================================================================
-- Mana Paala Kendram (మన పాల కేంద్రం) - Production Supabase Schema, RLS & Audit
-- Run this complete file once in your Supabase SQL Editor (Mumbai ap-south-1).
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (linked to Supabase Auth users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('customer', 'vendor')),
  full_name text not null,
  phone text not null unique check (phone ~ '^[6-9][0-9]{9}$'),
  username text not null unique,
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  recovery_email text,
  preferred_lang text not null default 'te' check (preferred_lang in ('te', 'en')),
  dpdp_consent_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists recovery_email text;

-- 2. Dairy Vendors
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  dairy_name text not null,
  dairy_name_te text,
  upi_id text not null check (upi_id ~ '^[a-zA-Z0-9._-]{2,200}@[a-zA-Z0-9]{2,64}$'),
  fssai_no text check (fssai_no is null or fssai_no ~ '^[0-9]{14}$'),
  service_pincodes text[] not null,
  areas text not null,
  buffalo_rate numeric(8,2) not null check (buffalo_rate >= 10 and buffalo_rate <= 500),
  cow_rate numeric(8,2) not null check (cow_rate >= 10 and cow_rate <= 500),
  morning_window text not null default '5:30 AM - 7:30 AM',
  cutoff_hour int not null default 21 check (cutoff_hour between 0 and 23),
  -- V1 Pilot defaults to true for immediate discovery; set false before public launch if admin-gated
  verified boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.vendors drop constraint if exists vendors_upi_id_check;
alter table public.vendors add constraint vendors_upi_id_check check (upi_id ~ '^[a-zA-Z0-9._-]{2,200}@[a-zA-Z0-9]{2,64}$');

create index if not exists idx_vendors_pincodes on public.vendors using gin (service_pincodes);

-- 3. Customer Subscriptions (doorstep GPS & landmarks stay private to customer + vendor)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  customer_phone text not null check (customer_phone ~ '^[6-9][0-9]{9}$'),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  milk_type text not null check (milk_type in ('buffalo', 'cow')),
  daily_litres numeric(6,2) not null check (daily_litres >= 0.25 and daily_litres <= 50),
  rate_per_litre numeric(8,2) not null,
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  street text not null,
  landmark text not null,
  doorstep_lat double precision not null,
  doorstep_lng double precision not null,
  route_order int not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.subscriptions alter column customer_id drop not null;
alter table public.subscriptions add column if not exists customer_name text not null default '';
alter table public.subscriptions add column if not exists customer_phone text not null default '6000000000';

-- 4. Daily Overrides (Pause / Extra before 9 PM cut-off)
create table if not exists public.daily_overrides (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  target_date date not null,
  override_type text not null check (override_type in ('pause', 'extra')),
  extra_litres numeric(6,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (subscription_id, target_date)
);

-- 5. Daily Delivery Logs (with 24-hour edit audit timestamp)
create table if not exists public.delivery_logs (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  delivery_date date not null,
  delivered_litres numeric(6,2) not null default 0,
  status text not null check (status in ('delivered', 'skipped')),
  marked_at timestamptz not null default now(),
  edited_at timestamptz,
  unique (subscription_id, delivery_date)
);

-- 6. Monthly Payments (Direct UPI / Cash 2-step confirmation)
create table if not exists public.monthly_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  bill_month text not null check (bill_month ~ '^[0-9]{4}-[0-9]{2}$'),
  amount numeric(10,2) not null check (amount >= 0),
  mode text not null check (mode in ('upi', 'cash')),
  status text not null check (status in ('pending', 'confirming', 'paid')),
  reference_note text,
  updated_at timestamptz not null default now(),
  unique (subscription_id, bill_month)
);

-- 7. Append-Only Immutable Audit Logs (Security & Dispute Proof)
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  table_name text not null,
  action text not null,
  record_id text not null,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.log_sensitive_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (actor_id, table_name, action, record_id, old_data, new_data)
  values (
    auth.uid(),
    tg_table_name,
    tg_op,
    coalesce(new.id::text, old.id::text),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_vendors on public.vendors;
create trigger trg_audit_vendors
  after insert or update or delete on public.vendors
  for each row execute function public.log_sensitive_change();

drop trigger if exists trg_audit_delivery_logs on public.delivery_logs;
create trigger trg_audit_delivery_logs
  after insert or update on public.delivery_logs
  for each row execute function public.log_sensitive_change();

drop trigger if exists trg_audit_monthly_payments on public.monthly_payments;
create trigger trg_audit_monthly_payments
  after insert or update on public.monthly_payments
  for each row execute function public.log_sensitive_change();

-- ============================================================================
-- Row Level Security (RLS) for ALL 7 Tables
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.subscriptions enable row level security;
alter table public.daily_overrides enable row level security;
alter table public.delivery_logs enable row level security;
alter table public.monthly_payments enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles
drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

-- Vendors
drop policy if exists "Public read verified vendors" on public.vendors;
create policy "Public read verified vendors" on public.vendors
  for select using (verified = true or owner_user_id = auth.uid());

drop policy if exists "Vendors manage own dairy" on public.vendors;
create policy "Vendors manage own dairy" on public.vendors
  for all using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());

-- Subscriptions
drop policy if exists "Customer or vendor reads own subscriptions" on public.subscriptions;
create policy "Customer or vendor reads own subscriptions" on public.subscriptions
  for select using (
    customer_id = auth.uid() or
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_user_id = auth.uid())
  );

drop policy if exists "Customer creates own subscription" on public.subscriptions;
drop policy if exists "Customer or vendor creates subscription" on public.subscriptions;
create policy "Customer or vendor creates subscription" on public.subscriptions
  for insert with check (
    customer_id = auth.uid() or
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_user_id = auth.uid())
  );

drop policy if exists "Customer or vendor updates subscription" on public.subscriptions;
create policy "Customer or vendor updates subscription" on public.subscriptions
  for update using (
    customer_id = auth.uid() or
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_user_id = auth.uid())
  );

-- Daily Overrides (Customers manage their own overrides; Vendors can read them)
drop policy if exists "Customer manages own overrides" on public.daily_overrides;
create policy "Customer manages own overrides" on public.daily_overrides
  for all using (
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  );

drop policy if exists "Vendor reads route overrides" on public.daily_overrides;
create policy "Vendor reads route overrides" on public.daily_overrides
  for select using (
    exists (
      select 1 from public.subscriptions s
      join public.vendors v on v.id = s.vendor_id
      where s.id = subscription_id and v.owner_user_id = auth.uid()
    )
  );

-- Delivery Logs (Vendors mark/edit; Customers read)
drop policy if exists "Customer reads own deliveries" on public.delivery_logs;
create policy "Customer reads own deliveries" on public.delivery_logs
  for select using (
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  );

drop policy if exists "Vendor manages route deliveries" on public.delivery_logs;
create policy "Vendor manages route deliveries" on public.delivery_logs
  for all using (
    exists (
      select 1 from public.subscriptions s
      join public.vendors v on v.id = s.vendor_id
      where s.id = subscription_id and v.owner_user_id = auth.uid()
    )
  );

-- Monthly Payments (Customer marks confirming; Vendor confirms paid)
drop policy if exists "Customer reads and initiates payment" on public.monthly_payments;
create policy "Customer reads and initiates payment" on public.monthly_payments
  for select using (
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  );

drop policy if exists "Customer inserts payment claim" on public.monthly_payments;
create policy "Customer inserts payment claim" on public.monthly_payments
  for insert with check (
    status = 'confirming' and
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  );

drop policy if exists "Customer updates payment claim" on public.monthly_payments;
create policy "Customer updates payment claim" on public.monthly_payments
  for update using (
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  ) with check (
    status = 'confirming' and
    exists (select 1 from public.subscriptions s where s.id = subscription_id and s.customer_id = auth.uid())
  );

drop policy if exists "Vendor manages route payments" on public.monthly_payments;
create policy "Vendor manages route payments" on public.monthly_payments
  for all using (
    exists (
      select 1 from public.subscriptions s
      join public.vendors v on v.id = s.vendor_id
      where s.id = subscription_id and v.owner_user_id = auth.uid()
    )
  );

-- Audit Logs (Read-only for the actor; NO insert/update/delete by clients)
drop policy if exists "Actor reads own audit rows" on public.audit_logs;
create policy "Actor reads own audit rows" on public.audit_logs
  for select using (actor_id = auth.uid());

-- Safe Username/Phone/Email -> Auth Email lookup (for password sign-in without exposing profile table)
create or replace function public.resolve_login_email(p_identifier text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_clean text := lower(trim(p_identifier));
begin
  select coalesce(nullif(trim(recovery_email), ''), phone || '@users.manapaalakendram.in')
  into v_email
  from public.profiles
  where lower(username) = v_clean or phone = v_clean or lower(recovery_email) = v_clean
  limit 1;

  return v_email;
end;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- DPDP Act Self-Deletion: Authenticated user deletes ONLY their own profile & auth record
create or replace function public.delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;

  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
  return true;
end;
$$;

grant execute on function public.delete_my_account() to authenticated;

-- Auto-link any manual household added by a vendor when that customer later signs up with same phone
create or replace function public.claim_manual_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.subscriptions
  set customer_id = new.id
  where customer_id is null and customer_phone = new.phone;
  return new;
end;
$$;

drop trigger if exists trg_claim_subscriptions on public.profiles;
create trigger trg_claim_subscriptions
  after insert on public.profiles
  for each row execute function public.claim_manual_subscriptions();

-- Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
