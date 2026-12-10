begin;

create table public.places (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users (id) on delete set null,
  name text not null check (btrim(name) <> ''),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180)
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  is_public boolean not null default false
);

create table public.collection_places (
  collection_id uuid not null references public.collections (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete restrict,
  visit_status text not null default 'want-to-try'
    check (visit_status in ('visited', 'want-to-try')),
  stars smallint check (stars between 1 and 5),
  note text,
  position integer not null default 0 check (position >= 0),
  primary key (collection_id, place_id),
  check (stars is null or visit_status = 'visited'),
  check (note is null or stars is not null)
);

create table public.forks (
  user_id uuid not null references auth.users (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete restrict,
  saved_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

create index places_owner_id_idx on public.places (owner_id);
create index collections_owner_id_idx on public.collections (owner_id);
create index collection_places_place_id_idx on public.collection_places (place_id);
create index collection_places_order_idx on public.collection_places (collection_id, position, place_id);
create index forks_place_id_idx on public.forks (place_id);
create index forks_saved_at_idx on public.forks (user_id, saved_at desc, place_id);

alter table public.places enable row level security;
alter table public.collections enable row level security;
alter table public.collection_places enable row level security;
alter table public.forks enable row level security;

revoke all on public.places, public.collections, public.collection_places, public.forks
  from public, anon, authenticated;

grant select (id, name, latitude, longitude) on public.places to anon;
grant select (id, title, is_public) on public.collections to anon;
grant select on public.collection_places to anon;

grant select on public.places, public.collections, public.collection_places, public.forks
  to authenticated;
grant insert (name, latitude, longitude), update (name, latitude, longitude)
  on public.places to authenticated;
grant insert (title, is_public), update (title, is_public), delete
  on public.collections to authenticated;
grant insert (collection_id, place_id, visit_status, stars, note, position),
  update (visit_status, stars, note, position), delete
  on public.collection_places to authenticated;

create schema forkstar_private;
revoke all on schema forkstar_private from public;
grant usage on schema forkstar_private to authenticated;

create function forkstar_private.current_account_id()
returns uuid
language sql stable security invoker
set search_path = ''
as $$
  select case
    when auth.jwt() ->> 'is_anonymous' = 'true' then null::uuid
    else auth.uid()
  end;
$$;

revoke all on function forkstar_private.current_account_id() from public, anon, authenticated;
grant execute on function forkstar_private.current_account_id() to authenticated;

-- The places read policy checks collection membership, so membership writes check ownership here.
create function forkstar_private.owns_place(p_place_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.places as p
    where p.id = p_place_id
      and p.owner_id = (select forkstar_private.current_account_id())
  );
$$;

revoke all on function forkstar_private.owns_place(uuid) from public, anon, authenticated;
grant execute on function forkstar_private.owns_place(uuid) to authenticated;

create policy collections_public_read on public.collections
  for select to anon, authenticated
  using (is_public);

create policy collections_owner_access on public.collections
  for all to authenticated
  using (owner_id = (select forkstar_private.current_account_id()))
  with check (owner_id = (select forkstar_private.current_account_id()));

create policy collection_places_public_read on public.collection_places
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.collections as c
      where c.id = collection_places.collection_id and c.is_public
    )
  );

create policy collection_places_owner_access on public.collection_places
  for all to authenticated
  using (
    exists (
      select 1
      from public.collections as c
      where c.id = collection_places.collection_id
        and c.owner_id = (select forkstar_private.current_account_id())
    )
  )
  with check (
    exists (
      select 1
      from public.collections as c
      where c.id = collection_places.collection_id
        and c.owner_id = (select forkstar_private.current_account_id())
    )
    and forkstar_private.owns_place(collection_places.place_id)
  );

create policy places_public_read on public.places
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.collection_places as cp
      join public.collections as c on c.id = cp.collection_id
      where cp.place_id = places.id and c.is_public
    )
  );

create policy places_owner_access on public.places
  for all to authenticated
  using (owner_id = (select forkstar_private.current_account_id()))
  with check (owner_id = (select forkstar_private.current_account_id()));

create policy forks_owner_read on public.forks
  for select to authenticated
  using (user_id = (select forkstar_private.current_account_id()));

create function forkstar_private.create_fork(p_collection_id uuid, p_place_id uuid)
returns table (place_id uuid, saved_at timestamptz)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  account_id uuid := forkstar_private.current_account_id();
begin
  if account_id is null then
    raise insufficient_privilege using message = 'Sign in to save a fork';
  end if;

  -- Keep the pin public through the insert, including under concurrent unpublishing.
  perform c.id
  from public.collections as c
  join public.collection_places as cp on cp.collection_id = c.id
  where c.id = p_collection_id and c.is_public and cp.place_id = p_place_id
  for share of c, cp;

  if not found then
    return;
  end if;

  insert into public.forks (user_id, place_id)
  values (account_id, p_place_id)
  on conflict on constraint forks_pkey do nothing;

  -- A separate statement sees the winning row after a concurrent insert commits.
  return query
  select f.place_id, f.saved_at
  from public.forks as f
  where f.user_id = account_id and f.place_id = p_place_id;
end;
$$;

revoke all on function forkstar_private.create_fork(uuid, uuid) from public, anon, authenticated;
grant execute on function forkstar_private.create_fork(uuid, uuid) to authenticated;

create function public.create_fork(p_collection_id uuid, p_place_id uuid)
returns table (place_id uuid, saved_at timestamptz)
language sql volatile security invoker
set search_path = ''
as $$
  select f.place_id, f.saved_at
  from forkstar_private.create_fork(p_collection_id, p_place_id) as f;
$$;

revoke all on function public.create_fork(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_fork(uuid, uuid) to authenticated;

commit;
