-- Version 3: data checks, stages, corrections, stock lots, storekeeper role. Run after 008, and always run 010 after it. Safe to run more than once.
-- Existing records are left as they are; the rules apply to anything saved or changed from now on.
alter type public.user_role add value if not exists 'storekeeper';

alter table public.transactions add column if not exists block text;
alter table public.transactions add column if not exists overhead boolean not null default false;
alter table public.profiles add column if not exists assigned text[] not null default '{}';
do $$ declare t text; begin
  foreach t in array array['transactions','records','products','departments','profiles'] loop
    execute format('alter table public.%I add column if not exists created_at timestamptz, add column if not exists updated_at timestamptz, add column if not exists updated_by uuid', t);
    execute format('alter table public.%I disable trigger user', t);
    -- true save times come from the audit trail, never invented
    execute format('update public.%I x set created_at = a.at from (select record_id, min(at) at from public.audit_log where table_name = %L and action = ''INSERT'' group by 1) a where a.record_id = x.id::text and x.created_at is null', t, t);
    execute format('alter table public.%I enable trigger user', t);
  end loop; end $$;
alter table public.products add column if not exists created_by uuid;
alter table public.departments add column if not exists created_by uuid;

create or replace function public.stamp() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_at := now(); new.updated_at := null; new.updated_by := null;
    if tg_table_name in ('products','departments') then new.created_by := auth.uid(); end if;
  else new.created_at := old.created_at; new.updated_at := now(); new.updated_by := auth.uid(); end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['transactions','records','products','departments','profiles'] loop
    execute format('drop trigger if exists z_stamp on public.%I', t);
    execute format('create trigger z_stamp before insert or update on public.%I for each row execute function public.stamp()', t);
  end loop; end $$;

-- photos on farm records as well as money entries
alter table public.documents alter column transaction_id drop not null;
alter table public.documents add column if not exists record_id uuid references public.records(id);
alter table public.documents drop constraint if exists one_owner;
alter table public.documents add constraint one_owner check (num_nonnulls(transaction_id, record_id) = 1);
drop policy if exists doc_see on public.documents;
create policy doc_see on public.documents for select using (exists (select 1 from public.transactions t where t.id = transaction_id) or exists (select 1 from public.records r where r.id = record_id));
drop policy if exists doc_add on public.documents;
create policy doc_add on public.documents for insert with check (uploaded_by = auth.uid() and
  (exists (select 1 from public.transactions t where t.id = transaction_id) or exists (select 1 from public.records r where r.id = record_id)));

-- a saved log is changed only by an approved correction
create table if not exists public.corrections (id uuid primary key default gen_random_uuid(), target text not null check (target in ('records','transactions')),
  target_id uuid not null, action text not null check (action in ('change','remove')), new_data jsonb, reason text not null check (trim(reason) <> ''),
  requested_by uuid not null default auth.uid(), requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')), decided_by uuid, decided_at timestamptz);
create unique index if not exists one_open_correction on public.corrections(target_id) where status = 'pending';
alter table public.corrections enable row level security;
grant select, insert on public.corrections to authenticated;
drop policy if exists c_see on public.corrections;
create policy c_see on public.corrections for select using (requested_by = auth.uid() or public.my_role()::text in ('owner','manager'));
drop policy if exists c_add on public.corrections;
create policy c_add on public.corrections for insert with check (requested_by = auth.uid() and status = 'pending' and decided_by is null and public.my_role() is not null and
  ((target = 'records' and exists (select 1 from public.records r where r.id = target_id)) or (target = 'transactions' and exists (select 1 from public.transactions t where t.id = target_id))));
drop trigger if exists t_audit on public.corrections;
create trigger t_audit after insert or update or delete on public.corrections for each row execute function public.audit();

-- ---------- helpers ----------
create or replace function public.rules_version() returns int language sql immutable as $$ select 9 $$;
alter table public.profiles add column if not exists role_ids uuid[] not null default '{}';
create table if not exists public.roles (id uuid primary key default gen_random_uuid(), name text not null, base text not null check (base in ('staff','storekeeper','manager')), allow text[] not null default '{}',
  created_at timestamptz not null default now(), created_by uuid default auth.uid());
alter table public.roles enable row level security;
-- everything this person's roles let them open, added together
create or replace function public.my_allow() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from profiles p join roles r on r.id = any(p.role_ids) cross join unnest(r.allow) x where p.id = auth.uid() and p.active $$;
-- the part of it where they see everyone's records, not only their own
create or replace function public.my_wide() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from profiles p join roles r on r.id = any(p.role_ids) cross join unnest(r.allow) x where p.id = auth.uid() and p.active
    and (r.base = 'manager' or (r.base = 'storekeeper' and x in ('Stock in','Stock out','Stock request','Supplier'))) $$;
create or replace function public.can(what text) returns boolean language sql stable security definer set search_path = public as $$ select coalesce(my_role()::text = 'owner' or (my_role() is not null and what = any(my_allow())), false) $$;
-- sign-ins made for an AI assistant carry a client_id
create or replace function public.via_ai() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ? 'client_id' $$;
create or replace function public.farm_today() returns date language sql stable as $$ select (now() at time zone 'Africa/Kampala')::date $$;
create or replace function public.flag() returns text language sql stable as $$ select coalesce(current_setting('app.flag', true), '') $$;
-- answers the app with HTTP 422 and the field that is wrong
create or replace function public.fail(field text, msg text) returns void language plpgsql as $$
begin raise exception using errcode = 'PT422', message = msg, detail = json_build_object(field, msg)::text; end $$;
create or replace function public.day(d jsonb, k text) returns date language sql immutable as $$ select nullif(d->>k,'')::date $$;
create or replace function public.same(a text, b text) returns boolean language sql immutable as $$ select coalesce(lower(trim(a)) = lower(trim(b)), false) $$;
create or replace function public.back_days() returns int language sql stable set search_path = public as
$$ select case my_role()::text when 'staff' then 2 when 'storekeeper' then 2 when 'manager' then 30 end $$;
create or replace function public.stage_of(form text, d jsonb) returns text language sql immutable as
$$ select coalesce(d->>'Stage', case form when 'Broiler batch' then 'Active' when 'Harvest plan' then case when coalesce(d->>'Harvested on','') <> '' then 'Harvested' else 'Planted' end end) $$;
create or replace function public.birds_gone(code text, skip uuid) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(num(data,'Birds')) from records where form = 'Batch activity' and deleted_at is null and id <> skip and same(data->>'Batch code', code) and data->>'Activity' in ('Death','Cull','Sale')), 0)
       + coalesce((select sum(birds) from transactions where same(batch, code) and id <> skip and deleted_at is null and status <> 'rejected'), 0) $$;
