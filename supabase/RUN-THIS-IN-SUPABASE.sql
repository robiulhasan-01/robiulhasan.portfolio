-- Contact messages sent from the portfolio form.
-- Run in: Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- Security model:
--   * RLS is ENABLED and stays enabled.
--   * The public (anon / publishable key) role may INSERT a message and nothing else.
--   * No SELECT / UPDATE / DELETE policy exists: nobody using the publishable key
--     can read or change messages. Read them in Dashboard -> Table Editor.

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  subject     text not null,
  message     text not null,
  created_at  timestamptz not null default now(),
  constraint contact_messages_email_check check (
    email = lower(email)
    and char_length(email) between 5 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'
  ),
  constraint contact_messages_subject_check check (char_length(subject) between 3 and 120),
  constraint contact_messages_message_check check (char_length(message) between 10 and 2000)
);

alter table public.contact_messages enable row level security;

revoke all on table public.contact_messages from anon, authenticated;
grant insert (email, subject, message) on table public.contact_messages to anon;

drop policy if exists "Public can send a message" on public.contact_messages;
create policy "Public can send a message"
  on public.contact_messages
  for insert
  to anon
  with check (
    char_length(email) between 5 and 254 and email = lower(email)
    and char_length(subject) between 3 and 120
    and char_length(message) between 10 and 2000
  );
