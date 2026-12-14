-- Abo-Radar: Datenbankschema für Supabase
-- Sync ohne Benutzerkonten: Geräte werden über ein geheimes Token einem "Tresor" (vault) zugeordnet.
-- Zugriff erfolgt ausschließlich über die RPC-Funktionen unten (security definer).
-- Im Supabase-SQL-Editor komplett ausführen; mehrfaches Ausführen ist unkritisch.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

-- Ein Tresor bündelt alle Abos der verbundenen Geräte
create table if not exists public.vaults (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

-- Geräte: gespeichert wird nur der SHA-256-Hash des Tokens
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.vaults (id) on delete cascade,
  token_hash text unique not null,
  label text,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);

create index if not exists devices_vault_idx on public.devices (vault_id);

-- Abos als JSON; updated_at in Millisekunden (vom Client), deleted = Löschmarkierung
create table if not exists public.subscriptions (
  vault_id uuid not null references public.vaults (id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (vault_id, id)
);

create index if not exists subscriptions_vault_updated_idx
  on public.subscriptions (vault_id, updated_at);

-- Kurzlebige Kopplungscodes (einmalig, 10 Minuten gültig)
create table if not exists public.pair_codes (
  code text primary key,
  vault_id uuid not null references public.vaults (id) on delete cascade,
  expires_at timestamptz not null
);

-- Einstellungen pro Tresor (z. B. KI-Anbieter inkl. API-Schlüssel), als JSON.
-- Achtung: liegt im Klartext vor, geschützt nur durch das Geräte-Token.
create table if not exists public.vault_settings (
  vault_id uuid primary key references public.vaults (id) on delete cascade,
  data jsonb not null default '{}',
  updated_at bigint not null default 0
);

-- ---------------------------------------------------------------------------
-- Zugriffsschutz: RLS an, keine Policies -> anon kann Tabellen nicht direkt lesen
-- ---------------------------------------------------------------------------

alter table public.vaults enable row level security;
alter table public.devices enable row level security;
alter table public.subscriptions enable row level security;
alter table public.pair_codes enable row level security;
alter table public.vault_settings enable row level security;

revoke all on table public.vaults, public.devices, public.subscriptions, public.pair_codes,
  public.vault_settings
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Interne Hilfsfunktion: Token -> Tresor (nicht für anon freigegeben)
-- ---------------------------------------------------------------------------

create or replace function public._vault_for(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid;
begin
  update public.devices d
     set last_seen = now()
   where d.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  returning d.vault_id into v_vault;

  if v_vault is null then
    raise exception 'invalid_token';
  end if;
  return v_vault;
end;
$$;

revoke all on function public._vault_for(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Öffentliche RPC-Funktionen
-- ---------------------------------------------------------------------------

-- Neuen Tresor + erstes Gerät anlegen (Token wird vom Client erzeugt)
create or replace function public.create_vault(p_token text, p_label text default null)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid;
begin
  if p_token is null or length(p_token) < 32 then
    raise exception 'token_too_short';
  end if;

  insert into public.vaults default values returning id into v_vault;
  insert into public.devices (vault_id, token_hash, label, last_seen)
  values (v_vault,
          encode(extensions.digest(p_token, 'sha256'), 'hex'),
          left(p_label, 100),
          now());
end;
$$;

-- Geänderte Abos seit p_since (Millisekunden) abrufen
create or replace function public.list_subs(p_token text, p_since bigint default 0)
returns table (id text, data jsonb, updated_at bigint, deleted boolean)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
begin
  return query
    select s.id, s.data, s.updated_at, s.deleted
      from public.subscriptions s
     where s.vault_id = v_vault
       and s.updated_at > coalesce(p_since, 0)
     order by s.updated_at;
end;
$$;

-- Abo speichern; neuere Version gewinnt (last write wins)
create or replace function public.upsert_sub(
  p_token text,
  p_id text,
  p_data jsonb,
  p_updated_at bigint,
  p_deleted boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
begin
  if p_id is null or length(p_id) = 0 or length(p_id) > 64 then
    raise exception 'invalid_id';
  end if;
  if p_data is null or octet_length(p_data::text) > 8192 then
    raise exception 'data_too_large';
  end if;
  if p_updated_at is null then
    raise exception 'invalid_updated_at';
  end if;

  insert into public.subscriptions as s (vault_id, id, data, updated_at, deleted)
  values (v_vault, p_id, p_data, p_updated_at, coalesce(p_deleted, false))
  on conflict (vault_id, id) do update
     set data = excluded.data,
         updated_at = excluded.updated_at,
         deleted = excluded.deleted
   where excluded.updated_at >= s.updated_at;
end;
$$;

-- Kopplungscode erzeugen (8 Zeichen, 10 Minuten gültig)
create or replace function public.create_pair_code(p_token text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  i int;
begin
  -- abgelaufene Codes aufräumen
  delete from public.pair_codes where expires_at < now();

  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      -- 256 ist durch 32 teilbar -> gleichverteilt
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.pair_codes pc where pc.code = v_code);
  end loop;

  insert into public.pair_codes (code, vault_id, expires_at)
  values (v_code, v_vault, now() + interval '10 minutes');

  return v_code;
end;
$$;

-- Kopplungscode einlösen: neues Gerät im selben Tresor, liefert dessen Token
create or replace function public.claim_pair_code(p_code text, p_label text default null)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_vault uuid;
  v_token text;
begin
  -- Code einmalig verbrauchen (nur wenn noch gültig)
  delete from public.pair_codes pc
   where pc.code = v_code
     and pc.expires_at > now()
  returning pc.vault_id into v_vault;

  if v_vault is null then
    raise exception 'invalid_code';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.devices (vault_id, token_hash, label, last_seen)
  values (v_vault,
          encode(extensions.digest(v_token, 'sha256'), 'hex'),
          left(p_label, 100),
          now());

  return v_token;
end;
$$;

-- Alle Geräte des eigenen Tresors auflisten
create or replace function public.list_devices(p_token text)
returns table (id uuid, label text, created_at timestamptz, last_seen timestamptz, is_current boolean)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
  v_hash text := encode(extensions.digest(p_token, 'sha256'), 'hex');
begin
  return query
    select d.id, d.label, d.created_at, d.last_seen, (d.token_hash = v_hash)
      from public.devices d
     where d.vault_id = v_vault
     order by d.created_at;
end;
$$;

-- Gerät entfernen (nur innerhalb des eigenen Tresors)
create or replace function public.remove_device(p_token text, p_device_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
begin
  delete from public.devices d
   where d.id = p_device_id
     and d.vault_id = v_vault;
end;
$$;

-- Einstellungen des Tresors abrufen (keine Zeile, falls noch nichts gespeichert)
create or replace function public.get_settings(p_token text)
returns table (data jsonb, updated_at bigint)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
begin
  return query
    select vs.data, vs.updated_at
      from public.vault_settings vs
     where vs.vault_id = v_vault;
end;
$$;

-- Einstellungen speichern; neuere Version gewinnt (last write wins)
create or replace function public.set_settings(p_token text, p_data jsonb, p_updated_at bigint)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vault uuid := public._vault_for(p_token);
begin
  if p_data is null or octet_length(p_data::text) > 16384 then
    raise exception 'data_too_large';
  end if;
  if p_updated_at is null then
    raise exception 'invalid_updated_at';
  end if;

  insert into public.vault_settings as vs (vault_id, data, updated_at)
  values (v_vault, p_data, p_updated_at)
  on conflict (vault_id) do update
     set data = excluded.data,
         updated_at = excluded.updated_at
   where excluded.updated_at >= vs.updated_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rechte: nur die öffentlichen RPCs für anon/authenticated freigeben
-- ---------------------------------------------------------------------------

revoke all on function public.create_vault(text, text) from public;
revoke all on function public.list_subs(text, bigint) from public;
revoke all on function public.upsert_sub(text, text, jsonb, bigint, boolean) from public;
revoke all on function public.create_pair_code(text) from public;
revoke all on function public.claim_pair_code(text, text) from public;
revoke all on function public.list_devices(text) from public;
revoke all on function public.remove_device(text, uuid) from public;
revoke all on function public.get_settings(text) from public;
revoke all on function public.set_settings(text, jsonb, bigint) from public;

grant execute on function public.create_vault(text, text) to anon, authenticated;
grant execute on function public.list_subs(text, bigint) to anon, authenticated;
grant execute on function public.upsert_sub(text, text, jsonb, bigint, boolean) to anon, authenticated;
grant execute on function public.create_pair_code(text) to anon, authenticated;
grant execute on function public.claim_pair_code(text, text) to anon, authenticated;
grant execute on function public.list_devices(text) to anon, authenticated;
grant execute on function public.remove_device(text, uuid) to anon, authenticated;
grant execute on function public.get_settings(text) to anon, authenticated;
grant execute on function public.set_settings(text, jsonb, bigint) to anon, authenticated;
