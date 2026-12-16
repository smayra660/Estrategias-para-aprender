create extension if not exists pgcrypto with schema extensions;

create table if not exists public.access_codes (
  code_hash text primary key,
  email text not null,
  active boolean not null default true,
  redeemed_by uuid unique,
  created_at timestamptz not null default now()
);

alter table public.access_codes enable row level security;
revoke all on public.access_codes from anon, authenticated;

create or replace function public.redeem_access_code(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_email text := lower(btrim(auth.jwt() ->> 'email'));
begin
  if auth.uid() is null or current_email is null or btrim(coalesce(p_code, '')) = '' then
    return false;
  end if;

  update public.access_codes
  set redeemed_by = auth.uid()
  where code_hash = encode(extensions.digest(upper(btrim(p_code)), 'sha256'), 'hex')
    and lower(email) = current_email
    and active
    and redeemed_by is null;

  return found;
end;
$$;

create or replace function public.has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.access_codes
    where redeemed_by = auth.uid()
      and active
  );
$$;

revoke all on function public.redeem_access_code(text) from public, anon;
revoke all on function public.has_access() from public, anon;
grant execute on function public.redeem_access_code(text) to authenticated;
grant execute on function public.has_access() to authenticated;

-- Para emitir un código individual desde el SQL Editor, sustituye el correo
-- y el código aleatorio por los del comprador. Entrega el código al comprador
-- por un canal privado; la base de datos solo guardará su hash.
-- insert into public.access_codes (email, code_hash)
-- values (
--   lower('comprador@ejemplo.com'),
--   encode(extensions.digest(upper('CODIGO-ALEATORIO-LARGO'), 'sha256'), 'hex')
-- );
