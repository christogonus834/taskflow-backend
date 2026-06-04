-- ============================================================
--  TaskFlow — Supabase SQL Schema
--  Run this in your Supabase project:
--  Dashboard → SQL Editor → paste & run
-- ============================================================

-- Extensions
create extension if not exists "uuid-ossp";

-- ── Users ────────────────────────────────────────────────────
create table if not exists users (
  id            uuid primary key default uuid_generate_v4(),
  first_name    text not null,
  last_name     text not null default '',
  email         text not null unique,
  password_hash text not null,
  role          text not null default 'member' check (role in ('admin','member')),
  avatar_color  text not null default '#2563EB',
  avatar_url    text,
  bio           text not null default '',
  created_at    timestamptz not null default now()
);

-- ── Boards ───────────────────────────────────────────────────
create table if not exists boards (
  id          uuid primary key default uuid_generate_v4(),
  name        text not null,
  description text not null default '',
  emoji       text not null default '📋',
  color       text not null default '#2563EB',
  owner_id    uuid not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Board members ─────────────────────────────────────────────
create table if not exists board_members (
  board_id   uuid not null references boards(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  role       text not null default 'member' check (role in ('admin','member')),
  primary key (board_id, user_id)
);

-- ── Columns ───────────────────────────────────────────────────
create table if not exists columns (
  id         uuid primary key default uuid_generate_v4(),
  board_id   uuid not null references boards(id) on delete cascade,
  title      text not null,
  color      text not null default '#94A3B8',
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

-- ── Labels ────────────────────────────────────────────────────
create table if not exists labels (
  id       uuid primary key default uuid_generate_v4(),
  board_id uuid not null references boards(id) on delete cascade,
  name     text not null,
  color    text not null default '#94A3B8'
);

-- ── Cards ─────────────────────────────────────────────────────
create table if not exists cards (
  id          uuid primary key default uuid_generate_v4(),
  column_id   uuid not null references columns(id) on delete cascade,
  board_id    uuid not null references boards(id) on delete cascade,
  title       text not null,
  description text not null default '',
  priority    text not null default 'medium' check (priority in ('high','medium','low')),
  due_date    date,
  position    integer not null default 0,
  cover_color text,
  cover_url   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Card members ──────────────────────────────────────────────
create table if not exists card_members (
  card_id uuid not null references cards(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (card_id, user_id)
);

-- ── Card labels ───────────────────────────────────────────────
create table if not exists card_labels (
  card_id  uuid not null references cards(id) on delete cascade,
  label_id uuid not null references labels(id) on delete cascade,
  primary key (card_id, label_id)
);

-- ── Checklists ────────────────────────────────────────────────
create table if not exists checklists (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references cards(id) on delete cascade,
  title      text not null default 'Checklist',
  created_at timestamptz not null default now()
);

-- ── Checklist items ───────────────────────────────────────────
create table if not exists checklist_items (
  id            uuid primary key default uuid_generate_v4(),
  checklist_id  uuid not null references checklists(id) on delete cascade,
  text          text not null,
  done          boolean not null default false,
  created_at    timestamptz not null default now()
);

-- ── Comments ──────────────────────────────────────────────────
create table if not exists comments (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references cards(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  text       text not null,
  edited     boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── Attachments ───────────────────────────────────────────────
create table if not exists attachments (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references cards(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  name       text not null,
  url        text not null,
  type       text not null default 'link',
  created_at timestamptz not null default now()
);

-- ── Notifications ─────────────────────────────────────────────
create table if not exists notifications (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid not null references users(id) on delete cascade,
  title      text not null,
  body       text not null,
  link       text,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── Activity log ──────────────────────────────────────────────
create table if not exists activity (
  id         uuid primary key default uuid_generate_v4(),
  board_id   uuid references boards(id) on delete cascade,
  card_id    uuid references cards(id) on delete set null,
  user_id    uuid not null references users(id) on delete cascade,
  action     text not null,
  meta       jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ── Indexes ───────────────────────────────────────────────────
create index if not exists idx_board_members_user   on board_members(user_id);
create index if not exists idx_columns_board        on columns(board_id, position);
create index if not exists idx_cards_column         on cards(column_id, position);
create index if not exists idx_cards_board          on cards(board_id);
create index if not exists idx_card_members_card    on card_members(card_id);
create index if not exists idx_card_labels_card     on card_labels(card_id);
create index if not exists idx_checklist_items_cl   on checklist_items(checklist_id);
create index if not exists idx_comments_card        on comments(card_id);
create index if not exists idx_notifications_user   on notifications(user_id, read);
create index if not exists idx_activity_board       on activity(board_id, created_at desc);
create index if not exists idx_activity_card        on activity(card_id, created_at desc);

-- ── updated_at trigger ────────────────────────────────────────
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger boards_updated_at
  before update on boards
  for each row execute function set_updated_at();

create or replace trigger cards_updated_at
  before update on cards
  for each row execute function set_updated_at();

-- ============================================================
--  Seed data (optional — remove in production)
-- ============================================================

-- Admin user  password: admin123
insert into users (id, first_name, last_name, email, password_hash, role, avatar_color)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'Admin', 'User', 'admin@taskflow.io',
  '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', -- admin123 (bcrypt)
  'admin', '#2563EB'
) on conflict (email) do nothing;

-- Demo user  password: demo123
insert into users (id, first_name, last_name, email, password_hash, role, avatar_color)
values (
  'bbbbbbbb-0000-0000-0000-000000000002',
  'Demo', 'User', 'demo@taskflow.io',
  '$2a$10$TKh8H1.PfQx37YgCzwiKb.KjNyWgaHb9cbcoQgdIVFlYg7B9tVMm6', -- demo123 (bcrypt)
  'member', '#10B981'
) on conflict (email) do nothing;

-- ── Additional columns added for v3 frontend ─────────────────
alter table cards  add column if not exists archived boolean not null default false;
alter table boards add column if not exists background_type  text not null default 'color';
alter table boards add column if not exists background_value text not null default '#1E3A5F';

create index if not exists idx_cards_archived on cards(board_id, archived);
