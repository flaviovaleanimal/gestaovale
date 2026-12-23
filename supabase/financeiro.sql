-- Financeiro (Empresa + Pessoal): tabelas novas, sem mexer nas existentes.
-- Empresa  -> só administradores (private.is_admin()).
-- Pessoal  -> só o usuário que criou o registro (dono = auth.uid()); nem outro administrador vê.

create or replace function private.fin_ok(p_escopo text, p_dono uuid) returns boolean
language sql stable set search_path to '' as $$
  select (select private.is_allowed()) and (
    (p_escopo = 'pessoal' and p_dono = (select auth.uid()))
    or (p_escopo = 'empresa' and (select private.is_admin()))
  );
$$;
revoke all on function private.fin_ok(text, uuid) from public, anon;
grant execute on function private.fin_ok(text, uuid) to authenticated;

create table public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  escopo text not null check (escopo in ('empresa','pessoal')),
  dono uuid not null default auth.uid(),
  nome text not null,
  tipo text not null check (tipo in ('receita','despesa')),
  criado_em timestamptz not null default now()
);
create table public.fin_cartoes (
  id uuid primary key default gen_random_uuid(),
  escopo text not null check (escopo in ('empresa','pessoal')),
  dono uuid not null default auth.uid(),
  nome text not null,
  limite numeric(14,2) not null default 0,
  dia_fechamento int check (dia_fechamento between 1 and 31),
  dia_vencimento int check (dia_vencimento between 1 and 31),
  criado_em timestamptz not null default now()
);
create table public.fin_transacoes (
  id uuid primary key default gen_random_uuid(),
  escopo text not null check (escopo in ('empresa','pessoal')),
  dono uuid not null default auth.uid(),
  data date not null,
  descricao text not null,
  categoria_id uuid references public.fin_categorias(id) on delete set null,
  tipo text not null check (tipo in ('receita','despesa')),
  valor numeric(14,2) not null check (valor > 0),
  situacao text not null default 'pendente' check (situacao in ('pago','pendente')),
  pago_com text,
  cartao_id uuid references public.fin_cartoes(id) on delete set null,
  repeticao text not null default 'unica' check (repeticao in ('unica','fixa','parcelada')),
  grupo_id uuid,
  parcela_n int,
  parcela_total int,
  criado_em timestamptz not null default now()
);
create index fin_transacoes_idx on public.fin_transacoes (escopo, dono, data);
create index fin_transacoes_grupo_idx on public.fin_transacoes (grupo_id);
create index fin_transacoes_cat_idx on public.fin_transacoes (categoria_id);
create index fin_transacoes_cartao_idx on public.fin_transacoes (cartao_id);
create index fin_categorias_idx on public.fin_categorias (escopo, dono);
create index fin_cartoes_idx on public.fin_cartoes (escopo, dono);

alter table public.fin_categorias enable row level security;
alter table public.fin_cartoes enable row level security;
alter table public.fin_transacoes enable row level security;

create policy fin_cat_all on public.fin_categorias for all to authenticated
  using ((select private.fin_ok(escopo, dono))) with check ((select private.fin_ok(escopo, dono)));
create policy fin_car_all on public.fin_cartoes for all to authenticated
  using ((select private.fin_ok(escopo, dono))) with check ((select private.fin_ok(escopo, dono)));
create policy fin_tra_all on public.fin_transacoes for all to authenticated
  using ((select private.fin_ok(escopo, dono))) with check ((select private.fin_ok(escopo, dono)));

revoke all on public.fin_categorias, public.fin_cartoes, public.fin_transacoes from anon, public;
grant select, insert, update, delete on public.fin_categorias, public.fin_cartoes, public.fin_transacoes to authenticated;