create or replace function public.withdrawal_end(code text, on_date date) returns date language sql stable security definer set search_path = public as $$
  select max(day(data,'Date') + num(data,'Withdrawal days')::int) from records where deleted_at is null and num(data,'Withdrawal days') > 0 and day(data,'Date') <= on_date and
    case form when 'Health record' then same(data->>'Animal tag or batch', code) when 'Vaccination & deworming' then same(data->>'Animal or batch', code) when 'Batch activity' then same(data->>'Batch code', code) else false end $$;
create or replace function public.check_withdrawal(code text, on_date date, field text, what text) returns void language plpgsql security definer set search_path = public as $$
declare e date := withdrawal_end(code, on_date);
begin if e >= on_date then perform fail(field, format('Cannot sell %s until medication withdrawal ends on %s', what, e)); end if; end $$;
-- the batch exists, has started, is not closed, and belongs to this attendant
create or replace function public.check_batch(code text, on_date date, field text, date_field text) returns jsonb language plpgsql security definer set search_path = public as $$
declare b jsonb; mine text[];
begin
  select data into b from records where form = 'Broiler batch' and deleted_at is null and same(data->>'Batch code', code);
  if b is null then perform fail(field, format('There is no poultry batch called %s', code)); end if;
  if flag() <> 'correct' and stage_of('Broiler batch', b) in ('Planned','Closed') then perform fail(field, format('Batch %s is %s, so nothing can be recorded on it', b->>'Batch code', lower(stage_of('Broiler batch', b)))); end if;
  if on_date < day(b,'Date placed') then perform fail(date_field, format('Batch %s was placed on %s. Choose that day or later', b->>'Batch code', b->>'Date placed')); end if;
  if my_role()::text in ('staff','storekeeper') then select assigned into mine from profiles where id = auth.uid();
    if cardinality(mine) > 0 and not exists (select 1 from unnest(mine) h where same(h, b->>'Poultry house')) then perform fail(field, format('Batch %s is not in a house assigned to you', b->>'Batch code')); end if; end if;
  return b;
end $$;
create or replace function public.check_centre(dept text, bat text, blk text, shared boolean, fb text, fk text) returns void language plpgsql set search_path = public as $$
begin
  if shared then return; end if;
  if dept = 'Poultry' and coalesce(trim(bat),'') = '' then perform fail(fb, 'Choose the poultry batch, or mark it as shared'); end if;
  if dept in ('Urban Garden','Coffee Plantation','Banana Plantation','Tree Nursery','Maize Production','Beans Production') and coalesce(trim(blk),'') = '' then perform fail(fk, 'Choose the plot, or mark it as shared'); end if;
end $$;
-- made from lib/forms.ts; a test keeps the two the same
create or replace function public.required_fields(form text) returns text[] language sql immutable as $$ select case form
  when 'Document' then array['Type','Date','Lines']::text[]
  when 'List option' then array['List','Value']::text[]
  when 'Task' then array['Title','Priority','Due date','Status']::text[]
  when 'Harvest plan' then array['Crop','Field','Planted date','Expected harvest']::text[]
  when 'Plot' then array['Plot name']::text[]
  when 'Broiler batch' then array['Bird type','Batch code','Date placed','Chicks placed']::text[]
  when 'Batch activity' then array['Batch code','Date','Activity']::text[]
  when 'Poultry house' then array['House name']::text[]
  when 'Litter transfer' then array['Date','Batch code','Quantity','Unit']::text[]
  when 'Livestock movement' then array['Date','Animal type','Movement','Quantity']::text[]
  when 'Animal register' then array['Tag number','Animal type','Sex']::text[]
  when 'Birth record' then array['Date','Mother tag','Born alive','Count young as']::text[]
  when 'Plant register' then array['Plant','Quantity']::text[]
  when 'Crop production' then array['Date','Crop','Activity','Block']::text[]
  when 'Tree nursery record' then array['Date','Species']::text[]
  when 'Production record' then array['Date','Department','Product','Quantity']::text[]
  when 'Health record' then array['Animal tag or batch','Date']::text[]
  when 'Vaccination & deworming' then array['Animal or batch','Vaccine or drug','Date']::text[]
  when 'Stock in' then array['Date','Item','Category','Quantity','Unit']::text[]
  when 'Stock out' then array['Date','Item','Quantity','Department']::text[]
  when 'Stock request' then array['Date','Item','Quantity','Department']::text[]
  when 'Internal transfer' then array['Date','Crop','Product','Quantity','Unit cost','Receiving department']::text[]
  when 'Crop processing' then array['Date','Crop']::text[]
  when 'Asset register' then array['Description','Purchase date','Cost']::text[]
  when 'Maintenance' then array['Asset','Date','Work done']::text[]
  when 'Salaries & wages' then array['Pay date','Employee name','Basic pay']::text[]
  when 'Staff register' then array['Full name','Position','Status']::text[]
  when 'Customers & debts' then array['Buyer name']::text[]
  when 'Supplier' then array['Supplier name']::text[]
  when 'Liability' then array['Date','Lender or supplier','Original amount']::text[]
  when 'Budget' then array['Month','Department','Budget']::text[]
end $$;

create or replace function public.editable_forms() returns text[] language sql immutable as $$ select array['Staff register','Customers & debts','Supplier','Asset register','Maintenance',
  'Plant register','Budget','Liability','Animal register','Task','Harvest plan','Poultry house','Plot'] $$;

