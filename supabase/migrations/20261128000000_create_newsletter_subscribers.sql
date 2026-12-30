-- Newsletter subscribers for the portfolio.
-- Run in: Supabase Dashboard -> SQL Editor (project sdrfhlvdmrqnwiniyzdc).
-- Safe to re-run.
--
-- Security model:
--   * RLS is ENABLED and stays enabled.
--   * The public (anon / publishable key) role may INSERT an email and nothing else.
--   * No SELECT / UPDATE / DELETE policy exists, so nobody using the publishable
--     key can read, change or remove subscriber emails.
--   * Read subscribers yourself from the Dashboard (Table Editor) or with the
--     service role on a trusted server.

create table if not exists public.newsletter_subscribers (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  created_at  timestamptz not null default now(),
  constraint newsletter_subscribers_email_check check (
    email = lower(email)
    and char_length(email) between 5 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'
  )
);

-- One row per address (emails are stored lower-case by the backend).
create unique index if not exists newsletter_subscribers_email_key
  on public.newsletter_subscribers (email);

alter table public.newsletter_subscribers enable row level security;

-- Start from zero privileges, then grant only what is needed.
revoke all on table public.newsletter_subscribers from anon, authenticated;
grant insert (email) on table public.newsletter_subscribers to anon;

drop policy if exists "Public can subscribe" on public.newsletter_subscribers;
create policy "Public can subscribe"
  on public.newsletter_subscribers
  for insert
  to anon
  with check (char_length(email) between 5 and 254 and email = lower(email));
