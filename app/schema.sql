-- blade walker database. Runs on every start, so everything here must be safe to run again.
create table if not exists editors (
  email text primary key check (email = lower(email)),
  name text not null,
  role text not null default 'editor' check (role in ('editor','admin')),
  password_hash text,
  added_at timestamptz not null default now()
);
create table if not exists sessions (           -- only hashes are stored, never the cookie itself
  token_hash text primary key,
  email text not null references editors on delete cascade,
  expires_at timestamptz not null
);
create table if not exists password_links (     -- one-time links for invites and resets
  token_hash text primary key,
  email text not null references editors on delete cascade,
  expires_at timestamptz not null
);
create table if not exists attempts (           -- slows down password guessing and email flooding
  key text not null,
  at timestamptz not null default now()
);
create index if not exists attempts_key on attempts (key, at);

create table if not exists submissions (
  id uuid primary key,
  created_at timestamptz not null default now(),
  name text not null, email text not null, title text not null,
  genre text not null check (genre in ('poetry','fiction','essay','hybrid')),
  cover_note text not null default '',
  file_ext text not null, file_name text not null,
  status text not null default 'new' check (status in ('new','in_review','accepted','declined')),
  decided_at timestamptz, decided_by text,
  received_email_at timestamptz, decision_email_at timestamptz
);
create index if not exists submissions_status on submissions (status, created_at);
-- Added later: visual art, and what the AI-marker check found
alter table submissions drop constraint if exists submissions_genre_check;
alter table submissions add constraint submissions_genre_check check (genre in ('poetry','fiction','essay','hybrid','art'));
alter table submissions add column if not exists ai_check jsonb;
create table if not exists notes (
  id bigint generated always as identity primary key,
  submission_id uuid not null references submissions on delete cascade,
  editor_email text not null, body text not null,
  created_at timestamptz not null default now()
);
create table if not exists votes (
  submission_id uuid not null references submissions on delete cascade,
  editor_email text not null,
  vote text not null check (vote in ('yes','maybe','no')),
  primary key (submission_id, editor_email)
);

-- The website's own text. Every publish adds a row, so older versions are never lost.
create table if not exists content (
  id bigint generated always as identity primary key,
  key text not null check (key in ('site','issues')),
  data jsonb not null,
  saved_by text, saved_at timestamptz not null default now()
);
create index if not exists content_latest on content (key, id desc);
