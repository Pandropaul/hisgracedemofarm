-- Version 2: expense approval, richer products, documents, tasks. Run after 004. Safe to run more than once.
alter table public.transactions add column if not exists status text not null default 'approved' check (status in ('approved','pending','rejected'));
alter table public.transactions add column if not exists decided_by uuid;
alter table public.transactions add column if not exists decided_at timestamptz;
alter table public.products add column if not exists category text;
alter table public.products add column if not exists cost_price numeric(14,0) check (cost_price >= 0);
alter table public.products add column if not exists code text;
alter table public.products add column if not exists description text;
alter table public.products add column if not exists active boolean not null default true;
alter table public.profiles add column if not exists job_title text;

create table if not exists public.app_settings (id int primary key default 1 check (id = 1), data jsonb not null default '{}');
alter table public.app_settings enable row level security;
grant select, insert, update on public.app_settings to authenticated;
drop policy if exists s_see on public.app_settings;
create policy s_see on public.app_settings for select using (public.my_role() is not null);
drop policy if exists s_set on public.app_settings;
create policy s_set on public.app_settings for all using (public.my_role() = 'owner') with check (public.my_role() = 'owner');
insert into public.app_settings(data) values ('{"name":"HIS GRACE NSASA DEMO FARM"}') on conflict do nothing;
create or replace function public.audit_settings() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into audit_log(user_id, action, table_name) values (auth.uid(), 'UPDATE', 'app_settings'); return null; end $$;
drop trigger if exists t_audit on public.app_settings;
create trigger t_audit after update on public.app_settings for each row execute function public.audit_settings();

-- photos and papers: small images and PDFs only
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','application/pdf'] where id = 'documents';

-- totals are worked out here; expenses from anyone but the owner wait for approval
create or replace function public.fill_amount() returns trigger language plpgsql security definer set search_path = public as $$
declare p products; r user_role := my_role();
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    if new.deleted_at is distinct from old.deleted_at and r is distinct from 'owner' then raise exception 'Deleting needs owner approval'; end if;
  end if;
  if new.product_id is not null then
    select * into p from products where id = new.product_id;
    new.department_id := p.department_id;
    if tg_op = 'INSERT' or new.product_id is distinct from old.product_id or r = 'staff' then
      new.unit_price := case when tg_op = 'UPDATE' and new.product_id = old.product_id then old.unit_price else p.unit_price end;
    end if;
    if new.quantity is null then raise exception 'Enter a quantity'; end if;
    if coalesce(new.unit_price,0) = 0 then raise exception 'The owner must set a price for % first', p.name; end if;
    new.amount := new.quantity * new.unit_price;
  elsif new.quantity is not null and new.unit_price is not null then
    new.amount := new.quantity * new.unit_price;
  end if;
  if r in ('manager','staff') then
    if new.kind = 'income' then new.status := 'approved';
    elsif tg_op = 'INSERT' then new.status := 'pending';
    elsif (new.amount,new.department_id,new.description,new.category,new.entry_date,new.kind,new.payment_method) is distinct from
          (old.amount,old.department_id,old.description,old.category,old.entry_date,old.kind,old.payment_method) then new.status := 'pending';
    else new.status := old.status; end if;
    if tg_op = 'INSERT' then new.decided_by := null; new.decided_at := null; else new.decided_by := old.decided_by; new.decided_at := old.decided_at; end if;
  end if;
  return new;
end $$;

create or replace function public.guard_linked() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and (old.source_record is not null or new.source_record is not null)
     and (to_jsonb(new) - 'status' - 'decided_by' - 'decided_at') is distinct from (to_jsonb(old) - 'status' - 'decided_by' - 'decided_at') then
    raise exception 'This entry comes from payroll or a broiler batch. Change it there.'; end if;
  return new;
end $$;

