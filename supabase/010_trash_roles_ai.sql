-- Version 4: trash, custom roles, readable audit trail, AI assistant limits. Run after 009. Safe to run more than once.
create or replace function public.rules_version() returns int language sql immutable as $$ select 11 $$;

-- ---------- custom roles: a name, how much of the farm they see, and what they may open ----------
create unique index if not exists role_names on public.roles (lower(trim(name)));
grant select, insert, update, delete on public.roles to authenticated;
drop policy if exists ro_see on public.roles;
create policy ro_see on public.roles for select using (public.my_role() is not null);
drop policy if exists ro_set on public.roles;
create policy ro_set on public.roles for all using (public.my_role()::text = 'owner') with check (public.my_role()::text = 'owner');
create or replace function public.tidy_role() returns trigger language plpgsql set search_path = public as $$
begin
  new.name := trim(new.name);
  if new.name = '' or lower(new.name) = 'owner' then perform fail('name', 'Choose another name for this role'); end if;
  if exists (select 1 from roles where lower(name) = lower(new.name) and id <> new.id) then perform fail('name', 'There is already a role with this name'); end if;
  if new.base <> 'manager' then new.allow := array(select x from unnest(new.allow) x where x not in ('Dashboard','Approvals','Audit','Reports')); end if;
  if new.base = 'storekeeper' then new.allow := array_remove(new.allow, 'Entries'); end if;
  if cardinality(new.allow) = 0 then perform fail('allow', 'Tick at least one thing this role can open'); end if;
  return new;
end $$;
drop trigger if exists a_tidy on public.roles;
create trigger a_tidy before insert or update on public.roles for each row execute function public.tidy_role();
-- the widest of someone's roles decides how far back they may enter dates and who approves their work
create or replace function public.widest(ids uuid[]) returns text language sql stable security definer set search_path = public as $$
  select base from roles where id = any(ids) order by array_position(array['manager','storekeeper','staff'], base) limit 1 $$;
create or replace function public.role_users() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from profiles where old.id = any(role_ids)) then raise exception 'People still have this role. Take it off them first'; end if; return old;
  end if;
  update profiles set role = widest(role_ids)::user_role where new.id = any(role_ids) and role::text not in ('owner', widest(role_ids)); return new;
end $$;
drop trigger if exists b_users on public.roles;
create trigger b_users after update on public.roles for each row execute function public.role_users();
drop trigger if exists b_gone on public.roles;
create trigger b_gone before delete on public.roles for each row execute function public.role_users();

-- Attendant, Storekeeper and Manager become ordinary roles the first time this runs; after that the owner's changes are kept
drop trigger if exists a_base on public.profiles;
do $$ declare k text; begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'roles' and column_name = 'starter') then
    alter table public.roles add column starter text unique;
    insert into public.roles(name, base, starter, allow) values
      ('Attendant','staff','staff', array['Entries','Document','Task','Batch activity','Health record','Vaccination & deworming','Crop production','Production record','Stock request']),
      ('Storekeeper','storekeeper','storekeeper', array['Task','Stock in','Stock out','Stock request','Supplier']),
      ('Manager','manager','manager', array['Entries','Document','Dashboard','Approvals','Audit','Task','Harvest plan','Plot','Broiler batch','Batch activity','Poultry house','Litter transfer','Livestock movement','Animal register','Birth record','Plant register','Crop production','Tree nursery record','Production record','Health record','Vaccination & deworming',
        'Stock in','Stock out','Stock request','Internal transfer','Crop processing','Asset register','Maintenance','Salaries & wages','Staff register','Customers & debts','Supplier','Liability','Budget']);
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'role_id') then
    execute 'update public.profiles set role_ids = array[role_id] where role_id is not null and role_ids = ''{}'''; execute 'alter table public.profiles drop column role_id'; end if;
  update public.profiles p set role_ids = array[r.id] from public.roles r where p.role_ids = '{}' and p.role::text <> 'owner' and r.starter = p.role::text;
