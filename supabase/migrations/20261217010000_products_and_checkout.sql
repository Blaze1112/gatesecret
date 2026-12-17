-- Catálogo de produtos + cobrança iniciada pelo cliente (checkout).
--
-- Regra central: o PREÇO vem sempre do produto no servidor. O cliente escolhe
-- um produto, vê o preço e paga no próprio telemóvel. O backend nunca aceita
-- um valor enviado pelo cliente.
--
-- Aplicar: Supabase Dashboard > SQL Editor, ou `supabase db push`.

-- ---------------------------------------------------------------------------
-- 1. Produtos (pertencem a um comerciante = auth.users.id)
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  description text,
  price       numeric(12,2) not null check (price > 0),
  currency    text not null default 'MZN',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists products_merchant_idx on public.products (merchant_id);
create index if not exists products_active_idx on public.products (active);

-- ---------------------------------------------------------------------------
-- 2. Campos de checkout nas transações
-- ---------------------------------------------------------------------------
-- Numa venda: user_id = comerciante dono do produto, product_id = o produto,
-- customer_phone = número de quem paga, provider_ref = referência do provedor
-- de mobile money, amount = cópia do preço no momento da compra.
alter table public.transactions
  add column if not exists product_id     uuid references public.products(id),
  add column if not exists customer_phone text,
  add column if not exists provider_ref   text;

create unique index if not exists transactions_provider_ref_idx
  on public.transactions (provider_ref) where provider_ref is not null;

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
-- O backend usa a service role (contorna o RLS). Estas políticas protegem o
-- caso de alguém usar a chave anon diretamente a partir do browser.
alter table public.products enable row level security;

-- Qualquer pessoa pode ver os produtos ativos (vitrina pública da loja).
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (active = true);

-- O comerciante gere os seus próprios produtos.
drop policy if exists products_owner_all on public.products;
create policy products_owner_all on public.products
  for all using (auth.uid() = merchant_id) with check (auth.uid() = merchant_id);
