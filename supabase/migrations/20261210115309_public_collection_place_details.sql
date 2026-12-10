begin;

alter table public.places
  add column address text check (char_length(btrim(address)) between 1 and 300),
  add column neighborhood text check (char_length(btrim(neighborhood)) between 1 and 100);

grant select (address, neighborhood) on public.places to anon;
grant insert (address, neighborhood) on public.places to authenticated;

create function public.add_public_collection_place(
  p_collection_id uuid,
  p_name text,
  p_address text,
  p_neighborhood text,
  p_latitude double precision,
  p_longitude double precision,
  p_confirmed boolean
)
returns table (place_id uuid, created boolean)
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  account_id uuid := forkstar_private.current_account_id();
  place_name text := nullif(btrim(p_name), '');
  place_address text := nullif(btrim(p_address), '');
  place_neighborhood text := nullif(btrim(p_neighborhood), '');
  matching_place_id uuid;
  new_place_id uuid;
begin
  if account_id is null then
    raise insufficient_privilege using message = 'Sign in to add a place';
  end if;

  if p_confirmed is distinct from true
    or place_name is null or char_length(place_name) > 100
    or place_address is null or char_length(place_address) > 300
    or char_length(place_neighborhood) > 100
    or p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180 then
    raise invalid_parameter_value using message = 'Confirm a valid name, address, and coordinates';
  end if;

  -- Serialize registration for this collection and keep its ownership and visibility stable.
  perform c.id
  from public.collections c
  where c.id = p_collection_id and c.is_public and c.owner_id = account_id
  for no key update;

  if not found then
    if exists (select 1 from public.collections c where c.id = p_collection_id and c.is_public) then
      raise insufficient_privilege using message = 'Only the collection owner can add a place';
    end if;
    raise no_data_found using message = 'Public collection not found';
  end if;

  -- A repeat of the same confirmed place returns the existing pin.
  select p.id into matching_place_id
  from public.collection_places cp
  join public.places p on p.id = cp.place_id
  where cp.collection_id = p_collection_id
    and p.owner_id = account_id
    and p.name = place_name
    and p.address = place_address
    and p.neighborhood is not distinct from place_neighborhood
    and p.latitude = p_latitude
    and p.longitude = p_longitude
  order by cp.position, cp.place_id
  limit 1;

  if found then
    return query select matching_place_id, false;
    return;
  end if;

  insert into public.places (name, address, neighborhood, latitude, longitude)
  values (place_name, place_address, place_neighborhood, p_latitude, p_longitude)
  returning id into new_place_id;

  insert into public.collection_places (collection_id, place_id, position)
  select p_collection_id, new_place_id, coalesce(max(cp.position), -1) + 1
  from public.collection_places cp
  where cp.collection_id = p_collection_id;

  return query select new_place_id, true;
end;
$$;

revoke all on function public.add_public_collection_place(uuid, text, text, text, double precision, double precision, boolean)
  from public, anon, authenticated;
grant execute on function public.add_public_collection_place(uuid, text, text, text, double precision, double precision, boolean)
  to authenticated;

commit;