create or replace function public.decide_expense(entry uuid, approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare src uuid;
begin
  if my_role() is distinct from 'owner' then raise exception 'Owner only'; end if;
  update transactions set status = case when approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
    where id = entry and status = 'pending' and deleted_at is null returning source_record into src;
  if not found then raise exception 'Nothing is waiting for approval'; end if;
  if not approve and src is not null then update records set deleted_at = now() where id = src; end if;
end $$;

drop policy if exists tx_see on public.transactions;
create policy tx_see on public.transactions for select using (public.my_role() in ('owner','manager') or
  (public.my_role() = 'staff' and deleted_at is null and (created_by = auth.uid() or (kind = 'income' and entry_date >= date_trunc('month', current_date)))));
drop policy if exists tx_add on public.transactions;
create policy tx_add on public.transactions for insert with check (created_by = auth.uid() and deleted_at is null and
  (pg_trigger_depth() > 0 or source_record is null) and public.my_role() is not null);
drop policy if exists tx_edit on public.transactions;
create policy tx_edit on public.transactions for update using (public.my_role() in ('owner','manager') or
  (public.my_role() = 'staff' and created_by = auth.uid() and deleted_at is null));

-- registers whose details may be corrected later
create or replace function public.editable_forms() returns text[] language sql immutable as $$ select array['Staff register','Customers & debts','Asset register','Maintenance',
  'Health record','Vaccination & deworming','Plant register','Budget','Liability','Animal register','Crop production','Tree nursery record','Production record','Task','Harvest plan'] $$;
create or replace function public.check_record() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := new.data; bal numeric; b jsonb; used numeric; k text;
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by; new.created_at := old.created_at;
    if old.deleted_at is null and new.deleted_at is null and new.form = old.form and new.form = any(editable_forms()) then null;
    elsif new.data is distinct from old.data or new.form <> old.form then raise exception 'Delete the record and enter it again';
    elsif new.deleted_at is null or old.deleted_at is not null then raise exception 'Records can only be removed once'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.form));
  for k in select jsonb_object_keys(d) loop
    if k in ('Quantity','Cost','Unit cost','Basic pay','Allowances','Deductions','Invoiced','Paid','Original amount','Repaid','Budget','Chicks placed','Birds','Amount','Salvage value','Useful life (years)','Monthly salary','Input quantity','Output quantity','Area (acres)')
       and num(d,k) < 0 then raise exception '% cannot be negative', k; end if;
  end loop;
  if tg_op = 'INSERT' and new.form = 'Document' then
    if coalesce(d->>'Type','') not in ('Receipt','Invoice','Quotation','Delivery note') then raise exception 'Choose the document type'; end if;
    select count(*) + 1 into bal from records where form = 'Document' and data->>'Type' = d->>'Type';
    new.data := d || jsonb_build_object('Number', upper(left(d->>'Type',3)) || '-' || lpad(bal::int::text, 4, '0'));
  end if;
  if new.deleted_at is null then
    if num(d,'Paid') > num(d,'Invoiced') then raise exception 'Paid is more than invoiced'; end if;
    if num(d,'Repaid') > num(d,'Original amount') then raise exception 'Repaid is more than the original amount'; end if;
    if new.form = 'Salaries & wages' and num(d,'Deductions') > num(d,'Basic pay') + num(d,'Allowances') then
      raise exception 'Deductions are more than gross pay'; end if;
    if new.form = 'Animal register' and exists (select 1 from records where form = new.form and id <> new.id and deleted_at is null and lower(data->>'Tag number') = lower(d->>'Tag number')) then
      raise exception 'That tag number is already used'; end if;
    if new.form in ('Stock in','Stock out') and (coalesce(trim(d->>'Item'),'') = '' or num(d,'Quantity') <= 0) then
      raise exception 'Enter the item and a quantity'; end if;
    if new.form = 'Broiler batch' then
      if coalesce(trim(d->>'Batch code'),'') = '' or num(d,'Chicks placed') <= 0 then raise exception 'Enter batch code and chicks placed'; end if;
      if exists (select 1 from records where form = new.form and deleted_at is null and lower(data->>'Batch code') = lower(d->>'Batch code')) then
        raise exception 'That batch code already exists'; end if;
    end if;
    if new.form = 'Batch activity' then
      select data into b from records where form = 'Broiler batch' and deleted_at is null and lower(data->>'Batch code') = lower(d->>'Batch code');
      if b is null then raise exception 'Open the broiler batch first'; end if;
      if d->>'Activity' not in ('Chicks','Feed','Medicine','Other cost','Death','Sale') or d->>'Activity' is null then raise exception 'Choose an activity'; end if;
      if d->>'Activity' in ('Death','Sale') then
        select coalesce(sum(num(data,'Birds')),0) into used from records where form = new.form and deleted_at is null
          and lower(data->>'Batch code') = lower(d->>'Batch code') and data->>'Activity' in ('Death','Sale');
        if num(d,'Birds') <= 0 or used + num(d,'Birds') > num(b,'Chicks placed') then raise exception 'Bird count does not fit this batch'; end if;
      end if;
    end if;
  end if;
  return new;
