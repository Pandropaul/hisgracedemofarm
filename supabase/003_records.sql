-- Run once, after setup2.sql: storage for the farm registers
create table public.records (id uuid primary key default gen_random_uuid(), form text not null, data jsonb not null,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), deleted_at timestamptz);
alter table public.records enable row level security;
grant select, insert, update on public.records to authenticated;
create policy r_see on public.records for select using (public.my_role() in ('owner','manager') or
  (public.my_role() = 'staff' and created_by = auth.uid()));
create policy r_add on public.records for insert with check (created_by = auth.uid() and deleted_at is null and
  (public.my_role() in ('owner','manager') or (public.my_role() = 'staff' and form in ('Health record','Vaccination & deworming','Stock in','Stock out'))));
create policy r_remove on public.records for update using (public.my_role() = 'owner');
create trigger t_audit after insert or update or delete on public.records for each row execute function public.audit();
