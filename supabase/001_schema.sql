-- His Grace Nsasa Demo Farm: core database for Supabase (run once in the SQL editor)
create type user_role as enum ('owner','manager','staff');
create table profiles (id uuid primary key references auth.users, full_name text not null,
  role user_role not null default 'staff', active boolean not null default true);
create table departments (id serial primary key, name text unique not null);
create table products (id serial primary key, name text unique not null, unit text not null,
  unit_price numeric(14,0) not null check (unit_price >= 0), department_id int not null references departments);
create table transactions (id uuid primary key default gen_random_uuid(), entry_date date not null default current_date,
  kind text not null check (kind in ('income','expense')), department_id int references departments,
  product_id int references products, quantity numeric(12,2) check (quantity > 0), unit_price numeric(14,0),
  amount numeric(14,0) not null default 0 check (amount >= 0), description text,
  created_by uuid not null default auth.uid() references profiles, deleted_at timestamptz);
create table documents (id uuid primary key default gen_random_uuid(), transaction_id uuid not null references transactions,
  storage_path text not null, uploaded_by uuid not null default auth.uid(), uploaded_at timestamptz default now());
create table delete_requests (id serial primary key, transaction_id uuid not null references transactions,
  reason text not null, requested_by uuid not null default auth.uid(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')), decided_by uuid, decided_at timestamptz);
create table audit_log (id bigserial primary key, at timestamptz not null default now(), user_id uuid,
  action text not null, table_name text, record_id text, old_data jsonb, new_data jsonb);

create function my_role() returns user_role language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;

-- price and amount are worked out on the server
create function fill_amount() returns trigger language plpgsql security definer set search_path = public as $$
declare p products;
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    if new.deleted_at is distinct from old.deleted_at and my_role() is distinct from 'owner' then
      raise exception 'Deleting needs owner approval'; end if;
  end if;
  if new.product_id is not null then
    select * into p from products where id = new.product_id;
    new.department_id := p.department_id;
    if tg_op = 'INSERT' or new.product_id is distinct from old.product_id or my_role() = 'staff' then
      new.unit_price := case when tg_op = 'UPDATE' and new.product_id = old.product_id then old.unit_price else p.unit_price end;
    end if;
    if new.quantity is null then raise exception 'Enter a quantity'; end if;
    new.amount := new.quantity * new.unit_price;
  end if;
  return new;
end $$;
create trigger t_amount before insert or update on transactions for each row execute function fill_amount();

-- every change is recorded
create function audit() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  insert into audit_log(user_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(n, o)->>'id', o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['transactions','products','profiles','documents','delete_requests','departments'] loop
    execute format('create trigger t_audit after insert or update or delete on %I for each row execute function audit()', t);
  end loop; end $$;

-- the app calls this at sign-in and sign-out
create function log_access(event text) returns void language sql security definer set search_path = public as
$$ insert into audit_log(user_id, action) select auth.uid(), left(event, 40) where auth.uid() is not null $$;

create function decide_delete(request int, approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if my_role() is distinct from 'owner' then raise exception 'Owner only'; end if;
  update delete_requests set status = case when approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now() where id = request and status = 'pending' returning transaction_id into t;
  if t is null then raise exception 'No pending request'; end if;
  if approve then update transactions set deleted_at = now() where id = t; end if;
end $$;

-- who can see and do what (no one can hard-delete records)
alter table profiles enable row level security;
alter table departments enable row level security;
alter table products enable row level security;
alter table transactions enable row level security;
alter table documents enable row level security;
alter table delete_requests enable row level security;
alter table audit_log enable row level security;
create policy p_see on profiles for select using (id = auth.uid() or my_role() = 'owner');
create policy p_add on profiles for insert with check (my_role() = 'owner');
create policy p_edit on profiles for update using (my_role() = 'owner');
create policy d_see on departments for select using (my_role() is not null);
create policy d_set on departments for all using (my_role() = 'owner') with check (my_role() = 'owner');
create policy pr_see on products for select using (my_role() is not null);
create policy pr_set on products for all using (my_role() = 'owner') with check (my_role() = 'owner');
-- staff: this month's income only
create policy tx_see on transactions for select using (my_role() in ('owner','manager') or
  (my_role() = 'staff' and kind = 'income' and deleted_at is null and entry_date >= date_trunc('month', current_date)));
create policy tx_add on transactions for insert with check (created_by = auth.uid() and deleted_at is null and
  (my_role() in ('owner','manager') or (my_role() = 'staff' and kind = 'income')));
create policy tx_edit on transactions for update using (my_role() in ('owner','manager') or
  (my_role() = 'staff' and created_by = auth.uid() and kind = 'income' and deleted_at is null));
create policy doc_see on documents for select using (exists (select 1 from transactions t where t.id = transaction_id));
create policy doc_add on documents for insert with check (uploaded_by = auth.uid() and exists (select 1 from transactions t where t.id = transaction_id));
create policy dr_see on delete_requests for select using (requested_by = auth.uid() or my_role() = 'owner');
create policy dr_add on delete_requests for insert with check (requested_by = auth.uid() and status = 'pending'
  and my_role() is not null and exists (select 1 from transactions t where t.id = transaction_id));
create policy a_see on audit_log for select using (my_role() = 'owner');