create or replace function public.check_record() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := new.data; o jsonb := '{}'; r text := my_role()::text; fl text := flag(); b jsonb; t date := farm_today(); dt date; k text; req text[]; f numeric; q numeric; u text; x date; back int := back_days();
begin
  perform pg_advisory_xact_lock(hashtext(case when new.form in ('Stock in','Stock out','Stock request','Litter transfer') then 'stock' when new.form = 'Broiler batch' then 'Batch activity' else new.form end));
  if tg_op = 'UPDATE' then
    o := old.data; new.created_by := old.created_by;
    if old.deleted_at is not null then
      if fl = 'trash' and new.deleted_at is null and new.form = old.form and d is not distinct from o then return new; end if;
      raise exception 'This record was already removed'; end if;
    if new.form <> old.form then raise exception 'The kind of record cannot change'; end if;
    if new.deleted_at is not null then
      if d is distinct from o then raise exception 'Remove or change, not both'; end if;
      if fl = 'trash' then return new; end if;
      if new.form = 'Poultry house' and exists (select 1 from records where form = 'Broiler batch' and deleted_at is null and same(data->>'Poultry house', d->>'House name') and stage_of(form, data) <> 'Closed') then raise exception 'A batch in this house is not closed yet'; end if;
      if new.form = 'Plot' and exists (select 1 from records where form = 'Harvest plan' and deleted_at is null and same(data->>'Field', d->>'Plot name') and stage_of(form, data) <> 'Harvested') then raise exception 'A crop is still growing on this plot'; end if;
      if new.form = 'Supplier' and exists (select 1 from records s where s.form = 'Stock in' and s.deleted_at is null and same(s.data->>'Supplier', d->>'Supplier name') and
        (select sum(case when i.form = 'Stock in' then num(i.data,'Quantity') else -num(i.data,'Quantity') end) from records i where i.form in ('Stock in','Stock out') and i.deleted_at is null and same(i.data->>'Item', s.data->>'Item')) > 0) then raise exception 'Stock from this supplier is still in the store'; end if;
      return new;
    end if;
    if d is not distinct from o or fl = 'stage' then return new; end if;
    if fl = '' and not new.form = any(editable_forms()) then raise exception 'Saved logs cannot be overwritten. Ask for a correction'; end if;
    if fl = '' and new.form = 'Harvest plan' and stage_of(new.form, d) <> stage_of(new.form, o) then perform fail('Stage', 'Use the stage button to move the crop on'); end if;
  end if;

  req := required_fields(new.form);
  if req is null then raise exception 'Unknown kind of record: %', new.form; end if;
  foreach k in array req loop if coalesce(trim(d->>k),'') = '' then perform fail(k, k || ' is required'); end if; end loop;

  for k in select jsonb_object_keys(d) loop
    if k in ('Quantity','Cost','Unit cost','Basic pay','Allowances','Deductions','Invoiced','Paid','Original amount','Repaid','Budget','Born alive','Males','Females','Born dead','Earlier births','Earlier young, male','Earlier young, female',
      'Chicks placed','Cost per bird','Birds','Amount','Salvage value','Useful life (years)','Monthly salary','Input quantity','Output quantity','Area (acres)','Expected quantity','Withdrawal days','Average weight (kg)','Total weight (kg)','Feed (kg)','Kg in each','Reorder level','Value per unit','Capacity') then
      f := num(d,k);
      if f < 0 then perform fail(k, k || ' cannot be negative'); end if;
      if f = 'NaN' or f > 1e12 then perform fail(k, k || ' is not a sensible number'); end if;
      if f <> trunc(f) and (k in ('Chicks placed','Birds','Born alive','Males','Females','Born dead','Earlier births','Withdrawal days','Capacity') or (k = 'Quantity' and new.form = 'Livestock movement')) then perform fail(k, k || ' must be a whole number'); end if;
    end if;
    if k in ('Date','Pay date','Date of birth','Purchase date','Invoice date','Last birth','Planted date','Date placed') and d->>k is distinct from o->>k and day(d,k) > t
       and not (k = 'Date placed' and coalesce(d->>'Stage','') = 'Planned') and not (k = 'Planted date' and coalesce(d->>'Stage','') = 'Prepared') then
      perform fail(k, case when k = 'Date placed' then 'The date is in the future. Choose the Planned stage for a batch that has not arrived' when k = 'Planted date' then 'The date is in the future. Choose the Prepared stage for a crop not yet planted' else k || ' cannot be in the future' end); end if;
    if k = 'Expected birth' and d->>k is distinct from o->>k and day(d,k) < t then perform fail(k, 'Expected birth must be today or later. Record a birth that already happened as a Birth record'); end if;
  end loop;
  dt := coalesce(day(d,'Date'), day(d,'Pay date'));
  if tg_op = 'INSERT' and pg_trigger_depth() = 1 and back is not null and dt < t - back and d->>'Movement' is distinct from 'Opening Balance'
     and new.form in ('Batch activity','Stock in','Stock out','Livestock movement','Birth record','Health record','Vaccination & deworming','Production record','Crop production','Internal transfer','Crop processing','Litter transfer','Salaries & wages') then
    perform fail(case when d ? 'Date' then 'Date' else 'Pay date' end, format('You can go back %s days. Ask %s to record something older', back, case when back = 2 then 'a manager' else 'the owner' end)); end if;
  if day(d,'Next due') <= dt then perform fail('Next due', 'The next date must be after the date given'); end if;
  if day(d,'Follow-up date') < dt then perform fail('Follow-up date', 'The follow-up cannot be before the treatment'); end if;
  if day(d,'Due date') < coalesce(day(d,'Invoice date'), day(d,'Date')) then perform fail('Due date', 'The due date is before the start date'); end if;
  if day(d,'Expected harvest') <= day(d,'Planted date') then perform fail('Expected harvest', 'The harvest must be after planting'); end if;
  if day(d,'Expected sale') <= day(d,'Date placed') then perform fail('Expected sale', 'The sale must be after the birds are placed'); end if;
  if num(d,'Paid') > num(d,'Invoiced') then perform fail('Paid', 'Paid is more than invoiced'); end if;
  if num(d,'Repaid') > num(d,'Original amount') and new.form = 'Liability' then perform fail('Repaid', 'Repaid is more than the original amount'); end if;

  -- weights are kept in kg and liquids in litres
  u := lower(trim(d->>'Unit')); f := case when u in ('g','grams') then 0.001 when u = 'ml' then 0.001 when u in ('tonnes','tonne') then 1000 when u in ('bags','sacks') and new.form = 'Stock in' and num(d,'Kg in each') > 0 then num(d,'Kg in each') end;
  if f is not null and new.form not in ('Document') then
    d := d || jsonb_build_object('Entered as', coalesce(d->>'Quantity', d->>'Output quantity', d->>'Expected quantity','') || ' ' || (d->>'Unit') || case when u in ('bags','sacks') then ' of ' || (d->>'Kg in each') || ' kg' else '' end, 'Unit', case when u = 'ml' then 'litres' else 'kg' end);
    foreach k in array array['Quantity','Reorder level','Input quantity','Output quantity','Expected quantity'] loop if coalesce(d->>k,'') <> '' then d := jsonb_set(d, array[k], to_jsonb(num(d,k) * f)); end if; end loop;
    foreach k in array array['Unit cost','Value per unit'] loop if coalesce(d->>k,'') <> '' then d := jsonb_set(d, array[k], to_jsonb(num(d,k) / f)); end if; end loop;
  end if;

  if new.form in ('Stock in','Stock out','Stock request','Litter transfer','Livestock movement','Internal transfer','Production record') and num(d,'Quantity') <= 0 then perform fail('Quantity', 'Enter a quantity above zero'); end if;
  if new.form = 'Stock in' then
    select data->>'Unit' into u from records where form = 'Stock in' and deleted_at is null and id <> new.id and same(data->>'Item', d->>'Item') and coalesce(data->>'Unit','') <> '' order by created_at desc nulls last limit 1;
    if u is not null and not same(u, d->>'Unit') then perform fail('Unit', format('%s is counted in %s. Use the same unit', d->>'Item', u)); end if;
    if (d->>'Category' in ('Veterinary/Medicine','Pesticides') or coalesce(d->>'Expiry date','') <> '') and coalesce(trim(d->>'Lot number'),'') = '' then perform fail('Lot number', 'Enter the lot number printed on the pack'); end if;
    if d->>'Category' in ('Veterinary/Medicine','Pesticides') and coalesce(d->>'Expiry date','') = '' then perform fail('Expiry date', 'Enter the expiry date printed on the pack'); end if;
    if day(d,'Expiry date') < dt then perform fail('Expiry date', 'This stock had already expired when it was received'); end if;
  end if;
  if new.form = 'Stock out' then
    if d->>'Purpose' is distinct from 'Write off' then
      perform check_centre(d->>'Department', d->>'Batch', d->>'Block', d->>'Shared' = 'Yes', 'Batch', 'Block');
      select min(day(data,'Expiry date')) into x from records where form = 'Stock in' and deleted_at is null and same(data->>'Item', d->>'Item') and same(coalesce(data->>'Lot number',''), coalesce(d->>'Lot number',''));
      if x < dt then perform fail('Lot number', format('This lot expired on %s. It can only be written off', x)); end if;
    end if;
    if r in ('staff','storekeeper') and d->>'Purpose' is distinct from 'Write off' and not d ? 'Request' and fl = '' then perform fail('Item', 'Issue stock from an approved request'); end if;
    if d ? 'Request' and tg_op = 'INSERT' then
      select data into b from records where id = (d->>'Request')::uuid and form = 'Stock request' and deleted_at is null;
      if b->>'Status' is distinct from 'Approved' then raise exception 'That request is not approved, or was already issued'; end if;
      if not same(b->>'Item', d->>'Item') or num(d,'Quantity') > num(b,'Quantity') then perform fail('Quantity', format('The request was approved for %s of %s', b->>'Quantity', b->>'Item')); end if;
    end if;
  end if;
  if new.form = 'Stock request' and tg_op = 'INSERT' then
    d := d || '{"Status":"Waiting"}'; perform check_centre(d->>'Department', d->>'Batch', d->>'Block', d->>'Shared' = 'Yes', 'Batch', 'Block');
  end if;
  if coalesce(d->>'Batch','') <> '' and new.form in ('Stock out','Stock request','Production record') then b := check_batch(d->>'Batch', dt, 'Batch', 'Date'); d := d || jsonb_build_object('Batch', b->>'Batch code'); end if;

  if new.form = 'Broiler batch' then
    if num(d,'Chicks placed') <= 0 then perform fail('Chicks placed', 'Enter how many birds were placed'); end if;
    if tg_op = 'INSERT' and coalesce(d->>'Stage','') <> 'Planned' then d := d || '{"Stage":"Active"}'; end if;
    if exists (select 1 from records where form = new.form and deleted_at is null and id <> new.id and same(data->>'Batch code', d->>'Batch code')) then perform fail('Batch code', 'That batch number already exists'); end if;
    if tg_op = 'INSERT' and (exists (select 1 from records where deleted_at is null and form in ('Batch activity','Litter transfer','Stock out','Production record') and (same(data->>'Batch code', d->>'Batch code') or same(data->>'Batch', d->>'Batch code')))
      or exists (select 1 from transactions where deleted_at is null and same(batch, d->>'Batch code'))) then perform fail('Batch code', 'Records kept from a deleted batch still use this number. Choose another number, or restore that batch from the Trash'); end if;
    if tg_op = 'UPDATE' then
      f := birds_gone(o->>'Batch code', new.id);
      if num(d,'Chicks placed') < f then perform fail('Chicks placed', format('%s birds have already died, been culled or sold', f)); end if;
      if not same(d->>'Batch code', o->>'Batch code') then perform fail('Batch code', 'The batch number cannot change'); end if;
    end if;
  end if;
  if new.form = 'Batch activity' then
    k := d->>'Activity';
    if k not in ('Chicks','Feed','Medicine','Other cost','Death','Cull','Sale','Weighing') then perform fail('Activity', 'Choose an activity'); end if;
    if r in ('staff','storekeeper') and (k in ('Chicks','Other cost','Sale') or num(d,'Amount') > 0) then perform fail('Activity', 'Staff record deaths, culls, feed, weights and medicine. Ask a manager to enter money'); end if;
    b := check_batch(d->>'Batch code', dt, 'Batch code', 'Date'); d := d || jsonb_build_object('Batch code', b->>'Batch code');
    if k in ('Death','Cull','Sale') then
      if num(d,'Birds') <= 0 then perform fail('Birds', 'Enter the number of birds'); end if;
      f := num(b,'Chicks placed') - birds_gone(d->>'Batch code', new.id);
      if num(d,'Birds') > f then perform fail('Birds', format('Only %s birds are left in batch %s', f, d->>'Batch code')); end if;
    end if;
    if k = 'Sale' then perform check_withdrawal(d->>'Batch code', dt, 'Date', 'birds'); end if;
    if k in ('Sale','Chicks','Other cost') and num(d,'Amount') <= 0 then perform fail('Amount', 'Enter the amount'); end if;
    if k = 'Feed' and num(d,'Amount') <= 0 and num(d,'Feed (kg)') <= 0 then perform fail('Feed (kg)', 'Enter the feed in kg'); end if;
    if k = 'Weighing' and num(d,'Average weight (kg)') <= 0 then perform fail('Average weight (kg)', 'Enter the average weight'); end if;
    if k = 'Medicine' and coalesce(d->>'Withdrawal days','') = '' then perform fail('Withdrawal days', 'Enter the withdrawal days on the label, or 0 if none'); end if;
  end if;
  if new.form in ('Health record','Vaccination & deworming') then
    k := case new.form when 'Health record' then 'Animal tag or batch' else 'Animal or batch' end;
    if (new.form <> 'Health record' or coalesce(trim(d->>'Treatment'),'') <> '') and coalesce(d->>'Withdrawal days','') = '' then perform fail('Withdrawal days', 'Enter the withdrawal days on the label, or 0 if none'); end if;
    if exists (select 1 from records where form = 'Broiler batch' and deleted_at is null and same(data->>'Batch code', d->>k)) then perform check_batch(d->>k, dt, k, 'Date'); end if;
  end if;
  if new.form = 'Livestock movement' and d->>'Movement' = 'Sale' and coalesce(d->>'Tag or batch','') <> '' then perform check_withdrawal(d->>'Tag or batch', dt, 'Date', 'this animal'); end if;
  if new.form = 'Litter transfer' then
    select data into b from records where form = 'Broiler batch' and deleted_at is null and same(data->>'Batch code', d->>'Batch code');
    if b is null or stage_of('Broiler batch', b) <> 'Closed' then perform fail('Batch code', 'Litter is moved after the batch is closed'); end if;
    if dt < day(b,'Closed on') then perform fail('Date', 'That is before the batch was closed'); end if;
  end if;

  if new.form = 'Harvest plan' then
    if tg_op = 'INSERT' and coalesce(d->>'Stage','') <> 'Prepared' then d := d || '{"Stage":"Planted"}'; end if;
    if (tg_op = 'INSERT' or not same(d->>'Field', o->>'Field') or d->>'Intercropped' is distinct from o->>'Intercropped') and d->>'Intercropped' is distinct from 'Yes' and stage_of(new.form, d) <> 'Harvested' then
      select data into b from records where form = new.form and deleted_at is null and id <> new.id and same(data->>'Field', d->>'Field') and stage_of(form, data) <> 'Harvested' limit 1;
      if b is not null then perform fail('Field', format('%s is still growing on %s. Harvest it first, or choose Intercropped', b->>'Crop', d->>'Field')); end if;
    end if;
  end if;
  if new.form = 'Crop production' and fl = '' then
    select data into b from records where form = 'Harvest plan' and deleted_at is null and same(data->>'Field', d->>'Block') and stage_of(form, data) in ('Prepared','Planted','Harvesting') order by day(data,'Planted date') desc limit 1;
    if b is null and d->>'Activity' ~* 'spray|fertili|top dress|pestic' then
      select max(day(data,'Harvested on')) into x from records where form = 'Harvest plan' and deleted_at is null and same(data->>'Field', d->>'Block');
      if x < dt then perform fail('Date', format('%s was harvested on %s. Start a new crop cycle first', d->>'Block', x)); end if;
    end if;
    if d->>'Activity' ~* 'harvest' and dt <= day(b,'Planted date') then perform fail('Date', 'The harvest must be after planting'); end if;
  end if;

  if new.form = 'Salaries & wages' and num(d,'Deductions') > num(d,'Basic pay') + num(d,'Allowances') then perform fail('Deductions', 'Deductions are more than gross pay'); end if;
  if new.form = 'Animal register' then
    if exists (select 1 from records where form = new.form and id <> new.id and deleted_at is null and same(data->>'Tag number', d->>'Tag number')) then perform fail('Tag number', 'That tag number is already used'); end if;
    if tg_op = 'INSERT' and exists (select 1 from records where form = 'Birth record' and deleted_at is null and same(data->>'Mother tag', d->>'Tag number')) then perform fail('Tag number', 'Births kept from a deleted animal still use this tag. Choose another tag, or restore that animal from the Trash'); end if;
    if tg_op = 'UPDATE' and not same(o->>'Tag number', d->>'Tag number') and exists (select 1 from records where form = 'Birth record' and deleted_at is null and same(data->>'Mother tag', o->>'Tag number')) then perform fail('Tag number', 'Births are recorded for this tag, so its number cannot change'); end if;
    if day(d,'Last birth') <= day(d,'Date of birth') then perform fail('Last birth', 'The last birth must be after the animal itself was born'); end if;
    if same(d->>'Mother tag', d->>'Tag number') then perform fail('Mother tag', 'An animal cannot be its own mother'); end if;
  end if;
  if new.form = 'Birth record' then
    select data into b from records where form = 'Animal register' and deleted_at is null and same(data->>'Tag number', d->>'Mother tag');
    if b is null then perform fail('Mother tag', 'Register the mother first'); end if;
    if b->>'Sex' is distinct from 'Female' then perform fail('Mother tag', format('Tag %s is not registered as female', d->>'Mother tag')); end if;
    if num(d,'Born alive') + num(d,'Born dead') <= 0 then perform fail('Born alive', 'Enter how many young were born'); end if;
    if num(d,'Males') + num(d,'Females') > num(d,'Born alive') then perform fail('Born alive', 'Males and females are more than the number born alive'); end if;
    if day(b,'Date of birth') >= dt then perform fail('Date', 'The birth is before the mother was born'); end if;
  end if;
  if new.form = 'Document' then
    if d->>'Type' not in ('Receipt','Invoice','Quotation','Delivery note') then perform fail('Type', 'Choose the document type'); end if;
    if tg_op = 'INSERT' then select count(*) + 1 into q from records where form = 'Document' and data->>'Type' = d->>'Type';
      d := d || jsonb_build_object('Number', upper(left(d->>'Type',3)) || '-' || lpad(q::int::text, 4, '0')); end if;
  end if;
  new.data := d; return new;
