-- Created automatically on first use by src/lib/server/db.ts when DATABASE_URL is set.
-- Kept here for reference and for running by hand.

create table if not exists ensemble_touches (
  id            text primary key,          -- stable per event, so replays dedupe
  type          text not null,             -- email_sent, li_connect_accepted, meeting_held, call_transcript…
  channel       text not null,             -- email | linkedin | asset | web | meeting | call
  occurred_at   timestamptz not null,
  source        text not null,             -- emailbison, heyreach, lemlist, calcom, fathom, fireflies, tracked-link…
  email         text not null default '',
  linkedin_slug text not null default '',
  phone         text not null default '',
  domain        text not null default '',
  name          text not null default '',
  title         text not null default '',
  company       text not null default '',
  campaign_id   text not null default '',
  campaign_name text not null default '',
  step          integer,
  subject       text not null default '',
  text          text not null default '',  -- email/message body, reply text, or full transcript
  url           text not null default '',
  external_id   text not null default '',  -- message id, booking uid, recording id
  meta          jsonb not null default '{}'::jsonb,  -- tags, asset, transcript segments, booking answers
  received_at   timestamptz not null default now()
);
create index if not exists ensemble_touches_time  on ensemble_touches (occurred_at);
create index if not exists ensemble_touches_email on ensemble_touches (email) where email <> '';
create index if not exists ensemble_touches_li    on ensemble_touches (linkedin_slug) where linkedin_slug <> '';
create index if not exists ensemble_touches_type  on ensemble_touches (type);

create table if not exists ensemble_accounts (      -- firmographics from Clay (size, revenue, stage…)
  root_domain text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists ensemble_playbooks (      -- versioned playbook memory the opener writer reads
  version    text primary key,
  built_at   timestamptz not null default now(),
  data       jsonb not null,
  changes    jsonb not null default '[]'::jsonb
);

create table if not exists ensemble_assets (        -- tracked attachment links
  id         text primary key,
  url        text not null,
  label      text not null,
  pain       text not null default '',
  created_at timestamptz not null default now()
);
