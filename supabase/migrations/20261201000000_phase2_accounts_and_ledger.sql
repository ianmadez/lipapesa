-- Phase 2: role-based accounts, Till / Agent provisioning, ledger, vouchers, settlements.
-- Spec: docs/02-PRODUCT-REQUIREMENTS.md, docs/03-SYSTEM-ARCHITECTURE.md, ADR-014.
--
-- Rules:
--   1. Clients only SELECT (through RLS). Every write goes through a SECURITY DEFINER function.
--   2. Payment rails are not connected yet. When app_settings.rail_mode = 'sandbox', the rail
--      functions confirm a transaction at once. When rail_mode = 'live', they record it as
--      PENDING and a Phase 4 rail webhook must settle it.
--   3. No seed rows. Every till, agent, transaction and voucher comes from a real account action.

-- ---------------------------------------------------------------------------
-- 1. Types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('CONSUMER', 'WAKALA', 'MERCHANT');
create type public.merchant_vertical as enum ('ECOMMERCE', 'SCHOOL_EDUPAY');
create type public.payment_rail as enum ('MPESA', 'YAS', 'AIRTEL', 'HALOPESA', 'VISA');
create type public.service_category as enum (
  'AIRTIME', 'VIRTUAL_VOUCHER', 'FIBER', 'WIFI_MIFI', 'UTILITY', 'MERCHANT_TILL', 'SCHOOL_FEE', 'SEND_MONEY'
);
create type public.transaction_status as enum ('PENDING', 'SENDING_PUSH', 'AWAITING_PIN', 'SUCCESS', 'FAILED', 'REVERSED');

-- ---------------------------------------------------------------------------
-- 2. Runtime settings (operations team edits these, not code)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value, description) values
  ('rail_mode', '"sandbox"', 'sandbox = rail calls confirm at once; live = PENDING until rail webhook settles'),
  ('default_mdr_percent', '5.5', 'MDR for new Tills. Allowed: 5.0, 5.5, 6.0'),
  ('wakala_commission_percent', '5.5', 'Agent commission on voucher vend value'),
  ('demo_role_switch', 'true', 'Allow signed-in users to switch their own role for stakeholder walkthroughs. Set false in production.'),
  ('checkout_base_url', '"https://pay.lipapesa.co.tz/checkout"', 'Public checkout page base URL'),
  ('settlement_timezone', '"Africa/Dar_es_Salaam"', 'Calendar month boundary for MDR settlement');

create or replace function public.setting(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select value from public.app_settings where key = p_key
$$;

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  phone text not null unique check (phone ~ '^\+255[0-9]{9}$'),
  role public.user_role not null,
  merchant_vertical public.merchant_vertical,
  business_name text check (business_name is null or char_length(btrim(business_name)) between 2 and 160),
  tin_number text,
  nida_number text,
  agent_location text,
  wallet_balance_tzs bigint not null default 0 check (wallet_balance_tzs >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.merchant_tills (
  till_number text primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  business_name text not null,
  vertical public.merchant_vertical not null default 'ECOMMERCE',
  billable_prefix text not null,
  mdr_rate_percent numeric(3, 1) not null check (mdr_rate_percent in (5.0, 5.5, 6.0)),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED')),
  bank_account_masked text,
  created_at timestamptz not null default now()
);
create index merchant_tills_owner_idx on public.merchant_tills (owner_id);

create table public.wakala_agents (
  agent_code text primary key,
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  agent_name text not null,
  location text,
  float_balance_tzs bigint not null default 0 check (float_balance_tzs >= 0),
  commission_earned_tzs bigint not null default 0 check (commission_earned_tzs >= 0),
  total_vouchers_vended integer not null default 0,
  tier text not null default 'BRONZE' check (tier in ('BRONZE', 'SILVER', 'GOLD')),
  last_top_up_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  rail public.payment_rail not null,
  category public.service_category not null,
  gross_amount_tzs bigint not null check (gross_amount_tzs > 0),
  mdr_rate_percent numeric(3, 1) not null default 0,
  mdr_fee_tzs bigint not null default 0,
  net_amount_tzs bigint not null,
  status public.transaction_status not null,
  customer_phone text not null,
  customer_name text,
  recipient_phone text,
  till_number text references public.merchant_tills (till_number),
  agent_code text references public.wakala_agents (agent_code),
  description text,
  provider_reference text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index transactions_owner_idx on public.transactions (owner_id, created_at desc);
create index transactions_till_idx on public.transactions (till_number, created_at desc);
create index transactions_agent_idx on public.transactions (agent_code, created_at desc);

create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  serial_number text not null unique,
  pin_masked text not null,
  denomination_tzs integer not null check (denomination_tzs > 0),
  network text not null,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'SOLD')),
  agent_code text not null references public.wakala_agents (agent_code) on delete cascade,
  transaction_id uuid references public.transactions (id),
  sold_to_phone text,
  issued_at timestamptz not null default now()
);
create index vouchers_agent_idx on public.vouchers (agent_code, issued_at desc);