end $$;

drop policy if exists r_see on public.records;
create policy r_see on public.records for select using (public.my_role() in ('owner','manager') or
  (public.my_role() = 'staff' and (created_by = auth.uid() or form = 'Task')));
drop policy if exists r_add on public.records;
create policy r_add on public.records for insert with check (created_by = auth.uid() and deleted_at is null and
  (public.my_role() in ('owner','manager') or (public.my_role() = 'staff' and form in ('Health record','Vaccination & deworming','Stock in','Stock out','Document'))));
drop policy if exists r_edit on public.records;
create policy r_edit on public.records for update using (public.my_role() = 'manager' and deleted_at is null and form = any(public.editable_forms()))
  with check (public.my_role() = 'manager' and deleted_at is null and form = any(public.editable_forms()));

create or replace function public.set_task_status(task uuid, new_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if my_role() is null then raise exception 'Sign in first'; end if;
  if new_status not in ('To do','In progress','Done') then raise exception 'Unknown status'; end if;
  update records set data = data || jsonb_build_object('Status', new_status, 'Updated', now()) where id = task and form = 'Task' and deleted_at is null;
  if not found then raise exception 'Task not found'; end if;
end $$;

-- names only, so every form can offer choices without opening the full registers to staff
create or replace function public.pick_lists() returns jsonb language sql stable security definer set search_path = public as $$
  select case when my_role() is null then '{}'::jsonb else (
    select coalesce(jsonb_object_agg(k, v), '{}') from (
      select k, jsonb_agg(distinct x order by x) v from (
        select case form when 'Stock in' then 'item' when 'Staff register' then 'employee' when 'Customers & debts' then 'customer' when 'Asset register' then 'asset' when 'Animal register' then 'tag' when 'Broiler batch' then 'batchcode' end k,
               trim(case form when 'Stock in' then data->>'Item' when 'Staff register' then data->>'Full name' when 'Customers & debts' then data->>'Buyer name' when 'Asset register' then data->>'Description' when 'Animal register' then data->>'Tag number' when 'Broiler batch' then data->>'Batch code' end) x
        from records where deleted_at is null and coalesce(data->>'Status','') <> 'Exited') s
      where k is not null and x <> '' group by k) g) end $$;

-- common products; the owner sets each price in the app
insert into public.products(name, unit, unit_price, category, department_id)
select v.n, v.u, 0, v.c, d.id from (values ('Eggs','tray','Poultry products','Poultry'),('Broiler (live)','bird','Poultry products','Poultry'),('Broiler (dressed)','kg','Poultry products','Poultry'),
 ('Milk','litre','Dairy','Cattle'),('Cow (live)','animal','Livestock','Cattle'),('Goat (live)','animal','Livestock','Goats'),('Pig (live)','animal','Livestock','Piggery'),('Piglet','animal','Livestock','Piggery'),
 ('Coffee (kiboko)','kg','Crops','Coffee Plantation'),('Matooke','bunch','Crops','Banana Plantation'),('Maize grain','kg','Crops','Maize Production'),('Maize flour','kg','Processed','Maize Production'),('Maize bran','kg','Processed','Maize Production'),
 ('Beans','kg','Crops','Beans Production'),('Vegetables','bundle','Crops','Urban Garden'),('Tree seedling','seedling','Nursery','Tree Nursery'),('Manure','bag','By-products','Cattle'),('Internship fee','intern','Services','Internship Program')) v(n,u,c,dn)
join public.departments d on d.name = v.dn on conflict (name) do nothing;
