-- Version 2.1: suppliers and your own dropdown choices, shared with every user. Run after 005. Safe to run more than once.
drop policy if exists r_see on public.records;
create policy r_see on public.records for select using (public.my_role() in ('owner','manager') or
  (public.my_role() = 'staff' and (created_by = auth.uid() or form in ('Task','List option'))));
drop policy if exists r_add on public.records;
create policy r_add on public.records for insert with check (created_by = auth.uid() and deleted_at is null and
  (public.my_role() in ('owner','manager') or (public.my_role() = 'staff' and form in ('Health record','Vaccination & deworming','Stock in','Stock out','Document','List option'))));
create or replace function public.editable_forms() returns text[] language sql immutable as $$ select array['Staff register','Customers & debts','Supplier','Asset register','Maintenance',
  'Health record','Vaccination & deworming','Plant register','Budget','Liability','Animal register','Crop production','Tree nursery record','Production record','Task','Harvest plan'] $$;
create or replace function public.pick_lists() returns jsonb language sql stable security definer set search_path = public as $$
  select case when my_role() is null then '{}'::jsonb else (
    select coalesce(jsonb_object_agg(k, v), '{}') from (
      select k, jsonb_agg(distinct x order by x) v from (
        select case form when 'Stock in' then 'item' when 'Staff register' then 'employee' when 'Customers & debts' then 'customer' when 'Supplier' then 'supplier' when 'Asset register' then 'asset' when 'Animal register' then 'tag' when 'Broiler batch' then 'batchcode' end k,
               trim(case form when 'Stock in' then data->>'Item' when 'Staff register' then data->>'Full name' when 'Customers & debts' then data->>'Buyer name' when 'Supplier' then data->>'Supplier name' when 'Asset register' then data->>'Description' when 'Animal register' then data->>'Tag number' when 'Broiler batch' then data->>'Batch code' end) x
        from records where deleted_at is null and coalesce(data->>'Status','') <> 'Exited') s
      where k is not null and x <> '' group by k) g) end $$;
