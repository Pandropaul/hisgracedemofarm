-- Version 2.2: poultry batches of any bird, with costs and sales from Entries. Run after 006. Safe to run more than once.
alter table public.transactions add column if not exists batch text;
alter table public.transactions add column if not exists birds numeric(12,0) check (birds >= 0);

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
    if k in ('Quantity','Cost','Unit cost','Basic pay','Allowances','Deductions','Invoiced','Paid','Original amount','Repaid','Budget','Chicks placed','Cost per bird','Birds','Amount','Salvage value','Useful life (years)','Monthly salary','Input quantity','Output quantity','Area (acres)')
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
        used := used + (select coalesce(sum(birds),0) from transactions where lower(batch) = lower(d->>'Batch code') and deleted_at is null and status <> 'rejected');
        if num(d,'Birds') <= 0 or used + num(d,'Birds') > num(b,'Chicks placed') then raise exception 'Bird count does not fit this batch'; end if;
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.after_record() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := new.data; amt numeric := 0; k text; cat text; dept int; dt date;
begin
  -- stock and animal numbers may never go below zero
  if new.form in ('Stock in','Stock out') and exists (
    select 1 from records where form in ('Stock in','Stock out') and deleted_at is null and lower(trim(data->>'Item')) = lower(trim(d->>'Item'))
    having sum(case when form = 'Stock in' then num(data,'Quantity') else -num(data,'Quantity') end) < 0) then
    raise exception 'Not enough % in stock', d->>'Item'; end if;
  if new.form = 'Livestock movement' and exists (
    select 1 from records where form = new.form and deleted_at is null and data->>'Animal type' = d->>'Animal type'
    having sum(case when data->>'Movement' in ('Death','Sale','Transfer Out') then -num(data,'Quantity') else num(data,'Quantity') end) < 0) then
    raise exception 'That is more animals than are on the farm'; end if;
  if tg_op = 'UPDATE' then
    if new.form = 'Broiler batch' and exists (select 1 from records where form = 'Batch activity' and deleted_at is null and lower(data->>'Batch code') = lower(d->>'Batch code')) then
      raise exception 'Remove the batch activities first'; end if;
    if new.form = 'Broiler batch' and exists (select 1 from transactions where lower(batch) = lower(d->>'Batch code') and deleted_at is null) then
      raise exception 'Entries are recorded against this batch. Remove them first'; end if;
    update transactions set deleted_at = new.deleted_at where source_record = new.id and deleted_at is null;
    return new;
  end if;
  if new.form = 'Salaries & wages' then
    amt := num(d,'Basic pay') + num(d,'Allowances'); k := 'expense'; cat := 'Labor/Wages';
    select id into dept from departments where name = coalesce(nullif(d->>'Department',''),'General Administration');
    dt := nullif(d->>'Pay date','')::date;
  elsif new.form = 'Broiler batch' then
    amt := num(d,'Cost per bird') * num(d,'Chicks placed'); k := 'expense'; cat := 'Animal Purchase';
    select id into dept from departments where name = 'Poultry';
    dt := nullif(d->>'Date placed','')::date;
  elsif new.form = 'Batch activity' and d->>'Activity' <> 'Death' then
    amt := num(d,'Amount');
    k := case when d->>'Activity' = 'Sale' then 'income' else 'expense' end;
    cat := case d->>'Activity' when 'Sale' then 'Sales' when 'Chicks' then 'Animal Purchase' when 'Feed' then 'Feed' when 'Medicine' then 'Veterinary/Medicine' else 'Other' end;
    select id into dept from departments where name = 'Poultry';
    dt := nullif(d->>'Date','')::date;
  end if;
  if amt > 0 then
    insert into transactions(entry_date, kind, amount, category, description, department_id, created_by, source_record)
    values (coalesce(dt, current_date), k, amt, cat, case new.form when 'Broiler batch' then 'Birds bought, batch' when 'Batch activity' then 'Batch ' || lower(d->>'Activity') else new.form end || ': ' || coalesce(d->>'Employee name', d->>'Batch code', ''), dept, new.created_by, new.id);
  end if;
  return new;
end $$;

-- an entry marked with a batch must fit that batch
create or replace function public.check_batch_entry() returns trigger language plpgsql security definer set search_path = public as $$
declare b jsonb; used numeric;
begin
  new.batch := nullif(trim(new.batch),'');
  if new.batch is null or new.kind = 'expense' then new.birds := null; end if;
  if new.batch is null or new.deleted_at is not null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('Batch activity'));
  select data into b from records where form = 'Broiler batch' and deleted_at is null and lower(data->>'Batch code') = lower(new.batch);
  if b is null then raise exception 'There is no poultry batch called %', new.batch; end if;
  new.batch := b->>'Batch code';
  if coalesce(new.birds,0) > 0 then
    select coalesce(sum(num(data,'Birds')),0) into used from records where form = 'Batch activity' and deleted_at is null and lower(data->>'Batch code') = lower(new.batch) and data->>'Activity' in ('Death','Sale');
    used := used + (select coalesce(sum(birds),0) from transactions where batch = new.batch and id <> new.id and deleted_at is null and status <> 'rejected');
    if used + new.birds > num(b,'Chicks placed') then raise exception 'Only % birds are left in batch %', num(b,'Chicks placed') - used, new.batch; end if;
  end if;
  return new;
end $$;
drop trigger if exists u_batch on public.transactions;
create trigger u_batch before insert or update on public.transactions for each row execute function public.check_batch_entry();

insert into public.products(name, unit, unit_price, category, department_id)
select v.n, 'bird', 0, 'Poultry products', d.id from (values ('Kuroiler (live)'),('Layer, off-lay (live)'),('Duck (live)'),('Turkey (live)'),('Local chicken (live)')) v(n)
join public.departments d on d.name = 'Poultry' on conflict (name) do nothing;
