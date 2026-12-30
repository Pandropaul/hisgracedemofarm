-- Run AFTER farm_schema.sql
create function new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into profiles(id, full_name, active) values (new.id, new.email, false) on conflict do nothing; return new; end $$;
create trigger t_new_user after insert on auth.users for each row execute function new_user();
insert into profiles(id, full_name, active) select id, email, false from auth.users on conflict do nothing;
insert into departments(name) select unnest(array['Poultry','Goats','Urban Garden','Cattle','Piggery','Coffee Plantation','Banana Plantation','Tree Nursery','Internship Program','General Administration','Maize Production','Beans Production']) on conflict do nothing;
insert into storage.buckets(id, name, public) values ('documents','documents',false) on conflict do nothing;
create policy farm_upload on storage.objects for insert to authenticated with check (bucket_id = 'documents' and public.my_role() is not null);
create policy farm_read on storage.objects for select to authenticated using (bucket_id = 'documents' and exists (select 1 from public.documents d where d.storage_path = name));
