-- Coluna `type` nas transações + transferência atómica entre utilizadores.
--
-- Aplicar: Supabase Dashboard > SQL Editor (colar e executar)
--          ou `supabase db push` com o Supabase CLI.

-- ---------------------------------------------------------------------------
-- 1. Coluna type
-- ---------------------------------------------------------------------------
-- deposit/credit somam ao saldo; check é só um registo (valor 0);
-- os restantes (transfer, payment, withdrawal, fee) subtraem.
alter table public.transactions
  add column if not exists type text not null default 'payment';

create index if not exists transactions_user_status_idx
  on public.transactions (user_id, status);

-- ---------------------------------------------------------------------------
-- 2. Saldo de um utilizador (só transações concluídas)
-- ---------------------------------------------------------------------------
create or replace function public.user_balance(p_user uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(
    case
      when type in ('deposit', 'credit') then amount
      when type = 'check' then 0
      else -amount
    end
  ), 0)
  from public.transactions
  where user_id = p_user
    and status = 'completed'
$$;

-- ---------------------------------------------------------------------------
-- 3. Transferência: verifica saldo, debita o remetente e credita o destinatário
--    na mesma transação. Erros (mensagem da exceção):
--      INVALID_AMOUNT, RECIPIENT_NOT_FOUND, SELF_TRANSFER, INSUFFICIENT_FUNDS
-- ---------------------------------------------------------------------------
create or replace function public.transfer_funds(
  p_sender       uuid,
  p_target_email text,
  p_amount       numeric,
  p_currency     text default 'MZN',
  p_description  text default null
)
returns table (debit_id uuid, credit_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient    uuid;
  v_sender_email text;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select u.id into v_recipient
  from auth.users u
  where lower(u.email) = lower(trim(p_target_email));

  if v_recipient is null then
    raise exception 'RECIPIENT_NOT_FOUND';
  end if;

  if v_recipient = p_sender then
    raise exception 'SELF_TRANSFER';
  end if;

  -- Serializa as transferências do mesmo remetente: dois pedidos em simultâneo
  -- não podem gastar o mesmo saldo.
  perform pg_advisory_xact_lock(hashtextextended(p_sender::text, 0));

  if public.user_balance(p_sender) < p_amount then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  select u.email into v_sender_email from auth.users u where u.id = p_sender;

  insert into public.transactions (user_id, amount, currency, type, status, description)
  values (p_sender, p_amount, p_currency, 'transfer', 'completed',
          coalesce(p_description, 'Transferência para ' || p_target_email))
  returning id into debit_id;

  insert into public.transactions (user_id, amount, currency, type, status, description)
  values (v_recipient, p_amount, p_currency, 'credit', 'completed',
          'Transferência recebida de ' || coalesce(v_sender_email, 'utilizador'))
  returning id into credit_id;

  return next;
end;
$$;

-- Só o backend (service role) pode chamar estas funções: um cliente com a
-- chave anon não pode transferir em nome de outro utilizador.
revoke all on function public.user_balance(uuid) from public, anon, authenticated;
revoke all on function public.transfer_funds(uuid, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.user_balance(uuid) to service_role;
grant execute on function public.transfer_funds(uuid, text, numeric, text, text) to service_role;
