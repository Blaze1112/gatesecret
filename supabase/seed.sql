-- Produtos de exemplo para testar a loja ponta a ponta.
--
-- Pré-requisito: já teres pelo menos um utilizador em auth.users (faz login
-- uma vez pela app, via OTP, para a tua conta ser criada).
--
-- Como usar:
--   1. Abre o Supabase Dashboard > SQL Editor.
--   2. (Opcional) troca o email abaixo pelo teu — o dono dos produtos.
--   3. Executa. Corre as migrações de supabase/migrations/ ANTES deste seed.
--
-- Seguro de repetir: não duplica produtos com o mesmo nome para o mesmo dono.

do $$
declare
  v_merchant uuid;
  -- Troca por um dos teus utilizadores, ou deixa null para usar o primeiro.
  v_email text := null;  -- ex.: 'root4you-gatedos7@gmail.com'
begin
  if v_email is not null then
    select id into v_merchant from auth.users where lower(email) = lower(v_email) limit 1;
  else
    select id into v_merchant from auth.users order by created_at asc limit 1;
  end if;

  if v_merchant is null then
    raise exception 'Nenhum utilizador em auth.users. Faz login uma vez pela app antes de correr o seed.';
  end if;

  insert into public.products (merchant_id, name, description, price, currency, active)
  select v_merchant, p.name, p.description, p.price, 'MZN', true
  from (values
    ('Recarga 10 MZN',        'Saldo de 10 meticais',              10.00),
    ('Recarga 50 MZN',        'Saldo de 50 meticais',              50.00),
    ('Pacote Dados 1GB',      'Internet 1GB válido 7 dias',        75.00),
    ('Pacote Dados 5GB',      'Internet 5GB válido 30 dias',      250.00),
    ('Assinatura Mensal',     'Acesso premium por 30 dias',       199.00),
    ('Bilhete Evento',        'Entrada simples',                  150.00)
  ) as p(name, description, price)
  where not exists (
    select 1 from public.products x
    where x.merchant_id = v_merchant and x.name = p.name
  );

  raise notice 'Produtos de exemplo criados para o utilizador %', v_merchant;
end $$;