end $$;

-- money that a farm record posts to the accounts, kept in step when the record is corrected
create or replace function public.sync_ledger(rec public.records) returns void language plpgsql security definer set search_path = public as $$
declare d jsonb := rec.data; amt numeric := 0; k text := 'expense'; cat text; dept int; dt date;
begin
  if rec.form = 'Salaries & wages' then amt := num(d,'Basic pay') + num(d,'Allowances'); cat := 'Labor/Wages'; dt := day(d,'Pay date');
    select id into dept from departments where name = coalesce(nullif(d->>'Department',''),'General Administration');
    if dept is null then select id into dept from departments where name = 'General Administration'; end if;
  elsif rec.form = 'Broiler batch' then if stage_of(rec.form, d) <> 'Planned' then amt := num(d,'Cost per bird') * num(d,'Chicks placed'); end if; cat := 'Animal Purchase'; dt := day(d,'Date placed');
  elsif rec.form = 'Batch activity' and d->>'Activity' not in ('Death','Cull','Weighing') then amt := num(d,'Amount'); dt := day(d,'Date');
    if d->>'Activity' = 'Sale' then k := 'income'; end if;
    cat := case d->>'Activity' when 'Sale' then 'Sales' when 'Chicks' then 'Animal Purchase' when 'Feed' then 'Feed' when 'Medicine' then 'Veterinary/Medicine' else 'Other' end;
  elsif rec.form <> 'Batch activity' then return; end if;
  if dept is null then select id into dept from departments where name = 'Poultry'; end if;
  if exists (select 1 from transactions where source_record = rec.id and deleted_at is null) then
    if amt > 0 then update transactions set entry_date = coalesce(dt, entry_date), kind = k, amount = amt, category = cat, department_id = dept where source_record = rec.id and deleted_at is null and (entry_date, kind, amount, category, department_id) is distinct from (coalesce(dt, entry_date), k, amt, cat, dept);
    else update transactions set deleted_at = now() where source_record = rec.id and deleted_at is null; end if;
  elsif amt > 0 then
    insert into transactions(entry_date, kind, amount, category, description, department_id, created_by, source_record)
    values (coalesce(dt, farm_today()), k, amt, cat, case rec.form when 'Broiler batch' then 'Birds bought, batch' when 'Batch activity' then 'Batch ' || lower(d->>'Activity') else rec.form end || ': ' || coalesce(d->>'Employee name', d->>'Batch code', ''), dept, rec.created_by, rec.id);
  end if;
