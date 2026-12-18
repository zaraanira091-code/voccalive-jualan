-- ============================================================
-- supabase.sql  — jalankan SEKALI di Supabase > SQL Editor
-- ============================================================

-- 1) TABEL PRODUCTS
create table if not exists public.products (
  id          bigint generated always as identity primary key,
  name        text        not null,
  price       int         not null check (price >= 0),   -- harga promo
  orig_price  int         not null check (orig_price >= 0), -- harga coret
  stock       int         not null default 0 check (stock >= 0), -- tidak boleh minus
  emoji       text        not null default '🛍️',
  is_active   boolean     not null default true,
  updated_at  timestamptz not null default now()
);

-- 2) TABEL ORDERS
create table if not exists public.orders (
  id                 uuid primary key default gen_random_uuid(),
  order_id           text not null unique,               -- contoh VOC-20261217-0001
  product_id         bigint not null references public.products(id),
  product_name       text not null,
  variant            text,
  qty                int  not null check (qty > 0),
  price              int  not null,                      -- harga satuan saat checkout
  ongkir             int  not null,
  total              int  not null,
  customer_name      text not null,
  customer_phone     text not null,
  customer_address   text not null,
  status             text not null default 'PENDING_PAYMENT'
    check (status in ('PENDING_PAYMENT','WAITING_CONFIRMATION','PAID','REJECTED','EXPIRED')),
  qris_string        text,
  bukti_url          text,                               -- path file di bucket "bukti"
  bukti_uploaded_at  timestamptz,
  paid_at            timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- 3) INDEX (order_id sudah unik = otomatis ber-index)
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists orders_created_idx        on public.orders (created_at desc);

-- 4) UPDATE updated_at OTOMATIS
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_products_updated on public.products;
create trigger trg_products_updated before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_orders_updated on public.orders;
create trigger trg_orders_updated before update on public.orders
  for each row execute function public.set_updated_at();

-- 5) FUNGSI STOK ATOMIK (anti rebutan stok terakhir)
-- UPDATE ... WHERE stock >= qty dikunci per baris oleh PostgreSQL,
-- jadi 2 pembeli barengan untuk 1 stok terakhir: hanya 1 yang berhasil.
create or replace function public.reserve_stock(p_id bigint, p_qty int)
returns boolean language plpgsql as $$
declare n int;
begin
  update public.products
     set stock = stock - p_qty
   where id = p_id and is_active and stock >= p_qty;
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function public.release_stock(p_id bigint, p_qty int)
returns void language sql as $$
  update public.products set stock = stock + p_qty where id = p_id;
$$;

-- 6) KEAMANAN: nyalakan RLS tanpa policy => kunci Public/anon TIDAK bisa baca/tulis.
-- Backend memakai Secret key (service_role) yang otomatis melewati RLS.
alter table public.products enable row level security;
alter table public.orders   enable row level security;
revoke execute on function public.reserve_stock(bigint,int) from public, anon, authenticated;
revoke execute on function public.release_stock(bigint,int) from public, anon, authenticated;

-- 7) 6 PRODUK CONTOH (id 1-6, SAMA dengan produk bawaan host.html). Edit nanti di Table Editor.
insert into public.products (name, price, orig_price, stock, emoji) values
 ('Powerbank Mini 10000mAh',                 129000, 189000, 24, '🔋'),
 ('Powerbank Elektrik Fast Charge 20000mAh', 239000, 329000, 15, '⚡'),
 ('Kabel Data Type-C Braided 1m',             29000,  59000, 60, '🔌'),
 ('Charger GaN 65W Dual Port',               169000, 249000, 18, '🔆'),
 ('Earphone Bluetooth TWS',                  119000, 199000, 30, '🎧'),
 ('Holder HP Magnetik Mobil',                 49000,  89000, 40, '📱');
