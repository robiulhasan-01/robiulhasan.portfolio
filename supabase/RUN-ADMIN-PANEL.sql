-- ============================================================
-- ADMIN PANEL SETUP  (run once, in the SAME Supabase project)
-- Supabase Dashboard -> SQL Editor -> New query -> paste all -> Run
-- Safe to re-run.
--
-- BEFORE running PART B, create your admin login:
--   Dashboard -> Authentication -> Users -> Add user -> Create new user
--   (use the email below, set a strong password, tick "Auto Confirm User")
--
-- Security model:
--   * RLS stays ON.
--   * Only users listed in public.admin_users can read, mark-as-read or delete messages.
--   * The public (anon) role can still ONLY insert new messages.
--   * No secret / service_role key is needed anywhere.
-- ============================================================

-- ---------- PART A: schema + policies ----------

alter table public.contact_messages
  add column if not exists is_read boolean not null default false;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admin_users enable row level security;
revoke all on table public.admin_users from anon, authenticated;
-- (no policies on admin_users: nobody can read or edit it through the API)

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Privileges for logged-in users (policies below limit them to admins only)
grant select, delete on table public.contact_messages to authenticated;
grant update (is_read) on table public.contact_messages to authenticated;

drop policy if exists "Admins can read messages" on public.contact_messages;
create policy "Admins can read messages"
  on public.contact_messages for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update messages" on public.contact_messages;
create policy "Admins can update messages"
  on public.contact_messages for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete messages" on public.contact_messages;
create policy "Admins can delete messages"
  on public.contact_messages for delete to authenticated
  using (public.is_admin());

-- ---------- PART B: make your user an admin ----------
-- Change the email if you used a different one when creating the user.

insert into public.admin_users (user_id)
select id from auth.users where email = 'mdrobiulhasanrayhan3@gmail.com'
on conflict do nothing;

-- Shows 1 row if it worked (0 rows = the user was not created yet or the email differs):
select u.email as admin_email from public.admin_users a join auth.users u on u.id = a.user_id;

notify pgrst, 'reload schema';