end $$;
create or replace function public.start_selling(code text) returns void language plpgsql security definer set search_path = public as $$
declare was text := flag();
begin
  perform set_config('app.flag','stage',true);
  update records set data = data || '{"Stage":"Depleting"}' where form = 'Broiler batch' and deleted_at is null and same(data->>'Batch code', code) and stage_of(form, data) = 'Active';
  perform set_config('app.flag',was,true);
end $$;

create or replace function public.after_record() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := new.data; it text; bad text; was text := flag(); link text;
begin
  if new.form in ('Stock in','Stock out') and was <> 'trash' then
    foreach it in array array[d->>'Item', case when tg_op = 'UPDATE' then old.data->>'Item' end] loop
      select lot into bad from (select max(trim(coalesce(data->>'Lot number',''))) lot, sum(case when form = 'Stock in' then num(data,'Quantity') else -num(data,'Quantity') end) q
        from records where form in ('Stock in','Stock out') and deleted_at is null and same(data->>'Item', it) group by lower(trim(coalesce(data->>'Lot number','')))) s where q < 0 limit 1;
      if found then
        if bad = '' and exists (select 1 from records where form = 'Stock in' and deleted_at is null and same(data->>'Item', it) and coalesce(trim(data->>'Lot number'),'') <> '') then perform fail('Lot number', format('Choose which lot of %s to use', it)); end if;
        perform fail('Quantity', format('Not enough %s in stock%s', it, case when bad = '' then '' else ' in lot ' || bad end)); end if;
    end loop;
  end if;
  if new.form = 'Livestock movement' and was <> 'trash' then
    foreach it in array array[d->>'Animal type', case when tg_op = 'UPDATE' then old.data->>'Animal type' end] loop
      if (select sum(case when data->>'Movement' in ('Death','Sale','Transfer Out') then -num(data,'Quantity') else num(data,'Quantity') end) from records where form = new.form and deleted_at is null and data->>'Animal type' = it) < 0 then
        perform fail('Quantity', 'That is more animals than are on the farm'); end if;
    end loop;
  end if;
  link := case new.form when 'Birth record' then 'Livestock movement' when 'Litter transfer' then 'Stock in' end;
  if tg_op = 'UPDATE' and new.deleted_at is not null then
    if (d ? 'Birth record' or d ? 'Litter transfer') and pg_trigger_depth() = 1 then raise exception 'This came from a birth record or litter transfer. Remove it there.'; end if;
    if was <> 'trash' then
    if new.form = 'Animal register' and exists (select 1 from records where form = 'Birth record' and deleted_at is null and same(data->>'Mother tag', d->>'Tag number')) then raise exception 'Births are recorded for this animal. Remove them first'; end if;
    if new.form = 'Broiler batch' and (exists (select 1 from records where form in ('Batch activity','Litter transfer') and deleted_at is null and same(data->>'Batch code', d->>'Batch code')) or exists (select 1 from records where form = 'Stock out' and deleted_at is null and same(data->>'Batch', d->>'Batch code'))) then raise exception 'Remove the batch activities and stock issues first'; end if;
    if new.form = 'Broiler batch' and exists (select 1 from transactions where same(batch, d->>'Batch code') and deleted_at is null) then raise exception 'Entries are recorded against this batch. Remove them first'; end if;
    end if;
    if link is not null then update records set deleted_at = new.deleted_at where form = link and data->>new.form = new.id::text and deleted_at is null; end if;
    update transactions set deleted_at = new.deleted_at where source_record = new.id and deleted_at is null;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.data is not distinct from old.data then return new; end if;
  if link is not null then
    if new.form = 'Birth record' then d := jsonb_build_object('Date', d->>'Date', 'Animal type', d->>'Count young as', 'Movement', 'Birth', 'Quantity', num(d,'Born alive'), 'Tag or batch', d->>'Mother tag', 'Birth record', new.id);
    else d := jsonb_build_object('Date', d->>'Date', 'Item', 'Poultry manure', 'Category', 'Fertiliser/Manure', 'Quantity', num(d,'Quantity'), 'Unit', d->>'Unit', 'Cost', num(d,'Quantity') * num(d,'Value per unit'), 'Litter transfer', new.id, 'Notes', 'Litter from batch ' || (d->>'Batch code')); end if;
    if tg_op = 'UPDATE' and exists (select 1 from records where form = link and data->>new.form = new.id::text and deleted_at is null) then
      if num(d,'Quantity') > 0 then update records set data = d where form = link and data->>new.form = new.id::text and deleted_at is null;
      else update records set deleted_at = now() where form = link and data->>new.form = new.id::text and deleted_at is null; end if;
    elsif num(d,'Quantity') > 0 then insert into records(form, data, created_by) values (link, d, new.created_by); end if;
  end if;
  perform sync_ledger(new);
  if tg_op = 'INSERT' and new.form = 'Batch activity' and new.data->>'Activity' = 'Sale' then perform start_selling(new.data->>'Batch code'); end if;
  if tg_op = 'INSERT' and new.form = 'Stock out' and new.data ? 'Request' then
    perform set_config('app.flag','stage',true);
    update records set data = data || '{"Status":"Issued"}' where id = (new.data->>'Request')::uuid;
    perform set_config('app.flag',was,true);
  end if;
  return new;
