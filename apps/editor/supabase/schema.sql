-- =============================================================
-- Reviton / Pascal Editor - Supabase schema
-- Run in Supabase Dashboard > SQL Editor.
-- Safe to run more than once.
-- =============================================================

create extension if not exists pgcrypto;

-- -------------------------------------------------------------
-- Helpers
-- -------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -------------------------------------------------------------
-- Users and groups
-- -------------------------------------------------------------

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists user_profiles_set_updated_at on public.user_profiles;
create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  color text default '#6366f1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists groups_set_updated_at on public.groups;
create trigger groups_set_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists group_members_user_idx
  on public.group_members(user_id);

-- -------------------------------------------------------------
-- Parameter permissions
-- -------------------------------------------------------------

create table if not exists public.parameter_permissions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  node_kind text not null,
  parameter_key text not null,
  can_write boolean not null default true,
  created_at timestamptz not null default now(),
  unique (group_id, node_kind, parameter_key)
);

create index if not exists parameter_permissions_group_kind_idx
  on public.parameter_permissions(group_id, node_kind);

create table if not exists public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  field_type text not null default 'text'
    check (field_type in ('text', 'number', 'date', 'boolean', 'enum')),
  node_kind text not null default '*',
  options jsonb,
  unit text,
  required boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists custom_fields_node_kind_idx
  on public.custom_fields(node_kind);

