-- ============================================================
-- ADMIN PANEL V2  (run once, after RUN-ADMIN-PANEL.sql)
-- Supabase Dashboard -> SQL Editor -> New query -> paste all -> Run. Safe to re-run.
--
-- Adds: message folders/stars/notes, newsletter admin access, projects & skills
-- (editable from the admin, read publicly by the site), and an admin login log.
-- RLS stays ON for every table. No secret / service_role key is used.
-- ============================================================

-- ---------- Messages: star, folders, private note ----------
alter table public.contact_messages
  add column if not exists is_starred boolean not null default false,
  add column if not exists status text not null default 'inbox',
  add column if not exists admin_note text,
  add column if not exists trashed_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'contact_messages_status_check') then
    alter table public.contact_messages
      add constraint contact_messages_status_check check (status in ('inbox','archived','spam','trash'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contact_messages_note_check') then
    alter table public.contact_messages
      add constraint contact_messages_note_check check (admin_note is null or char_length(admin_note) <= 2000);
  end if;
end $$;

create index if not exists contact_messages_status_created_idx
  on public.contact_messages (status, created_at desc);

grant update (is_starred, status, admin_note, trashed_at) on table public.contact_messages to authenticated;

-- ---------- Newsletter: table + admin read/delete ----------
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
create unique index if not exists newsletter_subscribers_email_key on public.newsletter_subscribers (email);
alter table public.newsletter_subscribers enable row level security;
revoke all on table public.newsletter_subscribers from anon, authenticated;
grant insert (email) on table public.newsletter_subscribers to anon;
grant select, delete on table public.newsletter_subscribers to authenticated;

drop policy if exists "Public can subscribe" on public.newsletter_subscribers;
create policy "Public can subscribe" on public.newsletter_subscribers
  for insert to anon
  with check (char_length(email) between 5 and 254 and email = lower(email));

drop policy if exists "Admins can read subscribers" on public.newsletter_subscribers;
create policy "Admins can read subscribers" on public.newsletter_subscribers
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins can delete subscribers" on public.newsletter_subscribers;
create policy "Admins can delete subscribers" on public.newsletter_subscribers
  for delete to authenticated using (public.is_admin());

-- ---------- Projects ----------
create table if not exists public.projects (
  id           uuid primary key default gen_random_uuid(),
  sort_order   integer not null default 0,
  name         text not null check (char_length(name) between 2 and 80),
  category     text not null default '' check (char_length(category) <= 60),
  description  text not null default '' check (char_length(description) <= 400),
  status       text not null default 'wip' check (status in ('live','wip')),
  tags         text[] not null default '{}' check (cardinality(tags) <= 12),
  repo_url     text check (repo_url is null or (repo_url ~* '^https?://' and char_length(repo_url) <= 300)),
  live_url     text check (live_url is null or (live_url ~* '^https?://' and char_length(live_url) <= 300)),
  visible      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.projects enable row level security;
revoke all on table public.projects from anon, authenticated;
grant select on table public.projects to anon;
grant select, insert, update, delete on table public.projects to authenticated;

drop policy if exists "Public can read visible projects" on public.projects;
create policy "Public can read visible projects" on public.projects
  for select to anon using (visible = true);
drop policy if exists "Admins manage projects" on public.projects;
create policy "Admins manage projects" on public.projects
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Skills ----------
create table if not exists public.skills (
  id          uuid primary key default gen_random_uuid(),
  sort_order  integer not null default 0,
  category    text not null check (category in ('frontend','backend','database','tools','ai')),
  name        text not null check (char_length(name) between 1 and 40),
  icon        text check (icon is null or icon ~ '^(sprite:i-[a-z]+|[a-z0-9._-]+/[a-z0-9._-]+\.svg)$'),
  invert      boolean not null default false,
  visible     boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.skills enable row level security;
revoke all on table public.skills from anon, authenticated;
grant select on table public.skills to anon;
grant select, insert, update, delete on table public.skills to authenticated;

drop policy if exists "Public can read visible skills" on public.skills;
create policy "Public can read visible skills" on public.skills
  for select to anon using (visible = true);
drop policy if exists "Admins manage skills" on public.skills;
create policy "Admins manage skills" on public.skills
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Admin login log ----------
create table if not exists public.admin_login_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event       text not null check (event in ('login','logout','password_change')),
  ip          text check (char_length(ip) <= 64),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
alter table public.admin_login_log enable row level security;
revoke all on table public.admin_login_log from anon, authenticated;
grant select on table public.admin_login_log to authenticated;
grant insert (event, ip, user_agent) on table public.admin_login_log to authenticated;

drop policy if exists "Admins read login log" on public.admin_login_log;
create policy "Admins read login log" on public.admin_login_log
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins write login log" on public.admin_login_log;
create policy "Admins write login log" on public.admin_login_log
  for insert to authenticated with check (public.is_admin() and user_id = auth.uid());

-- ---------- Starter content (only when the tables are empty) ----------
insert into public.projects (sort_order, name, category, description, status, tags, repo_url, live_url)
select * from (values
  (10, 'ImageHarvest', 'Web Application', 'A web application designed to discover images across websites and download them in their original resolution.', 'wip', array['React','Node.js','Playwright','Image Processing','ZIP Export'], null, null),
  (20, 'Webs Kids', 'E-commerce', 'A Bangladesh-focused single-vendor e-commerce web application.', 'wip', array['React','Tailwind CSS','PHP Laravel','MySQL'], null, null),
  (30, 'AdGenius AI', 'AI SaaS Concept', 'An AI-powered SaaS concept focused on advertising and creative workflows.', 'wip', array['Next.js','React','TypeScript','Tailwind CSS'], null, null),
  (40, 'Excellence Academy', 'Education', 'An educational brand and digital platform project.', 'live', array['Brand','Web Platform'], null, 'https://excellenceacademybd.org'),
  (50, 'PlayCity', 'Brand · Digital', 'A digital project connected to an indoor playground and food court brand.', 'wip', array['Brand','Web'], null, null),
  (60, 'SEANAL', 'Fashion · Commerce', 'A thrift fashion brand and digital commerce project.', 'live', array['Brand','Digital Commerce'], null, 'https://seanal.banikh.com')
) as v(sort_order, name, category, description, status, tags, repo_url, live_url)
where not exists (select 1 from public.projects);

insert into public.skills (sort_order, category, name, icon, invert)
select * from (values
  (10,  'frontend', 'HTML5', 'html5/html5-original.svg', false),
  (20,  'frontend', 'CSS3', 'css3/css3-original.svg', false),
  (30,  'frontend', 'JavaScript', 'javascript/javascript-original.svg', false),
  (40,  'frontend', 'React.js', 'react/react-original.svg', false),
  (50,  'frontend', 'Tailwind CSS', 'tailwindcss/tailwindcss-original.svg', false),
  (60,  'frontend', 'Next.js', 'nextjs/nextjs-original.svg', true),
  (10,  'backend',  'PHP', 'php/php-original.svg', false),
  (20,  'backend',  'Laravel', 'laravel/laravel-original.svg', false),
  (30,  'backend',  'Node.js', 'nodejs/nodejs-original.svg', false),
  (10,  'database', 'MySQL', 'mysql/mysql-original.svg', false),
  (20,  'database', 'MongoDB', 'mongodb/mongodb-original.svg', false),
  (10,  'tools',    'Git', 'git/git-original.svg', false),
  (20,  'tools',    'GitHub', 'github/github-original.svg', true),
  (30,  'tools',    'VS Code', 'vscode/vscode-original.svg', false),
  (40,  'tools',    'npm', 'npm/npm-original-wordmark.svg', false),
  (50,  'tools',    'Vite', 'vitejs/vitejs-original.svg', false),
  (60,  'tools',    'Postman', 'postman/postman-original.svg', false),
  (10,  'ai',       'AI Tools', 'sprite:i-spark', false),
  (20,  'ai',       'Prompt Engineering', 'sprite:i-prompt', false),
  (30,  'ai',       'Vibe Coding', 'sprite:i-vibe', false)
) as v(sort_order, category, name, icon, invert)
where not exists (select 1 from public.skills);

notify pgrst, 'reload schema';