end $$;

-- ---------- money entries ----------
create or replace function public.fill_amount() returns trigger language plpgsql security definer set search_path = public as $$
declare p products; r text := my_role()::text; fl text := flag(); nested boolean := pg_trigger_depth() > 1; ch boolean := true; back int := back_days(); dept text;
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    if new.deleted_at is distinct from old.deleted_at and r is distinct from 'owner' and not nested and fl = '' then raise exception 'Deleting needs owner approval'; end if;
    ch := (new.entry_date,new.kind,new.product_id,new.department_id,new.quantity,new.unit_price,new.amount,new.category,new.payment_method,new.description,new.batch,new.birds,new.block,new.overhead) is distinct from
          (old.entry_date,old.kind,old.product_id,old.department_id,old.quantity,old.unit_price,old.amount,old.category,old.payment_method,old.description,old.batch,old.birds,old.block,old.overhead);
    if not ch then
      if r in ('manager','staff','storekeeper') and not nested and fl = '' then new.status := old.status; new.decided_by := old.decided_by; new.decided_at := old.decided_at; end if;
      return new;
    end if;
    if not nested and fl = '' and r <> 'owner' then
      if old.status <> 'pending' then raise exception 'Saved entries cannot be overwritten. Ask for a correction'; end if;
      if new.kind <> old.kind then raise exception 'Income cannot become an expense'; end if;
    end if;
  end if;
  if new.product_id is not null then
    select * into p from products where id = new.product_id; new.department_id := p.department_id;
    if tg_op = 'INSERT' then new.unit_price := p.unit_price;
    elsif new.product_id is distinct from old.product_id then new.unit_price := p.unit_price;
    elsif r is distinct from 'owner' or fl <> '' then new.unit_price := old.unit_price; end if;
    if coalesce(new.quantity,0) <= 0 then perform fail('quantity', 'Enter a quantity'); end if;
    if coalesce(new.unit_price,0) = 0 then perform fail('product_id', format('The owner must set a price for %s first', p.name)); end if;
    new.amount := new.quantity * new.unit_price;
    if p.unit ~* '^birds?$' and coalesce(trim(new.batch),'') <> '' then new.birds := new.quantity; end if;
  elsif new.quantity is not null and new.unit_price is not null then new.amount := new.quantity * new.unit_price; end if;
  if not nested then
    if new.entry_date is null or new.entry_date > farm_today() then perform fail('entry_date', 'The date cannot be in the future'); end if;
    if coalesce(new.amount,0) <= 0 or new.amount = 'NaN' then perform fail('amount', 'Enter an amount above zero'); end if;
    if new.department_id is null then perform fail('department_id', 'Choose a department'); end if;
    if coalesce(trim(new.category),'') = '' then perform fail('category', 'Choose a category'); end if;
    select name into dept from departments where id = new.department_id;
    if dept = 'Poultry' or new.kind = 'expense' then perform check_centre(dept, new.batch, new.block, new.overhead, 'batch', 'block'); end if;
    if coalesce(trim(new.batch),'') = '' and coalesce(trim(new.block),'') = '' then new.overhead := true; else new.overhead := false; end if;
  end if;
  if fl = 'correct' and not nested then new.status := old.status;
  elsif r in ('manager','staff','storekeeper') then
    if new.kind = 'expense' then new.status := 'pending';
    elsif tg_op = 'INSERT' then new.status := case when new.entry_date < farm_today() - back then 'pending' else 'approved' end; else new.status := old.status; end if;
    new.decided_by := null; new.decided_at := null;
  end if;
  if tg_op = 'INSERT' and via_ai() then new.status := 'pending'; new.decided_by := null; new.decided_at := null; end if;
  return new;