end $$;
create or replace function public.set_base() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.role_ids := array(select r.id from roles r where r.id = any(new.role_ids) order by r.name);
  if tg_op = 'UPDATE' and new.role is distinct from old.role and new.role_ids = old.role_ids then new.role_ids := '{}'; end if;
  if new.role::text = 'owner' and (tg_op = 'INSERT' or new.role_ids = '{}' or old.role::text <> 'owner') then new.role_ids := '{}'; return new; end if;
  if new.role_ids = '{}' and (tg_op = 'INSERT' or new.role is distinct from old.role) then new.role_ids := array(select id from roles where starter = new.role::text); end if;
  if new.role_ids = '{}' then if new.active then perform fail('role_ids', 'Everyone needs at least one role. To stop someone signing in, deactivate them'); end if; return new; end if;
  new.role := widest(new.role_ids)::user_role; return new;
end $$;
create trigger a_base before insert or update on public.profiles for each row execute function public.set_base();

drop policy if exists r_see on public.records;
create policy r_see on public.records for select using (case (select public.my_role()::text) when 'owner' then true else (select public.my_role()) is not null and (form = 'List option' or
  (form = any((select public.my_allow())::text[]) and (created_by = auth.uid() or form = 'Task' or form = any((select public.my_wide())::text[])))) end);
-- tasks are given out by those who see everyone's; others mark them done
drop policy if exists r_add on public.records;
create policy r_add on public.records for insert with check (created_by = auth.uid() and deleted_at is null and public.my_role() is not null and (public.my_role()::text = 'owner' or form = 'List option' or
  (form = any(public.my_allow()) and (form <> 'Task' or 'Task' = any(public.my_wide())))));
drop policy if exists r_edit on public.records;
create policy r_edit on public.records for update using (public.my_role()::text = 'manager' and deleted_at is null and form = any(public.editable_forms()) and form = any(public.my_wide()))
  with check (public.my_role()::text = 'manager' and deleted_at is null and form = any(public.editable_forms()) and form = any(public.my_wide()));
drop policy if exists tx_role on public.transactions;
drop policy if exists tx_see on public.transactions;
create policy tx_see on public.transactions for select using ((select public.my_role()::text) = 'owner' or ((select public.can('Entries')) and ('Entries' = any((select public.my_wide())::text[]) or
  (deleted_at is null and (created_by = auth.uid() or (kind = 'income' and entry_date >= date_trunc('month', current_date)))))));
drop policy if exists tx_add on public.transactions;
create policy tx_add on public.transactions for insert with check (created_by = auth.uid() and deleted_at is null and (pg_trigger_depth() > 0 or source_record is null) and public.can('Entries'));
drop policy if exists tx_edit on public.transactions;
create policy tx_edit on public.transactions for update using (public.my_role()::text = 'owner' or (public.can('Entries') and ('Entries' = any(public.my_wide()) or (created_by = auth.uid() and deleted_at is null))));
drop policy if exists c_see on public.corrections;
create policy c_see on public.corrections for select using (requested_by = auth.uid() or (public.my_role()::text in ('owner','manager') and public.can('Approvals')));
drop policy if exists a_see on public.audit_log;
create policy a_see on public.audit_log for select using (public.my_role()::text in ('owner','manager') and public.can('Audit'));

-- ---------- audit trail ----------
alter table public.audit_log add column if not exists via text;
create or replace function public.audit() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  insert into audit_log(user_id, action, table_name, record_id, old_data, new_data, via) values (auth.uid(), tg_op, tg_table_name, coalesce(n, o)->>'id', o, n, case when via_ai() then 'AI assistant' end);
  return null;
end $$;
-- farm details: only what changed, and never the pictures themselves
create or replace function public.audit_settings() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb := '{}'; n jsonb := '{}'; k text;
begin
  for k in select distinct jsonb_object_keys(old.data || new.data) loop
    if old.data->k is distinct from new.data->k then
      if k in ('logo','background') then n := n || jsonb_build_object(k, 'new picture'); else o := o || jsonb_build_object(k, old.data->k); n := n || jsonb_build_object(k, new.data->k); end if; end if;
  end loop;
  insert into audit_log(user_id, action, table_name, old_data, new_data) values (auth.uid(), 'UPDATE', 'app_settings', o, n); return null;
end $$;

-- ---------- trash ----------
create table if not exists public.trash (id uuid primary key default gen_random_uuid(), kind text not null, label text not null, reason text, linked int not null default 0,
  deleted_by uuid, deleted_at timestamptz not null default now(), restored_by uuid, restored_at timestamptz);
