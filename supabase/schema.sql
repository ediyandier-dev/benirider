-- Recados Benidorm · esquema de Supabase
-- Pégalo entero en Supabase → SQL Editor → Run.

create extension if not exists pgcrypto;

-- ---------- Tablas ----------
create table if not exists public.ayudantes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (char_length(nombre) between 1 and 80),
  telefono text not null check (char_length(telefono) between 9 and 20),
  zona text check (char_length(zona) <= 80),
  email text,
  telegram_chat_id text,            -- opcional: para avisos por Telegram
  aprobado boolean not null default false,
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create table if not exists public.coordinadores (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.recados (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default upper(encode(gen_random_bytes(6), 'hex')),
  creado timestamptz not null default now(),
  cliente_nombre text not null check (char_length(cliente_nombre) between 1 and 80),
  cliente_telefono text not null check (char_length(cliente_telefono) between 9 and 20),
  direccion text not null check (char_length(direccion) between 1 and 200),
  tipo text not null check (tipo in ('compra','farmacia','correos','gestion','acompanar','otro')),
  descripcion text not null check (char_length(descripcion) between 1 and 1000),
  cuando text not null default 'hoy' check (cuando in ('hoy','manana','otro')),
  estado text not null default 'pendiente'
    check (estado in ('pendiente','aceptado','en_camino','hecho','cobrado','cancelado')),
  ayudante_id uuid references public.ayudantes(id),
  aceptado_en timestamptz,
  hecho_en timestamptz,
  gastos numeric(10,2) check (gastos >= 0),
  tarifa numeric(10,2) check (tarifa >= 0),
  metodo_pago text check (metodo_pago in ('efectivo','bizum','tarjeta')),
  cobrado_en timestamptz
);
create index if not exists recados_estado_idx on public.recados (estado);
create index if not exists recados_ayudante_idx on public.recados (ayudante_id);

-- Aviso público y sin datos personales de cada recado nuevo (lo que ven los ayudantes en tiempo real)
create table if not exists public.avisos (
  recado_id uuid primary key references public.recados(id) on delete cascade,
  creado timestamptz not null default now()
);

-- ---------- Funciones auxiliares ----------
create or replace function public.es_coordinador() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from coordinadores where user_id = auth.uid());
$$;

create or replace function public.mi_ayudante_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from ayudantes where user_id = auth.uid() and aprobado and activo;
$$;

-- ---------- Seguridad (RLS) ----------
alter table public.ayudantes enable row level security;
alter table public.coordinadores enable row level security;
alter table public.recados enable row level security;
alter table public.avisos enable row level security;

drop policy if exists ayudantes_ver on public.ayudantes;
create policy ayudantes_ver on public.ayudantes for select to authenticated
  using (user_id = auth.uid() or public.es_coordinador());
drop policy if exists ayudantes_alta on public.ayudantes;
create policy ayudantes_alta on public.ayudantes for insert to authenticated
  with check (user_id = auth.uid() and aprobado = false);
drop policy if exists ayudantes_editar on public.ayudantes;
create policy ayudantes_editar on public.ayudantes for update to authenticated
  using (public.es_coordinador()) with check (public.es_coordinador());

drop policy if exists coord_ver on public.coordinadores;
create policy coord_ver on public.coordinadores for select to authenticated using (user_id = auth.uid());

-- Recados: el coordinador ve todo; el ayudante solo los suyos (los libres los ve por recados_disponibles())
drop policy if exists recados_ver on public.recados;
create policy recados_ver on public.recados for select to authenticated
  using (public.es_coordinador() or (ayudante_id is not null and ayudante_id = public.mi_ayudante_id()));
drop policy if exists recados_editar on public.recados;
create policy recados_editar on public.recados for update to authenticated
  using (public.es_coordinador()) with check (public.es_coordinador());

drop policy if exists avisos_ver on public.avisos;
create policy avisos_ver on public.avisos for select to authenticated
  using (public.mi_ayudante_id() is not null or public.es_coordinador());

-- ---------- Funciones que usa la app ----------

-- Cliente (sin cuenta) crea un recado y recibe su código de seguimiento
create or replace function public.crear_recado(
  p_nombre text, p_telefono text, p_direccion text, p_tipo text, p_descripcion text, p_cuando text
) returns table (id uuid, codigo text)
language plpgsql security definer set search_path = public as $$
declare r recados;
begin
  insert into recados (cliente_nombre, cliente_telefono, direccion, tipo, descripcion, cuando)
  values (trim(p_nombre), trim(p_telefono), trim(p_direccion), p_tipo, trim(p_descripcion), coalesce(p_cuando, 'hoy'))
  returning * into r;
  insert into avisos (recado_id) values (r.id);
  return query select r.id, r.codigo;
