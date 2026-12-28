-- Run once after schema.sql (safe to re-run). Your current PIN becomes the MANAGER PIN.
alter table public.products add column if not exists offer_ends timestamptz;
alter table public.config add column if not exists worker_hash text;
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('category','brand','banner','coupon','prize')),
  name text not null, image text default '', value numeric default 0,
  visible boolean default true, sort int default 0);
create table if not exists public.settings (id int primary key default 1, data jsonb not null);
insert into public.settings values (1, '{"name":"محل السيد صلاح","color":"#0F6E6A","accent":"#F7942A","plays":1,"wheel_on":false}')
on conflict do nothing;
create table if not exists public.spins (device text primary key, n int not null);
create table if not exists public.tickets (name text primary key, at timestamptz default now());

insert into public.items (kind, name, sort)
select 'category', c, i from unnest(array['الأجهزة المحمولة','الشاشات','الملحقات','الأجهزة اللوحية','أخرى']) with ordinality t(c, i)
where not exists (select 1 from public.items where kind = 'category');
insert into public.items (kind, name)
select distinct 'brand', brand from public.products
where brand <> '' and not exists (select 1 from public.items where kind = 'brand');

alter table public.items enable row level security;
alter table public.settings enable row level security;
alter table public.spins enable row level security;
alter table public.tickets enable row level security;
drop policy if exists "read items" on public.items;
create policy "read items" on public.items for select using (kind <> 'coupon');
drop policy if exists "read settings" on public.settings;
create policy "read settings" on public.settings for select using (true);
revoke all on public.spins, public.tickets from anon, authenticated;
revoke insert, update, delete, truncate on public.items, public.settings from anon, authenticated;
grant select on public.items, public.settings to anon, authenticated;

create or replace function public.role_of(p_pin text) returns text
language sql security definer set search_path = public, extensions as $$
  select case when pin_hash = crypt(p_pin, pin_hash) then 'admin'
              when worker_hash = crypt(p_pin, worker_hash) then 'worker' end from config where id = 1 $$;

create or replace function public.need(p_pin text, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r text := role_of(p_pin);
begin
  if r is null or (p_admin and r <> 'admin') then raise exception 'غير مسموح'; end if;
end $$;

create or replace function public.save_row(p_pin text, p_table text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare pr products; it items;
begin
  if p_table = 'products' then
    perform need(p_pin, false);
    pr := jsonb_populate_record(null::products, p);
    pr.id := coalesce(pr.id, gen_random_uuid()); pr.brand := coalesce(pr.brand, '');
    pr.image := coalesce(pr.image, ''); pr.featured := coalesce(pr.featured, false);
    insert into products select pr.* on conflict (id) do update set
      (name, brand, category, price, old_price, stock, image, featured, offer_ends) =
      (excluded.name, excluded.brand, excluded.category, excluded.price, excluded.old_price,
       excluded.stock, excluded.image, excluded.featured, excluded.offer_ends);
  else
    it := jsonb_populate_record(null::items, p);
    perform need(p_pin, it.kind in ('category','brand'));
    it.id := coalesce(it.id, gen_random_uuid()); it.image := coalesce(it.image, '');
    it.value := coalesce(it.value, 0); it.visible := coalesce(it.visible, true); it.sort := coalesce(it.sort, 0);
    insert into items select it.* on conflict (id) do update set
      (name, image, value, visible, sort) = (excluded.name, excluded.image, excluded.value, excluded.visible, excluded.sort)
      where items.kind = excluded.kind;
  end if;
end $$;

create or replace function public.delete_row(p_pin text, p_table text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_table = 'products' then perform need(p_pin, true); delete from products where id = p_id;
  else
    perform need(p_pin, exists(select 1 from items where id = p_id and kind in ('category','brand')));
    delete from items where id = p_id;
  end if;
end $$;

create or replace function public.save_settings(p_pin text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need(p_pin, false);
  if role_of(p_pin) = 'worker' then
    select coalesce(jsonb_object_agg(key, value), '{}') into p from jsonb_each(p)
    where key in ('ticker','wheel_on','plays');
  end if;
  update settings set data = data || p where id = 1;
end $$;

create or replace function public.set_pins(p_pin text, p_admin text, p_worker text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform need(p_pin, true);
  if (p_admin <> '' and length(p_admin) < 8) or (p_worker <> '' and length(p_worker) < 8) then
    raise exception 'الرمز 8 خانات على الأقل'; end if;
  if p_admin <> '' then update config set pin_hash = crypt(p_admin, gen_salt('bf')) where id = 1; end if;
  if p_worker <> '' then update config set worker_hash = crypt(p_worker, gen_salt('bf')) where id = 1; end if;
end $$;

create or replace function public.list_coupons(p_pin text) returns setof public.items
language plpgsql security definer set search_path = public as $$
begin perform need(p_pin, false); return query select * from items where kind = 'coupon'; end $$;

create or replace function public.check_coupon(p_code text) returns numeric
language sql security definer set search_path = public as $$
  select value from items where kind = 'coupon' and visible and upper(name) = upper(trim(p_code)) limit 1 $$;

create or replace function public.spin(p_device text) returns text
language plpgsql security definer set search_path = public as $$
declare s jsonb; used int; prize text;
begin
  select data into s from settings where id = 1;
  if not coalesce((s->>'wheel_on')::boolean, false) then raise exception 'العجلة متوقفة'; end if;
  insert into spins values (p_device, 1) on conflict (device) do update set n = spins.n + 1 returning n into used;
  if used > coalesce((s->>'plays')::int, 1) then raise exception 'انتهت محاولاتك'; end if;
  select name into prize from items where kind = 'prize' and visible and value > 0
  order by -ln(1 - random()) / value limit 1;
  if prize is null then raise exception 'لا توجد جوائز'; end if;
  return prize;
end $$;

-- image uploads: a one-time ticket is issued only to a valid PIN
create or replace function public.upload_ticket(p_pin text) returns text
language plpgsql security definer set search_path = public as $$
declare f text := gen_random_uuid() || '.jpg';
begin perform need(p_pin, false); insert into tickets (name) values (f); return f; end $$;
create or replace function public.ticket_ok(p_name text) returns boolean
language sql security definer set search_path = public as $$
  select exists(select 1 from tickets where name = p_name and at > now() - interval '10 minutes') $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 3145728, '{image/jpeg}')
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = '{image/jpeg}';
drop policy if exists "ticket upload" on storage.objects;
create policy "ticket upload" on storage.objects for insert to anon, authenticated
with check (bucket_id = 'products' and public.ticket_ok(name));

drop function if exists public.save_product(text, jsonb);
drop function if exists public.delete_product(text, uuid);
drop function if exists public.check_pin(text);
grant execute on all functions in schema public to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['items','settings'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
