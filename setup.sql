-- Run this once in Supabase: SQL Editor > New query > paste > Run

create table products (
  id bigint generated always as identity primary key,
  name text not null,
  storage text not null,
  price numeric,
  stock int not null default 0,
  sort int not null default 0
);

create table orders (
  id bigint generated always as identity primary key,
  reference text unique not null,
  customer_name text not null,
  phone text not null,
  items jsonb not null,
  total numeric not null,
  status text not null default 'Pending' check (status in ('Pending','Verified','Rejected')),
  proof_path text,
  created_at timestamptz not null default now()
);

create table admins (user_id uuid primary key references auth.users on delete cascade);

alter table products enable row level security;
alter table orders   enable row level security;
alter table admins   enable row level security;

create function is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

-- Products: everyone can read, only admins can change
create policy "anyone reads products" on products for select to anon, authenticated using (true);
create policy "admin manages products" on products for all to authenticated
  using (is_admin()) with check (is_admin());

-- Orders: only admins can read or update. Customers create orders through place_order() only.
create policy "admin reads orders"   on orders for select to authenticated using (is_admin());
create policy "admin updates orders" on orders for update to authenticated
  using (is_admin()) with check (is_admin());

-- Customers place orders here; the price is calculated on the server so it can't be tampered with
create function place_order(p_name text, p_phone text, p_items jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare it jsonb; prod products%rowtype; q int; total numeric := 0; lines jsonb := '[]'; ref text;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(p_name) > 100 then
    raise exception 'Please enter your name.'; end if;
  if length(regexp_replace(coalesce(p_phone,''), '\D', '', 'g')) < 9 then
    raise exception 'Please enter a valid phone number.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 20 then
    raise exception 'Your bag is empty.'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::int;
    if q is null or q < 1 or q > 10 then raise exception 'Invalid quantity.'; end if;
    select * into prod from products where id = (it->>'id')::bigint for update;
    if not found or prod.price is null or prod.price <= 0 then raise exception 'An item is unavailable.'; end if;
    if prod.stock < q then raise exception '% is out of stock.', prod.name; end if;
    update products set stock = stock - q where id = prod.id;
    total := total + prod.price * q;
    lines := lines || jsonb_build_object('id', prod.id, 'name', prod.name, 'storage', prod.storage, 'price', prod.price, 'qty', q);
  end loop;

  ref := 'SIY' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  insert into orders (reference, customer_name, phone, items, total)
  values (ref, trim(p_name), trim(p_phone), lines, total);
  return json_build_object('reference', ref, 'total', total);
end $$;

-- Links an uploaded proof file to its order (once only)
create function attach_proof(p_ref text, p_path text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update orders set proof_path = p_path
  where reference = p_ref and proof_path is null and status = 'Pending'
    and p_path like p_ref || '/%';
  return found;
end $$;

-- True while an order exists and has no proof yet (used to guard uploads)
create function order_open(p_ref text) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from orders where reference = p_ref and proof_path is null and status = 'Pending')
$$;

-- Rejected orders put their stock back
create function restore_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb;
begin
  if new.status = 'Rejected' and old.status <> 'Rejected' then
    for it in select * from jsonb_array_elements(new.items) loop
      update products set stock = stock + (it->>'qty')::int where id = (it->>'id')::bigint;
    end loop;
  end if;
  return new;
end $$;
create trigger orders_restore_stock after update on orders
  for each row execute function restore_stock();

-- Private bucket for proof of payment (5 MB, images and PDF only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 5242880, array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;

create policy "customers upload proof" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'proofs' and public.order_open((storage.foldername(name))[1]));
create policy "admin reads proof" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and public.is_admin());

-- Your phones (set prices and stock in the admin dashboard)
insert into products (name, storage, sort) values
  ('iPhone 13', '128GB', 1), ('iPhone 14', '128GB', 2), ('iPhone 15', '128GB', 3),
  ('iPhone 15 Pro', '256GB', 4), ('iPhone 16 Pro', '256GB', 5), ('iPhone 17 Pro', '256GB', 6);
