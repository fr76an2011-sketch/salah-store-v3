-- Safe to run more than once. Keeps existing products and PIN.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null, brand text default '', category text not null,
  price int not null check (price >= 0), old_price int,
  stock int not null default 0 check (stock >= 0),
  image text default '', featured boolean default false
);
create table if not exists public.config (id int primary key default 1, pin_hash text not null);
insert into public.config values (1, extensions.crypt('1234', extensions.gen_salt('bf')))
on conflict (id) do nothing;

alter table public.products enable row level security;
alter table public.config enable row level security;

drop policy if exists "public read" on public.products;
create policy "public read" on public.products for select to anon, authenticated using (true);

revoke all on public.config from anon, authenticated;
revoke insert, update, delete, truncate on public.products from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.products to anon, authenticated;

create or replace function public.check_pin(p_pin text) returns boolean
language sql security definer set search_path = public, extensions as
$$ select exists(select 1 from config where pin_hash = crypt(p_pin, pin_hash)) $$;

create or replace function public.save_product(p_pin text, p jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not check_pin(p_pin) then raise exception 'Wrong PIN'; end if;
  insert into products (id, name, brand, category, price, old_price, stock, image, featured)
  values (coalesce((p->>'id')::uuid, gen_random_uuid()), p->>'name', p->>'brand', p->>'category',
    (p->>'price')::int, (p->>'old_price')::int, (p->>'stock')::int, p->>'image',
    coalesce((p->>'featured')::boolean, false))
  on conflict (id) do update set name = excluded.name, brand = excluded.brand,
    category = excluded.category, price = excluded.price, old_price = excluded.old_price,
    stock = excluded.stock, image = excluded.image, featured = excluded.featured;
end $$;

create or replace function public.delete_product(p_pin text, p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not check_pin(p_pin) then raise exception 'Wrong PIN'; end if;
  delete from products where id = p_id;
end $$;

grant execute on function public.check_pin(text), public.save_product(text, jsonb),
  public.delete_product(text, uuid) to anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
    and schemaname = 'public' and tablename = 'products') then
    alter publication supabase_realtime add table public.products;
  end if;
end $$;

notify pgrst, 'reload schema';