create table public.checkout_links (
  id uuid primary key default gen_random_uuid(),
  till_number text not null references public.merchant_tills (till_number) on delete cascade,
  amount_tzs bigint not null check (amount_tzs > 0),
  reference text not null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Written by the operations team (service role) when a bank payout is made.
create table public.settlement_payouts (
  id uuid primary key default gen_random_uuid(),
  till_number text not null references public.merchant_tills (till_number) on delete cascade,
  cycle_month date not null check (extract(day from cycle_month) = 1),
  payout_reference text not null,
  paid_at timestamptz not null default now(),
  unique (till_number, cycle_month)
);

-- ---------------------------------------------------------------------------
-- 4. Row level security: read own rows only, no direct writes
-- ---------------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.merchant_tills enable row level security;
alter table public.wakala_agents enable row level security;
alter table public.transactions enable row level security;
alter table public.vouchers enable row level security;
alter table public.checkout_links enable row level security;
alter table public.settlement_payouts enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.merchant_tills, public.wakala_agents, public.transactions,
  public.vouchers, public.checkout_links, public.settlement_payouts to authenticated;

create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy "tills: read own" on public.merchant_tills
  for select to authenticated using (owner_id = (select auth.uid()));

create policy "agents: read own" on public.wakala_agents
  for select to authenticated using (owner_id = (select auth.uid()));

create policy "transactions: read own, own till, own agent" on public.transactions
  for select to authenticated using (
    owner_id = (select auth.uid())
    or till_number in (select till_number from public.merchant_tills where owner_id = (select auth.uid()))
    or agent_code in (select agent_code from public.wakala_agents where owner_id = (select auth.uid()))
  );

create policy "vouchers: read own agent" on public.vouchers
  for select to authenticated using (
    agent_code in (select agent_code from public.wakala_agents where owner_id = (select auth.uid()))
  );

create policy "checkout links: read own" on public.checkout_links
  for select to authenticated using (created_by = (select auth.uid()));

create policy "payouts: read own till" on public.settlement_payouts
  for select to authenticated using (
    till_number in (select till_number from public.merchant_tills where owner_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- 5. Settlement view (calendar month, MDR per Till). RLS applies via security_invoker.
-- ---------------------------------------------------------------------------
create view public.settlement_summaries
with (security_invoker = true)
as
select
  r.till_number,
  m.business_name,
  r.cycle_month,
  sum(r.gross_amount_tzs)::bigint as gross_collections_tzs,
  max(r.mdr_rate_percent) as mdr_percent,
  sum(r.mdr_fee_tzs)::bigint as total_mdr_fee_tzs,
  sum(r.net_amount_tzs)::bigint as net_settlement_tzs,
  count(*)::integer as transaction_count,
  (r.cycle_month + interval '1 month - 1 day')::date as settlement_date,
  coalesce(m.bank_account_masked, '') as payout_account,
  case
    when bool_or(p.id is not null) then 'SETTLED'
    when r.cycle_month < r.current_month then 'PROCESSING'
    else 'PENDING'
  end as status
from (
  select t.*,
         date_trunc('month', t.created_at at time zone (public.setting('settlement_timezone') #>> '{}'))::date as cycle_month,
         date_trunc('month', now() at time zone (public.setting('settlement_timezone') #>> '{}'))::date as current_month
  from public.transactions t
  where t.status = 'SUCCESS' and t.till_number is not null
) r
join public.merchant_tills m on m.till_number = r.till_number
left join public.settlement_payouts p on p.till_number = r.till_number and p.cycle_month = r.cycle_month
group by r.till_number, m.business_name, m.bank_account_masked, r.cycle_month, r.current_month;

revoke all on public.settlement_summaries from anon, authenticated;
grant select on public.settlement_summaries to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.new_till_number()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  loop
    v := 'TILL-' || (100000 + floor(random() * 900000))::int;
    exit when not exists (select 1 from public.merchant_tills where till_number = v);
  end loop;
  return v;
end $$;

create or replace function public.new_agent_code()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  loop
    v := 'WK-' || (10000 + floor(random() * 90000))::int;
    exit when not exists (select 1 from public.wakala_agents where agent_code = v);
  end loop;
  return v;
end $$;

create or replace function public.new_reference(p_prefix text)
returns text language sql volatile security definer set search_path = '' as $$
  select p_prefix || '-' || to_char(now() at time zone 'Africa/Dar_es_Salaam', 'YYMMDD') || '-'
         || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
$$;

create or replace function public.rail_initial_status()
returns public.transaction_status language sql stable security definer set search_path = '' as $$
  select case when (public.setting('rail_mode') #>> '{}') = 'live'
              then 'PENDING'::public.transaction_status
              else 'SUCCESS'::public.transaction_status end
$$;

create or replace function public.provision_role_assets(p_profile public.profiles)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := coalesce(nullif(btrim(p_profile.business_name), ''), p_profile.full_name);
begin
  if p_profile.role = 'MERCHANT' and not exists (select 1 from public.merchant_tills where owner_id = p_profile.id) then
    insert into public.merchant_tills (till_number, owner_id, business_name, vertical, billable_prefix, mdr_rate_percent)
    values (
      public.new_till_number(),
      p_profile.id,
      v_name,
      coalesce(p_profile.merchant_vertical, 'ECOMMERCE'),
      coalesce(nullif(left(upper(regexp_replace(v_name, '[^A-Za-z0-9]', '', 'g')), 5), ''), 'LP'),
      (public.setting('default_mdr_percent') #>> '{}')::numeric
    );
  elsif p_profile.role = 'WAKALA' and not exists (select 1 from public.wakala_agents where owner_id = p_profile.id) then
    insert into public.wakala_agents (agent_code, owner_id, agent_name, location)
    values (public.new_agent_code(), p_profile.id, v_name, p_profile.agent_location);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Sign-up trigger: auth.users -> profiles (+ Till or Agent code)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := new.raw_user_meta_data;
  v_profile public.profiles;
begin
  insert into public.profiles (id, full_name, phone, role, merchant_vertical, business_name, tin_number, nida_number, agent_location)
  values (
    new.id,
    btrim(m ->> 'full_name'),
    m ->> 'phone',
    coalesce(m ->> 'role', 'CONSUMER')::public.user_role,
    case when m ->> 'role' = 'MERCHANT' then coalesce(m ->> 'merchant_vertical', 'ECOMMERCE')::public.merchant_vertical end,
    nullif(btrim(m ->> 'business_name'), ''),
    nullif(btrim(m ->> 'tin_number'), ''),
    nullif(btrim(m ->> 'nida_number'), ''),
    nullif(btrim(m ->> 'agent_location'), '')
  )
  returning * into v_profile;

  perform public.provision_role_assets(v_profile);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 8. Client RPCs
-- ---------------------------------------------------------------------------

-- C2B collection (STK Push). Payer is the signed-in user, or a merchant collecting to its own Till.
create or replace function public.rail_collect(
  p_rail public.payment_rail,
  p_amount_tzs bigint,
  p_customer_phone text,
  p_category public.service_category default null,
  p_till_number text default null,
  p_description text default null
)
returns public.transactions
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_till public.merchant_tills;
  v_rate numeric := 0;
  v_fee bigint := 0;
  v_status public.transaction_status := public.rail_initial_status();
  v_tx public.transactions;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_amount_tzs is null or p_amount_tzs < 100 then raise exception 'Minimum amount is TZS 100' using errcode = '22023'; end if;
  if p_customer_phone !~ '^\+255[0-9]{9}$' then raise exception 'Invalid phone number' using errcode = '22023'; end if;

  if p_till_number is not null then
    select * into v_till from public.merchant_tills where till_number = upper(btrim(p_till_number));
    if not found then raise exception 'Till number not found' using errcode = 'P0002'; end if;
    if v_till.status <> 'ACTIVE' then raise exception 'Till is suspended' using errcode = '22023'; end if;
    v_rate := v_till.mdr_rate_percent;
    v_fee := round(p_amount_tzs * v_rate / 100);
  end if;

  insert into public.transactions (
    reference, owner_id, rail, category, gross_amount_tzs, mdr_rate_percent, mdr_fee_tzs, net_amount_tzs,
    status, customer_phone, till_number, description, settled_at
  ) values (
    public.new_reference('LP'), v_uid, p_rail,
    coalesce(p_category, case when v_till.vertical = 'SCHOOL_EDUPAY' then 'SCHOOL_FEE' when v_till.till_number is not null then 'MERCHANT_TILL' else 'SEND_MONEY' end::public.service_category),
    p_amount_tzs, v_rate, v_fee, p_amount_tzs - v_fee,
    v_status, p_customer_phone, v_till.till_number, nullif(btrim(p_description), ''),
    case when v_status = 'SUCCESS' then now() end
  ) returning * into v_tx;

  return v_tx;
end $$;

-- B2C disbursement (send money to a wallet).
create or replace function public.rail_disburse(
  p_rail public.payment_rail,
  p_amount_tzs bigint,
  p_recipient_phone text,
  p_description text default null
)
returns public.transactions
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_status public.transaction_status := public.rail_initial_status();
  v_tx public.transactions;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_amount_tzs is null or p_amount_tzs < 100 then raise exception 'Minimum amount is TZS 100' using errcode = '22023'; end if;
  if p_recipient_phone !~ '^\+255[0-9]{9}$' then raise exception 'Invalid phone number' using errcode = '22023'; end if;
  select phone into v_phone from public.profiles where id = v_uid;

  insert into public.transactions (
    reference, owner_id, rail, category, gross_amount_tzs, net_amount_tzs, status,
    customer_phone, recipient_phone, description, settled_at
  ) values (
    public.new_reference('LPB'), v_uid, p_rail, 'SEND_MONEY', p_amount_tzs, p_amount_tzs, v_status,
    v_phone, p_recipient_phone, nullif(btrim(p_description), ''),
    case when v_status = 'SUCCESS' then now() end
  ) returning * into v_tx;

  return v_tx;
end $$;

-- Wakala float top-up from a mobile wallet / card.
create or replace function public.wakala_top_up_float(
  p_rail public.payment_rail,
  p_amount_tzs bigint,
  p_funding_phone text
)
returns public.wakala_agents
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_agent public.wakala_agents;
  v_status public.transaction_status := public.rail_initial_status();
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_amount_tzs is null or p_amount_tzs < 1000 then raise exception 'Minimum top-up is TZS 1,000' using errcode = '22023'; end if;
  if p_funding_phone !~ '^\+255[0-9]{9}$' then raise exception 'Invalid phone number' using errcode = '22023'; end if;

  select * into v_agent from public.wakala_agents where owner_id = v_uid for update;
  if not found then raise exception 'No Wakala agent account' using errcode = 'P0002'; end if;

  insert into public.transactions (
    reference, owner_id, rail, category, gross_amount_tzs, net_amount_tzs, status,
    customer_phone, agent_code, description, settled_at
  ) values (
    public.new_reference('LPF'), v_uid, p_rail, 'SEND_MONEY', p_amount_tzs, p_amount_tzs, v_status,
    p_funding_phone, v_agent.agent_code, 'Float top-up', case when v_status = 'SUCCESS' then now() end
  );

  -- In live mode the float is credited by the rail webhook, not here.
  if v_status = 'SUCCESS' then
    update public.wakala_agents
       set float_balance_tzs = float_balance_tzs + p_amount_tzs, last_top_up_at = now()
     where agent_code = v_agent.agent_code
     returning * into v_agent;
  end if;

  return v_agent;
end $$;

-- Wakala voucher vend: debits float, credits commission, issues vouchers.
create or replace function public.wakala_vend_vouchers(
  p_network text,
  p_denomination_tzs integer,
  p_quantity integer,
  p_customer_phone text default null
)
returns setof public.vouchers
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_agent public.wakala_agents;
  v_total bigint;
  v_commission bigint;
  v_tx public.transactions;
  v_voucher public.vouchers;
  i integer;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if (public.setting('rail_mode') #>> '{}') = 'live' then
    raise exception 'Voucher supplier is not connected' using errcode = '0A000';
  end if;
  if p_network not in ('Vodacom', 'Yas', 'Airtel', 'Halotel') then raise exception 'Unknown network' using errcode = '22023'; end if;
  if p_denomination_tzs not in (500, 1000, 2000, 5000, 10000, 20000) then raise exception 'Unsupported denomination' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 100 then raise exception 'Quantity must be 1 to 100' using errcode = '22023'; end if;
  if p_customer_phone is not null and p_customer_phone !~ '^\+255[0-9]{9}$' then raise exception 'Invalid phone number' using errcode = '22023'; end if;

  select * into v_agent from public.wakala_agents where owner_id = v_uid for update;
  if not found then raise exception 'No Wakala agent account' using errcode = 'P0002'; end if;

  v_total := p_denomination_tzs::bigint * p_quantity;
  if v_agent.float_balance_tzs < v_total then raise exception 'Insufficient float' using errcode = '22023'; end if;
  v_commission := round(v_total * (public.setting('wakala_commission_percent') #>> '{}')::numeric / 100);

  insert into public.transactions (
    reference, owner_id, rail, category, gross_amount_tzs, net_amount_tzs, status,
    customer_phone, agent_code, description, settled_at
  ) values (
    public.new_reference('LPV'), v_uid, 'MPESA', 'VIRTUAL_VOUCHER', v_total, v_total, 'SUCCESS',
    coalesce(p_customer_phone, (select phone from public.profiles where id = v_uid)),
    v_agent.agent_code, p_quantity || ' x ' || p_network || ' ' || p_denomination_tzs, now()
  ) returning * into v_tx;

  update public.wakala_agents
     set float_balance_tzs = float_balance_tzs - v_total,
         commission_earned_tzs = commission_earned_tzs + v_commission,
         total_vouchers_vended = total_vouchers_vended + p_quantity
   where agent_code = v_agent.agent_code;

  for i in 1..p_quantity loop
    insert into public.vouchers (serial_number, pin_masked, denomination_tzs, network, status, agent_code, transaction_id, sold_to_phone)
    values (
      'SN-' || upper(left(p_network, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      (1000 + floor(random() * 9000))::int || '-****-' || (1000 + floor(random() * 9000))::int,
      p_denomination_tzs, p_network,
      case when p_customer_phone is not null then 'SOLD' else 'AVAILABLE' end,
      v_agent.agent_code, v_tx.id, p_customer_phone
    )
    returning * into v_voucher;
    return next v_voucher;
  end loop;
  return;
end $$;

-- Merchant checkout link for one of the caller's Tills.
create or replace function public.merchant_create_checkout(
  p_till_number text,
  p_amount_tzs bigint,
  p_reference text
)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not exists (select 1 from public.merchant_tills where till_number = p_till_number and owner_id = v_uid) then
    raise exception 'Till not found' using errcode = 'P0002';
  end if;
  if p_amount_tzs is null or p_amount_tzs < 100 then raise exception 'Minimum amount is TZS 100' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reference, ''))) = 0 then raise exception 'Reference is required' using errcode = '22023'; end if;

  insert into public.checkout_links (till_number, amount_tzs, reference, created_by)
  values (p_till_number, p_amount_tzs, btrim(p_reference), v_uid)
  returning id into v_id;

  return (public.setting('checkout_base_url') #>> '{}') || '/' || v_id;
end $$;

-- Stakeholder walkthrough: switch own role (and provision Till / Agent code once).
create or replace function public.demo_switch_role(
  p_role public.user_role,
  p_vertical public.merchant_vertical default null
)
returns public.profiles
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if coalesce((public.setting('demo_role_switch'))::boolean, false) is not true then
    raise exception 'Role switching is disabled' using errcode = '42501';
  end if;

  update public.profiles
     set role = p_role,
         merchant_vertical = case when p_role = 'MERCHANT' then coalesce(p_vertical, merchant_vertical, 'ECOMMERCE') end,
         updated_at = now()
   where id = v_uid
   returning * into v_profile;

  perform public.provision_role_assets(v_profile);

  if p_role = 'MERCHANT' and p_vertical is not null then
    update public.merchant_tills set vertical = p_vertical where owner_id = v_uid;
  end if;

  return v_profile;
end $$;

-- Is the role switcher enabled? (readable before choosing to show the control)
create or replace function public.demo_role_switch_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((public.setting('demo_role_switch'))::boolean, false)
$$;

-- ---------------------------------------------------------------------------
-- 9. Function privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.rail_collect(public.payment_rail, bigint, text, public.service_category, text, text),
  public.rail_disburse(public.payment_rail, bigint, text, text),
  public.wakala_top_up_float(public.payment_rail, bigint, text),
  public.wakala_vend_vouchers(text, integer, integer, text),
  public.merchant_create_checkout(text, bigint, text),
  public.demo_switch_role(public.user_role, public.merchant_vertical),
  public.demo_role_switch_enabled(),
  public.setting(text)
to authenticated;