create table if not exists public.trash_items (trash_id uuid not null references public.trash(id), target text not null check (target in ('records','transactions')), target_id uuid not null, primary key (trash_id, target_id));
create index if not exists trash_target on public.trash_items(target_id);
alter table public.trash enable row level security; alter table public.trash_items enable row level security;
grant select on public.trash, public.trash_items to authenticated;
drop policy if exists t_see on public.trash;
create policy t_see on public.trash for select using (public.my_role()::text = 'owner');
drop policy if exists ti_see on public.trash_items;
create policy ti_see on public.trash_items for select using (public.my_role()::text = 'owner');
do $$ declare t text; begin foreach t in array array['trash','roles'] loop
  execute format('drop trigger if exists t_audit on public.%I', t); execute format('create trigger t_audit after insert or update or delete on public.%I for each row when (public.flag() <> ''collect'') execute function public.audit()', t); end loop; end $$;

create or replace function public.guard_linked() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and flag() <> 'trash' and (old.source_record is not null or new.source_record is not null)
     and (to_jsonb(new) - 'status' - 'decided_by' - 'decided_at') is distinct from (to_jsonb(old) - 'status' - 'decided_by' - 'decided_at') then
    raise exception 'This entry comes from payroll or a poultry batch. Change it there.'; end if;
  return new;
end $$;
create or replace function public.record_name(d jsonb) returns text language sql immutable as $$
  select concat_ws(', ', nullif(coalesce(d->>'Batch code', d->>'Tag number', d->>'Employee name', d->>'Full name', d->>'Buyer name', d->>'Supplier name', d->>'Lender or supplier', d->>'House name', d->>'Plot name', d->>'Title', d->>'Description', d->>'Asset', d->>'Item', d->>'Product',
      d->>'Animal tag or batch', d->>'Animal or batch', d->>'Mother tag', d->>'Crop', d->>'Plant', d->>'Species', d->>'Animal type', d->>'Number', d->>'Value', d->>'Month'), ''),
    nullif(coalesce(d->>'Activity', d->>'Movement', d->>'Work done'), ''), nullif(coalesce(d->>'Date', d->>'Pay date', d->>'Date placed', d->>'Planted date'), '')) $$;
create or replace function public.entry_name(t public.transactions) returns text language sql stable security definer set search_path = public as $$
  select concat_ws(', ', coalesce((select name from products where id = t.product_id), nullif(split_part(t.description, ' — ', 1), ''), t.category), 'UGX ' || trim(to_char(t.amount, 'FM999,999,999,999,999')), t.entry_date) $$;
-- the field that other records use to point at this one
create or replace function public.name_field(form text) returns text language sql immutable as $$ select case form when 'Broiler batch' then 'Batch code' when 'Animal register' then 'Tag number' when 'Poultry house' then 'House name'
  when 'Plot' then 'Plot name' when 'Supplier' then 'Supplier name' when 'Staff register' then 'Full name' when 'Asset register' then 'Description' end $$;
create or replace function public.links(rec public.records) returns table (target text, target_id uuid) language plpgsql stable security definer set search_path = public as $$
declare nm text := trim(rec.data->>name_field(rec.form)); f text := rec.form;
begin
  if f = 'Stock request' then return query select 'records', r.id from records r where r.form = 'Stock out' and r.deleted_at is null and r.data->>'Request' = rec.id::text; return; end if;
  if coalesce(nm,'') = '' then return; end if;
  -- when two records share the name, nobody can tell whose the linked records are, so none are offered
  if exists (select 1 from records r where r.form = f and r.id <> rec.id and r.deleted_at is null and same(r.data->>name_field(f), nm)) then return; end if;
  return query select 'records', r.id from records r where r.deleted_at is null and r.id <> rec.id and not r.data ?| array['Birth record','Litter transfer'] and case f
    when 'Broiler batch' then (r.form in ('Batch activity','Litter transfer') and same(r.data->>'Batch code', nm)) or (r.form in ('Stock out','Stock request','Production record') and same(r.data->>'Batch', nm)) or (r.form = 'Health record' and same(r.data->>'Animal tag or batch', nm)) or (r.form = 'Vaccination & deworming' and same(r.data->>'Animal or batch', nm))
    when 'Animal register' then (r.form = 'Birth record' and same(r.data->>'Mother tag', nm)) or (r.form = 'Livestock movement' and same(r.data->>'Tag or batch', nm)) or (r.form = 'Health record' and same(r.data->>'Animal tag or batch', nm)) or (r.form = 'Vaccination & deworming' and same(r.data->>'Animal or batch', nm))
    when 'Poultry house' then r.form = 'Broiler batch' and same(r.data->>'Poultry house', nm)
    when 'Plot' then (r.form = 'Harvest plan' and same(r.data->>'Field', nm)) or (r.form in ('Crop production','Plant register','Stock out','Stock request') and same(r.data->>'Block', nm))
    when 'Supplier' then r.form = 'Stock in' and same(r.data->>'Supplier', nm)
    when 'Staff register' then r.form = 'Salaries & wages' and same(r.data->>'Employee name', nm)
    when 'Asset register' then r.form = 'Maintenance' and same(r.data->>'Asset', nm) else false end;
  if f in ('Broiler batch','Plot') then return query select 'transactions', t.id from transactions t where t.deleted_at is null and t.source_record is null and same(case f when 'Plot' then t.block else t.batch end, nm); end if;