end $$;

create or replace function public.check_batch_entry() returns trigger language plpgsql security definer set search_path = public as $$
declare b jsonb; f numeric;
begin
  new.batch := nullif(trim(new.batch),'');
  if new.batch is null or new.kind = 'expense' then new.birds := null; end if;
  if new.batch is null or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' then if (new.batch,new.birds,new.entry_date,new.kind,new.product_id) is not distinct from (old.batch,old.birds,old.entry_date,old.kind,old.product_id) then return new; end if; end if;
  perform pg_advisory_xact_lock(hashtext('Batch activity'));
  b := check_batch(new.batch, new.entry_date, 'batch', 'entry_date'); new.batch := b->>'Batch code';
  if new.kind = 'income' and (coalesce(new.birds,0) > 0 or exists (select 1 from products where id = new.product_id and name ~* 'egg') or new.description ~* '^eggs?\M') then
    perform check_withdrawal(new.batch, new.entry_date, 'entry_date', case when coalesce(new.birds,0) > 0 then 'birds' else 'eggs' end); end if;
  if coalesce(new.birds,0) > 0 then
    if new.birds <> trunc(new.birds) then perform fail('birds', 'Birds must be a whole number'); end if;
    f := num(b,'Chicks placed') - birds_gone(new.batch, new.id);
    if new.birds > f then perform fail('birds', format('Only %s birds are left in batch %s', f, new.batch)); end if;
    perform start_selling(new.batch);
  end if;
  return new;
end $$;

