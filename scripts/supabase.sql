-- ============================================================================
-- Diário de Bordo — estrutura no Supabase
--
-- Cole este arquivo inteiro no SQL Editor do Supabase e rode uma vez só.
--   Painel > SQL Editor > New query > colar > Run
--
-- Como a chave que o app carrega é pública (vai dentro do site), a tabela fica
-- FECHADA: ninguém lê nem escreve nela direto. Todo acesso passa pelas funções
-- abaixo, e toda função exige o código do barco. Sem o código, não sai nada.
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
-- Código: 12 caracteres sem vogais (não forma palavra) e sem 0/O/1/I/L.
-- ---------------------------------------------------------------------------
create or replace function public.barco_codigo_novo()
returns text
language plpgsql
as $$
declare
  alfabeto text := '23456789BCDFGHJKMNPQRSTVWXZ';
  tentativa text;
  i int;
begin
  loop
    tentativa := '';
    for i in 1..12 loop
      tentativa := tentativa || substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1);
    end loop;
    exit when not exists (select 1 from public.barcos b where b.codigo = tentativa);
  end loop;
  return tentativa;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cria um barco e devolve o código gerado.
-- ---------------------------------------------------------------------------
create or replace function public.barco_criar(p_dados jsonb default '{}'::jsonb)
returns table (codigo text, versao bigint, atualizado_em timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  novo text := public.barco_codigo_novo();
begin
  return query
  insert into public.barcos (codigo, dados)
  values (novo, coalesce(p_dados, '{}'::jsonb))
  returning barcos.codigo, barcos.versao, barcos.atualizado_em;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lê o diário. Código errado devolve zero linhas (não diz se existe).
-- ---------------------------------------------------------------------------
create or replace function public.barco_ler(p_codigo text)
returns table (dados jsonb, versao bigint, atualizado_em timestamptz)
language sql
security definer
set search_path = public
as $$
  select b.dados, b.versao, b.atualizado_em
    from public.barcos b
   where b.codigo = upper(trim(p_codigo));
$$;

-- ---------------------------------------------------------------------------
-- Grava. p_versao é a versão que o aparelho tinha ao ler: se alguém salvou no
-- meio do caminho, a gravação é recusada e o app relê, mescla e tenta de novo.
-- Passar p_versao = 0 força a gravação (usado depois da mesclagem).
-- ---------------------------------------------------------------------------
create or replace function public.barco_salvar(
  p_codigo text,
  p_dados jsonb,
  p_versao bigint default 0
)
returns table (ok boolean, versao bigint, atualizado_em timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  atual bigint;
  cod text := upper(trim(p_codigo));
begin
  select b.versao into atual from public.barcos b where b.codigo = cod;
  if atual is null then
    return query select false, 0::bigint, null::timestamptz;
    return;
  end if;

  if p_versao <> 0 and p_versao <> atual then
    return query select false, atual, (select b.atualizado_em from public.barcos b where b.codigo = cod);
    return;
  end if;

  return query
  update public.barcos b
     set dados = p_dados,
         versao = b.versao + 1,
         atualizado_em = now()
   where b.codigo = cod
  returning true, b.versao, b.atualizado_em;
end;
$$;

-- ---------------------------------------------------------------------------
-- Só as funções ficam abertas para a chave pública do app.
-- ---------------------------------------------------------------------------
revoke all on function public.barco_codigo_novo() from public, anon, authenticated;

grant execute on function public.barco_criar(jsonb)               to anon, authenticated;
grant execute on function public.barco_ler(text)                  to anon, authenticated;
grant execute on function public.barco_salvar(text, jsonb, bigint) to anon, authenticated;

-- ============================================================================
-- Comprovantes: a imagem de cada despesa.
--
-- Ficam fora do jsonb do diário de propósito — o diário é lido e regravado a
-- cada sincronização, e carregar as fotos junto faria o app baixar tudo de novo
-- toda vez. Aqui cada foto é buscada uma vez e guardada no aparelho.
-- A trava é a mesma: tabela fechada, tudo pelas funções, toda função pede o
-- código do barco.
-- ============================================================================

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

create or replace function public.comprovante_salvar(
  p_codigo text, p_entry text, p_imagem text, p_mime text default 'image/jpeg'
)
returns table (ok boolean, bytes int)
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  tam int := length(coalesce(p_imagem, ''));
begin
  select b.id into bid from public.barcos b where b.codigo = upper(trim(p_codigo));
  if bid is null then return query select false, 0; return; end if;
  -- teto de ~2MB em base64: o app manda ~150KB, o resto é engano ou abuso
  if tam = 0 or tam > 2800000 then return query select false, tam; return; end if;

  insert into public.comprovantes (barco_id, entry_id, imagem, mime, bytes)
  values (bid, p_entry, p_imagem, coalesce(p_mime, 'image/jpeg'), tam)
  on conflict (barco_id, entry_id)
    do update set imagem = excluded.imagem, mime = excluded.mime,
                  bytes = excluded.bytes, criado_em = now();
  return query select true, tam;
end;
$$;

create or replace function public.comprovante_ler(p_codigo text, p_entry text)
returns table (imagem text, mime text)
language sql
security definer
set search_path = public
as $$
  select c.imagem, c.mime
    from public.comprovantes c
    join public.barcos b on b.id = c.barco_id
   where b.codigo = upper(trim(p_codigo)) and c.entry_id = p_entry;
$$;

/* Só os ids: o app descobre quais fotos existem sem baixar nenhuma. */
create or replace function public.comprovante_lista(p_codigo text)
returns table (entry_id text, bytes int)
language sql
security definer
set search_path = public
as $$
  select c.entry_id, c.bytes
    from public.comprovantes c
    join public.barcos b on b.id = c.barco_id
   where b.codigo = upper(trim(p_codigo));
$$;

create or replace function public.comprovante_apagar(p_codigo text, p_entry text)
returns table (ok boolean)
language sql
security definer
set search_path = public
as $$
  delete from public.comprovantes c
   using public.barcos b
   where c.barco_id = b.id and b.codigo = upper(trim(p_codigo)) and c.entry_id = p_entry
  returning true;
$$;

grant execute on function public.comprovante_salvar(text, text, text, text) to anon, authenticated;
grant execute on function public.comprovante_ler(text, text)                to anon, authenticated;
grant execute on function public.comprovante_lista(text)                    to anon, authenticated;
grant execute on function public.comprovante_apagar(text, text)             to anon, authenticated;