end $$;
-- everything that goes when this goes: itself, what is linked to it, and what is linked to those
create or replace function public.trash_set(kind text, item uuid, related boolean) returns table (target text, target_id uuid) language plpgsql stable security definer set search_path = public as $$
declare recs uuid[] := '{}'; txs uuid[] := '{}'; i int := 1; x records; l record;
begin
  if kind = 'transactions' then return query select 'transactions', item; return; end if;
  recs := array[item];
  while related and i <= cardinality(recs) loop
    select * into x from records where id = recs[i];
    for l in select * from links(x) loop
      if l.target = 'records' and not l.target_id = any(recs) then recs := recs || l.target_id; elsif l.target = 'transactions' and not l.target_id = any(txs) then txs := txs || l.target_id; end if; end loop;
    i := i + 1;
  end loop;
  return query select 'records', unnest(recs); return query select 'transactions', unnest(txs);
end $$;
create or replace function public.delete_preview(kind text, item uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own numeric[]; every numeric[];
begin
  if my_role()::text is distinct from 'owner' then raise exception 'Only the owner deletes records'; end if;
  select array[coalesce(sum(amount) filter (where t.kind = 'income'),0), coalesce(sum(amount) filter (where t.kind = 'expense'),0)] into own from transactions t where t.deleted_at is null and (t.id = item or t.source_record = item);
  select array[coalesce(sum(amount) filter (where t.kind = 'income'),0), coalesce(sum(amount) filter (where t.kind = 'expense'),0)] into every from transactions t where t.deleted_at is null and exists (select 1 from trash_set(delete_preview.kind, item, true) s where s.target_id in (t.id, t.source_record));
  return jsonb_build_object('related', coalesce((select jsonb_object_agg(what, c) from (select coalesce(r.form, case t.kind when 'income' then 'Income entry' else 'Expense entry' end) what, count(*) c from trash_set(delete_preview.kind, item, true) s left join records r on r.id = s.target_id left join transactions t on t.id = s.target_id where s.target_id <> item group by 1) g), '{}'),
    'own', to_jsonb(own), 'every', to_jsonb(every));
end $$;
-- stock and animal numbers are checked once, after everything has moved
create or replace function public.check_totals(ids uuid[]) returns void language plpgsql stable security definer set search_path = public as $$
declare x record;
begin
  for x in select distinct lower(trim(data->>'Item')) k, min(data->>'Item') over (partition by lower(trim(data->>'Item'))) nm from records where id = any(ids) and form in ('Stock in','Stock out') loop
    if exists (select 1 from records where form in ('Stock in','Stock out') and deleted_at is null and lower(trim(data->>'Item')) = x.k group by lower(trim(coalesce(data->>'Lot number',''))) having sum(case when form = 'Stock in' then num(data,'Quantity') else -num(data,'Quantity') end) < 0) then
      raise exception 'Some of the % was already used, so the stock would go below zero. Deal with those Stock out records first', x.nm; end if; end loop;
  for x in select distinct data->>'Animal type' k from records where id = any(ids) and form = 'Livestock movement' loop
    if (select sum(case when data->>'Movement' in ('Death','Sale','Transfer Out') then -num(data,'Quantity') else num(data,'Quantity') end) from records where form = 'Livestock movement' and deleted_at is null and data->>'Animal type' = x.k) < 0 then
      raise exception 'The number of % on the farm would go below zero. Deal with their deaths, sales or transfers first', x.k; end if; end loop;
end $$;

create or replace function public.move_to_trash(kind text, item uuid, related boolean, why text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare r records; t transactions; b uuid; recs uuid[]; txs uuid[];
begin
  if my_role()::text is distinct from 'owner' then raise exception 'Only the owner deletes records'; end if;
  perform pg_advisory_xact_lock(hashtext('trash')); perform pg_advisory_xact_lock(hashtext('stock')); perform pg_advisory_xact_lock(hashtext('Batch activity'));
  if kind = 'records' then select * into r from records where id = item and deleted_at is null for update; else select * into t from transactions where id = item and deleted_at is null for update; end if;
  if r.id is null and t.id is null then raise exception 'This was already deleted'; end if;
  if r.data ?| array['Birth record','Litter transfer'] then raise exception 'This came from a birth record or litter transfer. Remove it there.'; end if;
  if t.source_record is not null then raise exception 'This entry comes from payroll or a poultry batch. Delete it there.'; end if;
  select coalesce(array_agg(target_id) filter (where target = 'records'),'{}'), coalesce(array_agg(target_id) filter (where target = 'transactions'),'{}') into recs, txs from trash_set(kind, item, related);
  perform set_config('app.flag','trash',true);
  update transactions set deleted_at = now() where id = any(txs) and deleted_at is null;
  update records set deleted_at = now() where id = any(recs) and deleted_at is null;
  insert into trash(kind, label, reason, linked, deleted_by) values (coalesce(r.form, initcap(t.kind)), coalesce(case when r.id is not null then record_name(r.data) end, case when t.id is not null then entry_name(t) end, ''), nullif(trim(why),''), cardinality(recs) + cardinality(txs) - 1, auth.uid()) returning id into b;
  -- animal movements, manure stock and money that these records had created go with them
  recs := recs || array(select id from records where deleted_at = now() and (data->>'Birth record' = any(recs::text[]) or data->>'Litter transfer' = any(recs::text[])));
  insert into trash_items select b, 'records', x from unnest(recs) x union select b, 'transactions', x from unnest(txs) x union select b, 'transactions', id from transactions where source_record = any(recs) and deleted_at = now();
  update delete_requests set status = 'approved', decided_by = auth.uid(), decided_at = now() where transaction_id = any(txs) and status = 'pending';
  perform check_totals(recs);
  perform set_config('app.flag','',true);
  return b;
end $$;
-- deletions made another way (approved requests, or before the Trash existed) get their own entry
create or replace function public.collect_trash() returns void language plpgsql security definer set search_path = public as $$
declare r records; t transactions; b uuid;
begin
  perform pg_advisory_xact_lock(hashtext('trash')); perform set_config('app.flag','collect',true);
  for r in select * from records x where x.deleted_at is not null and x.form <> 'List option' and not x.data ?| array['Birth record','Litter transfer'] and not exists (select 1 from trash_items i join trash h on h.id = i.trash_id where i.target_id = x.id and h.restored_at is null) loop
    insert into trash(kind, label, reason, deleted_by, deleted_at) values (r.form, record_name(r.data), (select c.reason from corrections c where c.target_id = r.id and c.action = 'remove' and c.status = 'approved' order by decided_at desc limit 1), r.updated_by, r.deleted_at) returning id into b;
    insert into trash_items select b, 'records', r.id union select b, 'records', id from records where deleted_at = r.deleted_at and r.id::text in (data->>'Birth record', data->>'Litter transfer') union select b, 'transactions', id from transactions where source_record = r.id and deleted_at = r.deleted_at;
  end loop;
  for t in select * from transactions x where x.deleted_at is not null and x.source_record is null and not exists (select 1 from trash_items i join trash h on h.id = i.trash_id where i.target_id = x.id and h.restored_at is null) loop
    insert into trash(kind, label, reason, deleted_by, deleted_at) values (initcap(t.kind), entry_name(t), (select q.reason from delete_requests q where q.transaction_id = t.id and q.status = 'approved' order by decided_at desc limit 1), t.updated_by, t.deleted_at) returning id into b;
    insert into trash_items values (b, 'transactions', t.id);
  end loop;
  perform set_config('app.flag','',true);
end $$;
create or replace function public.trash_list() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if my_role()::text is distinct from 'owner' then raise exception 'Owner only'; end if;
  perform collect_trash();
  return coalesce((select jsonb_agg(to_jsonb(h) || jsonb_build_object('by', (select full_name from profiles where id = h.deleted_by), 'items', (select jsonb_agg(jsonb_build_array(coalesce(r.form, initcap(t.kind)), coalesce(nullif(record_name(r.data),''), entry_name(t), ''))) from trash_items i left join records r on r.id = i.target_id left join transactions t on t.id = i.target_id where i.trash_id = h.id)) order by h.deleted_at desc) from trash h where h.restored_at is null), '[]');
end $$;
create or replace function public.restore_trash(entry uuid) returns void language plpgsql security definer set search_path = public as $$
declare h trash; recs uuid[]; x record; b jsonb;
begin
  if my_role()::text is distinct from 'owner' then raise exception 'Only the owner restores records'; end if;
  perform pg_advisory_xact_lock(hashtext('trash')); perform pg_advisory_xact_lock(hashtext('stock')); perform pg_advisory_xact_lock(hashtext('Batch activity'));
  select * into h from trash where id = entry and restored_at is null for update;
  if h.id is null then raise exception 'This was already restored'; end if;
  recs := array(select target_id from trash_items where trash_id = entry and target = 'records');
  perform set_config('app.flag','trash',true);
  update records set deleted_at = null where id = any(recs) and deleted_at is not null;
  update transactions set deleted_at = null where id in (select target_id from trash_items where trash_id = entry and target = 'transactions') and deleted_at is not null;
  for x in select r.form, r.data->>name_field(r.form) nm from records r where r.id = any(recs) and r.form in ('Broiler batch','Animal register') and exists (select 1 from records o where o.form = r.form and o.id <> r.id and o.deleted_at is null and same(o.data->>name_field(r.form), r.data->>name_field(r.form))) loop
    raise exception '% is now used by another record, so this one cannot come back', x.nm; end loop;
  for x in select distinct lower(trim(c)) code, min(c) nm from (select coalesce(case when form in ('Broiler batch','Batch activity','Litter transfer') then data->>'Batch code' end, data->>'Batch') c from records where id = any(recs) union all select batch from transactions where id in (select target_id from trash_items where trash_id = entry)) s where coalesce(trim(c),'') <> '' group by 1 loop
    select data into b from records where form = 'Broiler batch' and deleted_at is null and same(data->>'Batch code', x.code);
    if b is null then raise exception 'Batch % is in the Trash too. Restore it first', x.nm; end if;
    if birds_gone(x.code, '00000000-0000-0000-0000-000000000000') > num(b,'Chicks placed') then raise exception 'Batch % would have more birds dead, culled or sold than were placed', x.nm; end if;
  end loop;
  perform check_totals(recs);
  perform set_config('app.flag','',true);
  update trash set restored_by = auth.uid(), restored_at = now() where id = entry;
end $$;

-- ---------- AI assistants may read and add; people change, approve and delete ----------
-- off until the owner chooses, in Settings, whose accounts an assistant may use
create or replace function public.my_role() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active and (not via_ai() or case (select data->>'ai' from app_settings where id = 1) when 'all' then true when 'managers' then role::text in ('owner','manager') when 'owner' then role::text = 'owner' else false end) $$;
create or replace function public.no_ai() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and via_ai() then raise exception 'An AI assistant can read and add records, but not change, approve or delete them. Do this in the app.'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$ declare t text; begin
  foreach t in array array['records','transactions','corrections'] loop execute format('drop trigger if exists a0_no_ai on public.%I', t); execute format('create trigger a0_no_ai before update or delete on public.%I for each row execute function public.no_ai()', t); end loop;
  foreach t in array array['profiles','roles','products','departments','app_settings','delete_requests','documents','trash'] loop execute format('drop trigger if exists a0_no_ai on public.%I', t); execute format('create trigger a0_no_ai before insert or update or delete on public.%I for each row execute function public.no_ai()', t); end loop; end $$;

revoke all on function public.links(public.records), public.trash_set(text,uuid,boolean), public.check_totals(uuid[]), public.collect_trash(), public.entry_name(public.transactions) from public, anon, authenticated;
notify pgrst, 'reload schema';