end $$;

-- Cliente consulta sus recados con los códigos guardados en su móvil
create or replace function public.ver_mis_recados(p_codigos text[])
returns table (id uuid, codigo text, creado timestamptz, tipo text, descripcion text, cuando text,
               estado text, gastos numeric, tarifa numeric, ayudante jsonb)
language sql stable security definer set search_path = public as $$
  select r.id, r.codigo, r.creado, r.tipo, r.descripcion, r.cuando, r.estado, r.gastos, r.tarifa,
         case when a.id is null then null else jsonb_build_object('nombre', a.nombre, 'telefono', a.telefono) end
  from recados r left join ayudantes a on a.id = r.ayudante_id
  where r.codigo = any (p_codigos[1:30])
  order by r.creado desc;
$$;

create or replace function public.cancelar_recado_cliente(p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update recados set estado = 'cancelado'
  where codigo = p_codigo and estado in ('pendiente','aceptado');
  return found;
end $$;

-- Ayudante: recados libres SIN dirección ni teléfono
create or replace function public.recados_disponibles()
returns table (id uuid, creado timestamptz, tipo text, descripcion text, cuando text)
language sql stable security definer set search_path = public as $$
  select r.id, r.creado, r.tipo, r.descripcion, r.cuando
  from recados r
  where r.estado = 'pendiente' and public.mi_ayudante_id() is not null
  order by r.creado desc;
$$;

-- Ayudante acepta: solo gana el primero
create or replace function public.aceptar_recado(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare yo uuid := public.mi_ayudante_id();
begin
  if yo is null then return false; end if;
  update recados set estado = 'aceptado', ayudante_id = yo, aceptado_en = now()
  where id = p_id and estado = 'pendiente';
  return found;
end $$;

-- Ayudante avanza su recado: aceptado → en_camino → hecho → cobrado (o lo devuelve)
create or replace function public.avanzar_recado(
  p_id uuid, p_estado text, p_gastos numeric default null, p_tarifa numeric default null, p_metodo text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare yo uuid := public.mi_ayudante_id(); actual text;
begin
  select estado into actual from recados where id = p_id and ayudante_id = yo for update;
  if actual is null then return false; end if;

  if p_estado = 'en_camino' and actual = 'aceptado' then
    update recados set estado = 'en_camino' where id = p_id;
  elsif p_estado = 'hecho' and actual = 'en_camino' then
    update recados set estado = 'hecho', hecho_en = now() where id = p_id;
  elsif p_estado = 'cobrado' and actual = 'hecho' then
    update recados set estado = 'cobrado', gastos = greatest(coalesce(p_gastos,0),0),
      tarifa = greatest(coalesce(p_tarifa,0),0), metodo_pago = coalesce(p_metodo,'efectivo'), cobrado_en = now()
    where id = p_id;
  elsif p_estado = 'pendiente' and actual in ('aceptado','en_camino') then
    update recados set estado = 'pendiente', ayudante_id = null, aceptado_en = null where id = p_id;
    update avisos set creado = now() where recado_id = p_id;
  else
    return false;
  end if;
  return true;
end $$;

-- ---------- Permisos ----------
revoke all on function public.crear_recado(text,text,text,text,text,text) from public;
grant execute on function public.crear_recado(text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.ver_mis_recados(text[]) to anon, authenticated;
grant execute on function public.cancelar_recado_cliente(text) to anon, authenticated;
revoke all on function public.recados_disponibles() from public, anon;
grant execute on function public.recados_disponibles() to authenticated;
revoke all on function public.aceptar_recado(uuid) from public, anon;
grant execute on function public.aceptar_recado(uuid) to authenticated;
revoke all on function public.avanzar_recado(uuid,text,numeric,numeric,text) from public, anon;
grant execute on function public.avanzar_recado(uuid,text,numeric,numeric,text) to authenticated;
grant execute on function public.es_coordinador() to authenticated;

-- ---------- Tiempo real ----------
do $$ begin
  alter publication supabase_realtime add table public.avisos;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.recados;
exception when duplicate_object then null; end $$;

-- ---------- Darte de alta como coordinador ----------
-- 1) Entra una vez en la app (pestaña Coordinador) con tu correo.
-- 2) Ejecuta esto cambiando el correo:
-- insert into public.coordinadores (user_id)
--   select id from auth.users where email = 'tu-correo@ejemplo.com';
