-- Version 1 rules. Safe to run more than once.
alter table public.transactions add column if not exists category text;
alter table public.transactions add column if not exists payment_method text;
alter table public.transactions add column if not exists source_record uuid references public.records(id);

create or replace function public.num(d jsonb, k text) returns numeric language sql immutable as
$$ select coalesce(nullif(d->>k,'')::numeric, 0) $$;

-- entries created from payroll or a broiler batch can only change through that record
create or replace function public.guard_linked() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and (old.source_record is not null or new.source_record is not null) then
    raise exception 'This entry comes from payroll or a broiler batch. Change it there.'; end if;
  return new;
end $$;
drop trigger if exists a_guard on public.transactions;
create trigger a_guard before update on public.transactions for each row execute function public.guard_linked();
drop policy if exists tx_add on public.transactions;
create policy tx_add on public.transactions for insert with check (created_by = auth.uid() and deleted_at is null and
  (pg_trigger_depth() > 0 or source_record is null) and
  (public.my_role() in ('owner','manager') or (public.my_role() = 'staff' and kind = 'income')));

create or replace function public.check_record() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := new.data; bal numeric; b jsonb; used numeric; k text;
begin
  if tg_op = 'UPDATE' then
    if new.data is distinct from old.data or new.form <> old.form then raise exception 'Delete the record and enter it again'; end if;
    if new.deleted_at is null or old.deleted_at is not null then raise exception 'Records can only be removed once'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(new.form));
  for k in select jsonb_object_keys(d) loop
    if k in ('Quantity','Cost','Unit cost','Basic pay','Allowances','Deductions','Invoiced','Paid','Original amount','Repaid','Budget','Chicks placed','Birds','Amount','Salvage value','Useful life (years)','Monthly salary','Input quantity','Output quantity','Area (acres)')
       and num(d,k) < 0 then raise exception '% cannot be negative', k; end if;
  end loop;
  if tg_op = 'INSERT' then
    if num(d,'Paid') > num(d,'Invoiced') then raise exception 'Paid is more than invoiced'; end if;
    if num(d,'Repaid') > num(d,'Original amount') then raise exception 'Repaid is more than the original amount'; end if;
    if new.form = 'Salaries & wages' and num(d,'Deductions') > num(d,'Basic pay') + num(d,'Allowances') then
      raise exception 'Deductions are more than gross pay'; end if;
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
drop trigger if exists a_check on public.records;
create trigger a_check before insert or update on public.records for each row execute function public.check_record();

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
    update transactions set deleted_at = new.deleted_at where source_record = new.id and deleted_at is null;
    return new;
  end if;
  if new.form = 'Salaries & wages' then
    amt := num(d,'Basic pay') + num(d,'Allowances'); k := 'expense'; cat := 'Labor/Wages';
    select id into dept from departments where name = coalesce(nullif(d->>'Department',''),'General Administration');
    dt := nullif(d->>'Pay date','')::date;
  elsif new.form = 'Batch activity' and d->>'Activity' <> 'Death' then
    amt := num(d,'Amount');
    k := case when d->>'Activity' = 'Sale' then 'income' else 'expense' end;
    cat := case d->>'Activity' when 'Sale' then 'Sales' when 'Chicks' then 'Animal Purchase' when 'Feed' then 'Feed' when 'Medicine' then 'Veterinary/Medicine' else 'Other' end;
    select id into dept from departments where name = 'Poultry';
    dt := nullif(d->>'Date','')::date;
  end if;
  if amt > 0 then
    insert into transactions(entry_date, kind, amount, category, description, department_id, created_by, source_record)
    values (coalesce(dt, current_date), k, amt, cat, new.form || ': ' || coalesce(d->>'Employee name', d->>'Batch code', ''), dept, new.created_by, new.id);
  end if;
  return new;
end $$;
drop trigger if exists b_after on public.records;
create trigger b_after after insert or update on public.records for each row execute function public.after_record();