-- ---------- decisions ----------
create or replace function public.decide_correction(request uuid, approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare c corrections; r text := my_role()::text; o jsonb; t transactions; keep jsonb; k text;
begin
  if r is null or r not in ('owner','manager') or not can('Approvals') then raise exception 'Managers and the owner approve corrections'; end if;
  select * into c from corrections where id = request and status = 'pending' for update;
  if c.id is null then raise exception 'This correction was already decided'; end if;
  if c.target = 'transactions' and r <> 'owner' then raise exception 'Only the owner approves changes to money entries'; end if;
  if r = 'manager' and c.requested_by = auth.uid() then raise exception 'Someone else must approve your own correction'; end if;
  update corrections set status = case when approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now() where id = c.id;
  if not approve then return; end if;
  perform set_config('app.flag','correct',true);
  if c.target = 'records' then
    select data into o from records where id = c.target_id and deleted_at is null;
    if o is null then raise exception 'That record was already removed'; end if;
    if o ? 'Birth record' or o ? 'Litter transfer' then raise exception 'Correct the birth record or litter transfer this came from'; end if;
    if c.action = 'remove' then update records set deleted_at = now() where id = c.target_id;
    else keep := '{}'; foreach k in array array['Stage','Status','Request','Closed on','Harvested on','Number'] loop if o ? k then keep := keep || jsonb_build_object(k, o->k); end if; end loop;
      update records set data = (c.new_data - array['Stage','Status','Request','Closed on','Harvested on','Number','Entered as','Birth record','Litter transfer']) || keep where id = c.target_id; end if;
  else
    select * into t from transactions where id = c.target_id and deleted_at is null;
    if t.id is null or t.source_record is not null then raise exception 'That entry was removed, or comes from payroll or a batch'; end if;
    if c.action = 'remove' then update transactions set deleted_at = now() where id = t.id;
    else t := jsonb_populate_record(t, c.new_data - array['id','kind','status','created_by','created_at','updated_at','updated_by','deleted_at','decided_by','decided_at','source_record']);
      update transactions set entry_date=t.entry_date, product_id=t.product_id, department_id=t.department_id, quantity=t.quantity, unit_price=t.unit_price, amount=t.amount, category=t.category, payment_method=t.payment_method, description=t.description, batch=t.batch, birds=t.birds, block=t.block, overhead=t.overhead where id = t.id; end if;
  end if;
  perform set_config('app.flag','',true);
end $$;

create or replace function public.set_stage(rec uuid, new_stage text, on_date date default null) returns void language plpgsql security definer set search_path = public as $$
declare x records; d jsonb; was text; steps text[]; f numeric; dt date := coalesce(on_date, farm_today());
begin
  if coalesce(my_role()::text,'') not in ('owner','manager') then raise exception 'Managers and the owner move stages'; end if;
  select * into x from records where id = rec and deleted_at is null and form in ('Broiler batch','Harvest plan') for update;
  if x.id is null then raise exception 'Not found'; end if;
  if not can(x.form) then raise exception 'Your role does not include this'; end if;
  perform pg_advisory_xact_lock(hashtext('Batch activity'));
  d := x.data; was := stage_of(x.form, d); steps := case x.form when 'Broiler batch' then array['Planned','Active','Depleting','Closed'] else array['Prepared','Planted','Harvesting','Harvested'] end;
  if array_position(steps, new_stage) is distinct from array_position(steps, was) + 1 then raise exception 'A % % cannot move straight to %', lower(was), case x.form when 'Broiler batch' then 'batch' else 'crop' end, lower(new_stage); end if;
  if dt > farm_today() then perform fail('Date', 'The date cannot be in the future'); end if;
  if new_stage = 'Active' then d := d || jsonb_build_object('Date placed', dt); if day(d,'Expected sale') <= dt then d := d - 'Expected sale'; end if; end if;
  if new_stage in ('Depleting','Closed') and dt < day(d,'Date placed') then perform fail('Date', 'That is before the birds were placed'); end if;
  if new_stage = 'Closed' then f := num(d,'Chicks placed') - birds_gone(d->>'Batch code', x.id);
    if f > 0 then raise exception '% birds are still alive. Record them as sold, dead or culled first', f; end if; d := d || jsonb_build_object('Closed on', dt); end if;
  if new_stage = 'Planted' then d := d || jsonb_build_object('Planted date', dt); if day(d,'Expected harvest') <= dt then perform fail('Date', 'Planting must be before the expected harvest'); end if; end if;
  if new_stage in ('Harvesting','Harvested') and dt <= day(d,'Planted date') then perform fail('Date', 'The harvest must be after planting'); end if;
  if new_stage = 'Harvested' then d := d || jsonb_build_object('Harvested on', dt); end if;
  perform set_config('app.flag','stage',true);
  update records set data = d || jsonb_build_object('Stage', new_stage) where id = x.id;
  perform set_config('app.flag','',true);
end $$;

create or replace function public.decide_request(rec uuid, approve boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role()::text,'') not in ('owner','manager') or not can('Approvals') then raise exception 'Managers and the owner approve requests'; end if;
  perform set_config('app.flag','stage',true);
  update records set data = data || jsonb_build_object('Status', case when approve then 'Approved' else 'Rejected' end) where id = rec and form = 'Stock request' and data->>'Status' = 'Waiting' and deleted_at is null;
  if not found then raise exception 'This request was already decided'; end if;
  perform set_config('app.flag','',true);
end $$;
create or replace function public.set_task_status(task uuid, new_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'Sign in first'; end if;
  if not can('Task') then raise exception 'Your role does not include tasks'; end if;
  if new_status not in ('To do','In progress','Done') then raise exception 'Unknown status'; end if;
  perform set_config('app.flag','stage',true);
  update records set data = data || jsonb_build_object('Status', new_status, 'Updated', now()) where id = task and form = 'Task' and deleted_at is null;
  if not found then raise exception 'Task not found'; end if;
  perform set_config('app.flag','',true);
end $$;
create or replace function public.log_access(event text) returns void language sql security definer set search_path = public as
$$ insert into audit_log(user_id, action) select auth.uid(), event where auth.uid() is not null and event in ('SIGN IN','SIGN OUT','TIMED OUT') $$;

create or replace function public.keep_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin if old.role::text = 'owner' and old.active and not exists (select 1 from profiles where role::text = 'owner' and active) then raise exception 'The farm must keep at least one active owner'; end if; return null; end $$;
drop trigger if exists y_owner on public.profiles;
create trigger y_owner after update or delete on public.profiles for each row execute function public.keep_owner();

create or replace function public.pick_lists() returns jsonb language sql stable security definer set search_path = public as $$
  select case when my_role() is null then '{}'::jsonb else (
    select coalesce(jsonb_object_agg(k, v), '{}') from (
      select k, jsonb_agg(distinct x order by x) v from (
        select case form when 'Stock in' then 'item' when 'Staff register' then 'employee' when 'Customers & debts' then 'customer' when 'Supplier' then 'supplier' when 'Asset register' then 'asset' when 'Animal register' then 'tag' when 'Poultry house' then 'house' when 'Plot' then 'block' when 'Broiler batch' then 'batchall' end k,
               trim(case form when 'Stock in' then data->>'Item' when 'Staff register' then data->>'Full name' when 'Customers & debts' then data->>'Buyer name' when 'Supplier' then data->>'Supplier name' when 'Asset register' then data->>'Description' when 'Animal register' then data->>'Tag number' when 'Poultry house' then data->>'House name' when 'Plot' then data->>'Plot name' when 'Broiler batch' then data->>'Batch code' end) x
        from records where deleted_at is null and coalesce(data->>'Status','') <> 'Exited'
        union all select case when deleted_at is not null then 'batchused' when stage_of(form, data) = 'Closed' then 'batchclosed' else 'batchcode' end, trim(data->>'Batch code') from records where form = 'Broiler batch' and (deleted_at is not null or stage_of(form, data) <> 'Planned')
          and (my_role()::text in ('owner','manager') or not exists (select 1 from profiles p where p.id = auth.uid() and cardinality(p.assigned) > 0 and not exists (select 1 from unnest(p.assigned) h where same(h, data->>'Poultry house'))))) s
      where k is not null and x <> '' group by k) g) end $$;

-- ---------- who can do what ----------
drop policy if exists r_see on public.records;
create policy r_see on public.records for select using (case public.my_role()::text when 'owner' then true when 'manager' then true
  when 'staff' then created_by = auth.uid() or form in ('Task','List option') when 'storekeeper' then created_by = auth.uid() or form in ('Task','List option','Stock in','Stock out','Stock request','Supplier') else false end);
drop policy if exists r_add on public.records;
create policy r_add on public.records for insert with check (created_by = auth.uid() and deleted_at is null and case public.my_role()::text when 'owner' then true when 'manager' then true
  when 'staff' then form in ('Batch activity','Health record','Vaccination & deworming','Crop production','Production record','Stock request','Document','List option')
  when 'storekeeper' then form in ('Stock in','Stock out','Stock request','Supplier','List option') else false end);
drop policy if exists tx_add on public.transactions;
create policy tx_add on public.transactions for insert with check (created_by = auth.uid() and deleted_at is null and
  (pg_trigger_depth() > 0 or source_record is null) and public.my_role()::text in ('owner','manager','staff'));
drop policy if exists p_see on public.profiles;
create policy p_see on public.profiles for select using (id = auth.uid() or public.my_role()::text in ('owner','manager'));
drop policy if exists a_see on public.audit_log;
create policy a_see on public.audit_log for select using (public.my_role()::text in ('owner','manager'));
-- products and departments are switched off, never erased
drop policy if exists pr_set on public.products; drop policy if exists pr_new on public.products; drop policy if exists pr_edit on public.products;
create policy pr_new on public.products for insert with check (public.my_role() = 'owner');
create policy pr_edit on public.products for update using (public.my_role() = 'owner') with check (public.my_role() = 'owner');
drop policy if exists d_set on public.departments; drop policy if exists d_new on public.departments; drop policy if exists d_edit on public.departments;
create policy d_new on public.departments for insert with check (public.my_role() = 'owner');
create policy d_edit on public.departments for update using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- internal helpers are not reachable from outside
revoke all on function public.birds_gone(text,uuid), public.withdrawal_end(text,date), public.check_withdrawal(text,date,text,text), public.check_batch(text,date,text,text), public.sync_ledger(public.records), public.start_selling(text) from public, anon, authenticated;
notify pgrst, 'reload schema';
