-- DPMB Chytač – tabulka pro veřejně sdílená spatření.
-- Spusť jednou v Supabase SQL Editoru projektu gxqgwyiluyfppapjjlhn.
-- Soukromá místní sbírka se do této tabulky automaticky nekopíruje.

create table if not exists public.public_sightings (
  id uuid primary key default gen_random_uuid(),
  username varchar(24) not null,
  avatar text not null default '🚎',
  avatar_color varchar(7) not null default '#a51f2b',
  accessory varchar(16) not null default 'none',
  vehicle_type varchar(16) not null,
  model varchar(80) not null,
  fleet_number varchar(12) not null,
  place varchar(100) not null default '',
  spotted_on timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint public_sightings_type_check
    check (vehicle_type in ('Tramvaj', 'Trolejbus', 'Autobus'))
);

create index if not exists public_sightings_created_at_idx
  on public.public_sightings (created_at desc);

create index if not exists public_sightings_fleet_number_idx
  on public.public_sightings (fleet_number);

create index if not exists public_sightings_username_idx
  on public.public_sightings (username);

alter table public.public_sightings enable row level security;

-- Veřejný klient nemá přímý přístup. Čtení i zápis zajišťuje Cloudflare Worker
-- pomocí SUPABASE_SERVICE_ROLE_KEY, který nikdy nesmí být v GitHubu.
revoke all on table public.public_sightings from anon, authenticated;
grant all on table public.public_sightings to service_role;
