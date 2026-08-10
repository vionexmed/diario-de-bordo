-- ============================================================================
-- Diário de Bordo — estrutura no Supabase
--
-- Cole este arquivo inteiro no SQL Editor do Supabase e rode uma vez só.
--   Painel > SQL Editor > New query > colar > Run
--
-- É um diário só: a plataforma tem um barco, e quem abre o app cai nele.
--
-- Como a chave que o app carrega é pública (vai dentro do site), as tabelas
-- ficam FECHADAS: ninguém lê nem escreve nelas direto. Todo acesso passa pelas
-- funções abaixo, que são as únicas coisas abertas para essa chave.
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.barcos (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique,
  dados         jsonb not null default '{}'::jsonb,
  versao        bigint not null default 1,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Trava total: RLS ligado e nenhuma policy = nada entra e nada sai pela API REST.
alter table public.barcos enable row level security;
revoke all on public.barcos from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Comprovantes: a imagem de cada despesa, fora do jsonb do diário. O diário é
-- lido e regravado a cada sincronização; com as imagens dentro, o app baixaria
-- tudo de novo toda vez. Assim cada foto é buscada uma vez e fica no aparelho.
-- ---------------------------------------------------------------------------
create table if not exists public.comprovantes (
  barco_id  uuid not null references public.barcos(id) on delete cascade,
  entry_id  text not null,
  imagem    text not null,           -- base64 da imagem já reduzida pelo app
  mime      text not null default 'image/jpeg',
  bytes     int  not null default 0,
  criado_em timestamptz not null default now(),
  primary key (barco_id, entry_id)
);

alter table public.comprovantes enable row level security;
revoke all on public.comprovantes from anon, authenticated;

-- a linha única, criada aqui para nunca haver "e se não existir ainda"
insert into public.barcos (codigo, dados)
select 'DIARIO', '{}'::jsonb
where not exists (select 1 from public.barcos where codigo = 'DIARIO');

create or replace function public.diario_ler()
returns table (dados jsonb, versao bigint, atualizado_em timestamptz)
language sql
security definer
set search_path = public
as $$
  select b.dados, b.versao, b.atualizado_em
    from public.barcos b where b.codigo = 'DIARIO';
$$;

/* p_versao é a versão lida pelo aparelho: se alguém salvou no meio do caminho,
   recusa, e o app relê, mescla e tenta de novo. 0 força (depois da mesclagem). */
create or replace function public.diario_salvar(p_dados jsonb, p_versao bigint default 0)
returns table (ok boolean, versao bigint, atualizado_em timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare atual bigint;
begin
  select b.versao into atual from public.barcos b where b.codigo = 'DIARIO';
  if atual is null then return query select false, 0::bigint, null::timestamptz; return; end if;
  if p_versao <> 0 and p_versao <> atual then
    return query select false, atual, (select b.atualizado_em from public.barcos b where b.codigo = 'DIARIO');
    return;
  end if;
  return query
  update public.barcos b set dados = p_dados, versao = b.versao + 1, atualizado_em = now()
   where b.codigo = 'DIARIO'
  returning true, b.versao, b.atualizado_em;
end;
$$;

create or replace function public.foto_salvar(p_entry text, p_imagem text, p_mime text default 'image/jpeg')
returns table (ok boolean, bytes int)
language plpgsql
security definer
set search_path = public
as $$
declare bid uuid; tam int := length(coalesce(p_imagem, ''));
begin
  select b.id into bid from public.barcos b where b.codigo = 'DIARIO';
  if bid is null or tam = 0 or tam > 2800000 then return query select false, tam; return; end if;
  insert into public.comprovantes (barco_id, entry_id, imagem, mime, bytes)
  values (bid, p_entry, p_imagem, coalesce(p_mime, 'image/jpeg'), tam)
  on conflict (barco_id, entry_id) do update
    set imagem = excluded.imagem, mime = excluded.mime, bytes = excluded.bytes, criado_em = now();
  return query select true, tam;
end;
$$;

create or replace function public.foto_ler(p_entry text)
returns table (imagem text, mime text)
language sql security definer set search_path = public
as $$
  select c.imagem, c.mime from public.comprovantes c
    join public.barcos b on b.id = c.barco_id
   where b.codigo = 'DIARIO' and c.entry_id = p_entry;
$$;

create or replace function public.foto_apagar(p_entry text)
returns table (ok boolean)
language sql security definer set search_path = public
as $$
  delete from public.comprovantes c using public.barcos b
   where c.barco_id = b.id and b.codigo = 'DIARIO' and c.entry_id = p_entry
  returning true;
$$;

grant execute on function public.diario_ler()                        to anon, authenticated;
grant execute on function public.diario_salvar(jsonb, bigint)        to anon, authenticated;
grant execute on function public.foto_salvar(text, text, text)       to anon, authenticated;
grant execute on function public.foto_ler(text)                      to anon, authenticated;
grant execute on function public.foto_apagar(text)                   to anon, authenticated;