create table if not exists public.custom_field_permissions (
  id uuid primary key default gen_random_uuid(),
  custom_field_id uuid not null references public.custom_fields(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  can_write boolean not null default true,
  unique (custom_field_id, group_id)
);

-- -------------------------------------------------------------
-- Scene persistence
-- These mirror the local SQLite store shape and are ready for a
-- Supabase-backed SceneStore implementation.
-- -------------------------------------------------------------

create table if not exists public.projects (
  id text primary key,
  name text not null check (length(name) between 1 and 200),
  owner_id uuid references auth.users(id) on delete set null,
  is_private boolean not null default false,
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create table if not exists public.scenes (
  id text primary key,
  name text not null check (length(name) between 1 and 200),
  project_id text references public.projects(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,
  thumbnail_url text,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  size_bytes integer not null default 0 check (size_bytes >= 0),
  node_count integer not null default 0 check (node_count >= 0),
  graph_json jsonb not null
);

create index if not exists scenes_project_updated_idx
  on public.scenes(project_id, updated_at desc);
create index if not exists scenes_owner_updated_idx
  on public.scenes(owner_id, updated_at desc);

drop trigger if exists scenes_set_updated_at on public.scenes;
create trigger scenes_set_updated_at
  before update on public.scenes
  for each row execute function public.set_updated_at();

create table if not exists public.scene_revisions (
  scene_id text not null references public.scenes(id) on delete cascade,
  version integer not null check (version >= 1),
  graph_json jsonb not null,
  author_kind text not null default 'user',
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (scene_id, version)
);

create table if not exists public.scene_events (
  event_id bigint generated by default as identity primary key,
  scene_id text not null references public.scenes(id) on delete cascade,
  version integer not null check (version >= 1),
  kind text not null,
  created_at timestamptz not null default now(),
  graph_json jsonb not null
);

create index if not exists scene_events_scene_event_idx
  on public.scene_events(scene_id, event_id);

-- -------------------------------------------------------------
-- Audit log
-- -------------------------------------------------------------

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  user_name text not null default '',
  scene_id text not null,
  node_id text not null,
  node_kind text not null,
  node_label text,
  action text not null check (action in ('create', 'update', 'delete')),
  field_key text,
  field_label text,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_scene_node_idx
  on public.audit_log(scene_id, node_id, created_at desc);
create index if not exists audit_log_user_idx
  on public.audit_log(user_id, created_at desc);
create index if not exists audit_log_created_at_idx
  on public.audit_log(created_at desc);

-- -------------------------------------------------------------
-- RLS
-- -------------------------------------------------------------

alter table public.user_profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.parameter_permissions enable row level security;
alter table public.custom_fields enable row level security;
alter table public.custom_field_permissions enable row level security;
alter table public.projects enable row level security;
alter table public.scenes enable row level security;
alter table public.scene_revisions enable row level security;
alter table public.scene_events enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists "users read all profiles" on public.user_profiles;
create policy "users read all profiles"
  on public.user_profiles for select to authenticated using (true);

drop policy if exists "users update own profile" on public.user_profiles;
create policy "users update own profile"
  on public.user_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "admin manages profiles" on public.user_profiles;
create policy "admin manages profiles"
  on public.user_profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read groups" on public.groups;
create policy "authenticated read groups"
  on public.groups for select to authenticated using (true);

drop policy if exists "admin manages groups" on public.groups;
create policy "admin manages groups"
  on public.groups for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read group members" on public.group_members;
create policy "authenticated read group members"
  on public.group_members for select to authenticated using (true);

drop policy if exists "admin manages group members" on public.group_members;
create policy "admin manages group members"
  on public.group_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read parameter permissions" on public.parameter_permissions;
create policy "authenticated read parameter permissions"
  on public.parameter_permissions for select to authenticated using (true);

drop policy if exists "admin manages parameter permissions" on public.parameter_permissions;
create policy "admin manages parameter permissions"
  on public.parameter_permissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read custom fields" on public.custom_fields;
create policy "authenticated read custom fields"
  on public.custom_fields for select to authenticated using (true);

drop policy if exists "admin manages custom fields" on public.custom_fields;
create policy "admin manages custom fields"
  on public.custom_fields for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read custom field permissions" on public.custom_field_permissions;
create policy "authenticated read custom field permissions"
  on public.custom_field_permissions for select to authenticated using (true);

drop policy if exists "admin manages custom field permissions" on public.custom_field_permissions;
create policy "admin manages custom field permissions"
  on public.custom_field_permissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read projects" on public.projects;
create policy "authenticated read projects"
  on public.projects for select to authenticated
  using (not is_private or owner_id = auth.uid() or public.is_admin());

drop policy if exists "authenticated create projects" on public.projects;
create policy "authenticated create projects"
  on public.projects for insert to authenticated
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "owners and admins update projects" on public.projects;
create policy "owners and admins update projects"
  on public.projects for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "owners and admins delete projects" on public.projects;
create policy "owners and admins delete projects"
  on public.projects for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

drop policy if exists "authenticated read scenes" on public.scenes;
create policy "authenticated read scenes"
  on public.scenes for select to authenticated
  using (
    owner_id = auth.uid()
    or public.is_admin()
    or project_id is null
    or exists (
      select 1 from public.projects p
      where p.id = scenes.project_id
        and (not p.is_private or p.owner_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "authenticated create scenes" on public.scenes;
create policy "authenticated create scenes"
  on public.scenes for insert to authenticated
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "owners and admins update scenes" on public.scenes;
create policy "owners and admins update scenes"
  on public.scenes for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "owners and admins delete scenes" on public.scenes;
create policy "owners and admins delete scenes"
  on public.scenes for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

drop policy if exists "authenticated read scene revisions" on public.scene_revisions;
create policy "authenticated read scene revisions"
  on public.scene_revisions for select to authenticated
  using (
    exists (
      select 1 from public.scenes s
      where s.id = scene_revisions.scene_id
        and (s.owner_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "owners and admins create scene revisions" on public.scene_revisions;
create policy "owners and admins create scene revisions"
  on public.scene_revisions for insert to authenticated
  with check (
    exists (
      select 1 from public.scenes s
      where s.id = scene_revisions.scene_id
        and (s.owner_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "authenticated read scene events" on public.scene_events;
create policy "authenticated read scene events"
  on public.scene_events for select to authenticated
  using (
    exists (
      select 1 from public.scenes s
      where s.id = scene_events.scene_id
        and (s.owner_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "owners and admins create scene events" on public.scene_events;
create policy "owners and admins create scene events"
  on public.scene_events for insert to authenticated
  with check (
    exists (
      select 1 from public.scenes s
      where s.id = scene_events.scene_id
        and (s.owner_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "admin reads audit log" on public.audit_log;
create policy "admin reads audit log"
  on public.audit_log for select to authenticated
  using (public.is_admin());

drop policy if exists "authenticated inserts audit log" on public.audit_log;
create policy "authenticated inserts audit log"
  on public.audit_log for insert to authenticated
  with check (user_id = auth.uid());

-- -------------------------------------------------------------
-- Starter groups
-- -------------------------------------------------------------

insert into public.groups (name, description, color)
values
  ('Admin', 'Full access', '#ef4444'),
  ('Electrical', 'Electrical modelers', '#f59e0b'),
  ('Plumbing', 'Hydraulic and sanitary modelers', '#0ea5e9'),
  ('Viewer', 'Read-only users', '#64748b')
on conflict (name) do nothing;
