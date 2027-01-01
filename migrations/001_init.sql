create table if not exists holdings (
  id text primary key,
  owner text not null,
  symbol text not null,
  name text not null default '',
  shares double precision not null,
  cost_basis double precision not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, symbol)
);

create index if not exists holdings_owner_idx on holdings (owner);

create table if not exists daily_reports (
  id text primary key,
  owner text not null,
  report_date date not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (owner, report_date)
);

create index if not exists daily_reports_owner_date_idx
  on daily_reports (owner, report_date desc);
