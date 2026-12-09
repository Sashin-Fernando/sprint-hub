-- =====================================================================
-- Sprint Hub: youth sprint registry for Sri Lanka (100m, 200m, 400m)
-- Schema, row-level security, and the database functions the app calls.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.app_role      as enum ('admin', 'data_officer', 'coach', 'athlete');
create type public.sex           as enum ('F', 'M');
create type public.event_code    as enum ('100m', '200m', '400m');
create type public.platform      as enum ('school', 'club');
create type public.result_status as enum ('OK', 'DNF', 'DNS', 'DQ');
create type public.record_scope  as enum ('sri_lanka', 'olympic');

-- ---------------------------------------------------------------------
-- Age groups: U12 .. U19
-- Age is taken on 31 December of the competition year (World Athletics
-- convention). An athlete aged 11 on that day is U12, aged 18 is U19.
-- Age 19 and over is OPEN and does not appear on youth leaderboards.
-- Change this one function to change the rule everywhere.
-- ---------------------------------------------------------------------
create or replace function public.age_group_for(p_dob date, p_on date)
returns text
language sql
immutable
as $$
  select case
    when p_dob is null or p_on is null then null
    when extract(year from p_on)::int - extract(year from p_dob)::int < 12 then 'U12'
    when extract(year from p_on)::int - extract(year from p_dob)::int >= 19 then 'OPEN'
    else 'U' || (extract(year from p_on)::int - extract(year from p_dob)::int + 1)::text
  end
$$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.organisations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9-]{2,20}$'),
  name        text not null,
  type        public.platform not null,
  district    text,
  province    text,
  created_at  timestamptz not null default now()
);

create sequence public.athlete_uid_seq start 100001;

create table public.athletes (
  id             uuid primary key default gen_random_uuid(),
  uid            text not null unique
                   default ('SLA-' || lpad(nextval('public.athlete_uid_seq')::text, 6, '0')),
  first_name     text not null check (length(trim(first_name)) > 0),
  last_name      text not null check (length(trim(last_name)) > 0),
  dob            date not null check (dob > date '1990-01-01'),
  sex            public.sex not null,
  school_id      uuid references public.organisations(id) on delete set null,
  club_id        uuid references public.organisations(id) on delete set null,
  primary_event  public.event_code,
  user_id        uuid unique references auth.users(id) on delete set null,
  status         text not null default 'registered'
                   check (status in ('registered', 'invited', 'active', 'inactive')),
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index athletes_school_idx on public.athletes(school_id);
create index athletes_club_idx   on public.athletes(club_id);
create index athletes_name_idx   on public.athletes(lower(last_name), lower(first_name));

-- Contact details are kept apart so leaderboards never expose them.
create table public.athlete_contacts (
  athlete_id      uuid primary key references public.athletes(id) on delete cascade,
  email           text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone           text,
  guardian_name   text,
  guardian_phone  text,
  updated_at      timestamptz not null default now()
);
create unique index athlete_contacts_email_uq on public.athlete_contacts(lower(email)) where email is not null;

create table public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  full_name        text,
  email            text,
  role             public.app_role not null default 'athlete',
  organisation_id  uuid references public.organisations(id) on delete set null,
  athlete_id       uuid unique references public.athletes(id) on delete set null,
  created_at       timestamptz not null default now()
);

create table public.competitions (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  platform    public.platform not null,
  level       text not null default 'zonal'
                check (level in ('school', 'zonal', 'district', 'provincial', 'national', 'open')),
  venue       text,
  start_date  date not null,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index competitions_date_idx on public.competitions(start_date desc);

create table public.results (
  id              uuid primary key default gen_random_uuid(),
  competition_id  uuid not null references public.competitions(id) on delete cascade,
  athlete_id      uuid not null references public.athletes(id) on delete cascade,
  event           public.event_code not null,
  round           text not null default 'Final',
  status          public.result_status not null default 'OK',
  time_s          numeric(6,2) check (time_s is null or (time_s > 8 and time_s < 200)),
  wind            numeric(3,1),
  place           int check (place is null or place > 0),
  -- copied from athlete / competition by trigger, so leaderboards stay fast
  sex             public.sex not null,
  age_group       text not null,
  platform        public.platform not null,
  race_date       date not null,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint results_time_when_ok check ((status = 'OK') = (time_s is not null)),
  constraint results_unique_entry unique (competition_id, athlete_id, event, round)
);
create index results_board_idx   on public.results(platform, event, sex, age_group, time_s) where status = 'OK';
create index results_athlete_idx on public.results(athlete_id, event);

create table public.records (
  id          uuid primary key default gen_random_uuid(),
  scope       public.record_scope not null,
  event       public.event_code not null,
  sex         public.sex not null,
  mark_s      numeric(6,2) not null,
  holder      text not null,
  country     text,
  year        int,
  venue       text,
  verified    boolean not null default false,
  updated_at  timestamptz not null default now(),
  unique (scope, event, sex)
);

create table public.import_batches (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('athletes', 'results')),
  filename        text,
  competition_id  uuid references public.competitions(id) on delete set null,
  rows_total      int not null default 0,
  rows_ok         int not null default 0,
  rows_failed     int not null default 0,
  errors          jsonb not null default '[]'::jsonb,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);

create table public.invitations (
  id            uuid primary key default gen_random_uuid(),
  athlete_id    uuid references public.athletes(id) on delete cascade,
  email         text,
  phone         text,
  email_status  text not null default 'pending',
  sms_status    text not null default 'pending',
  error         text,
  sent_by       uuid references auth.users(id) on delete set null,
  sent_at       timestamptz not null default now()
);
create index invitations_athlete_idx on public.invitations(athlete_id, sent_at desc);

-- ---------------------------------------------------------------------
-- Role helpers (security definer so policies can read profiles safely)
-- ---------------------------------------------------------------------
create or replace function public.my_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role in ('admin', 'data_officer') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false) $$;

create or replace function public.can_scout()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role in ('admin', 'data_officer', 'coach') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.my_athlete_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select athlete_id from public.profiles where id = auth.uid() $$;

create or replace function public.my_org_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select organisation_id from public.profiles where id = auth.uid() $$;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- New auth user -> profile. Role always starts as 'athlete'; only staff,
-- the invite Edge Function or the seed can raise it.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit their own name, never their role or links.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.organisation_id is distinct from old.organisation_id
       or new.athlete_id is distinct from old.athlete_id
       or new.email is distinct from old.email then
      raise exception 'Only an administrator can change roles and links';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Fill derived columns on each result from the athlete and the meet.
create or replace function public.fill_result_fields()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_dob  date;
  v_sex  public.sex;
  v_date date;
  v_plat public.platform;
begin
  select dob, sex into v_dob, v_sex from public.athletes where id = new.athlete_id;
  select start_date, platform into v_date, v_plat from public.competitions where id = new.competition_id;
  new.sex       := v_sex;
  new.race_date := v_date;
  new.platform  := v_plat;
  new.age_group := public.age_group_for(v_dob, v_date);
  if new.status <> 'OK' then new.time_s := null; end if;
  return new;
end $$;

create trigger results_fill
  before insert or update on public.results
  for each row execute function public.fill_result_fields();

-- If a meet's date or platform changes, refresh its results.
create or replace function public.refresh_competition_results()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.start_date is distinct from old.start_date or new.platform is distinct from old.platform then
    update public.results set race_date = new.start_date where competition_id = new.id;
  end if;
  return new;
end $$;

create trigger competitions_refresh
  after update on public.competitions
  for each row execute function public.refresh_competition_results();

-- If an athlete's date of birth or sex is corrected, refresh their results.
create or replace function public.refresh_athlete_results()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.dob is distinct from old.dob or new.sex is distinct from old.sex then
    update public.results set athlete_id = athlete_id where athlete_id = new.id;
  end if;
  return new;
end $$;

create trigger athletes_refresh
  after update on public.athletes
  for each row execute function public.refresh_athlete_results();

-- ---------------------------------------------------------------------
-- Row-level security (deny by default)
-- ---------------------------------------------------------------------
alter table public.organisations    enable row level security;
alter table public.athletes         enable row level security;
alter table public.athlete_contacts enable row level security;
alter table public.profiles         enable row level security;
alter table public.competitions     enable row level security;
alter table public.results          enable row level security;
alter table public.records          enable row level security;
alter table public.import_batches   enable row level security;
alter table public.invitations      enable row level security;

-- Organisations, athletes (names only), competitions, results, records:
-- readable by every signed-in user so leaderboards work for everyone.
create policy orgs_read  on public.organisations for select to authenticated using (true);
create policy orgs_write on public.organisations for all    to authenticated using (public.is_staff()) with check (public.is_staff());

create policy athletes_read  on public.athletes for select to authenticated using (true);
create policy athletes_write on public.athletes for all    to authenticated using (public.is_staff()) with check (public.is_staff());

create policy contacts_read on public.athlete_contacts for select to authenticated using (
  public.is_staff()
  or athlete_id = public.my_athlete_id()
  or (public.my_role() = 'coach' and exists (
        select 1 from public.athletes a
        where a.id = athlete_contacts.athlete_id
          and public.my_org_id() in (a.school_id, a.club_id)))
);
create policy contacts_write on public.athlete_contacts for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy profiles_read_self  on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update     on public.profiles for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy competitions_read  on public.competitions for select to authenticated using (true);
create policy competitions_write on public.competitions for all    to authenticated using (public.is_staff()) with check (public.is_staff());

create policy results_read  on public.results for select to authenticated using (true);
create policy results_write on public.results for all    to authenticated using (public.is_staff()) with check (public.is_staff());

create policy records_read  on public.records for select to authenticated using (true);
create policy records_write on public.records for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy batches_read on public.import_batches for select to authenticated using (public.is_staff());
create policy invites_read on public.invitations    for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------
-- Leaderboard: top N per platform x event x sex x age group.
-- Computed live from results, so it is up to date after every import.
-- Wind-assisted 100m/200m marks (> +2.0 m/s) are excluded.
-- ---------------------------------------------------------------------
create or replace function public.leaderboard(
  p_platform  public.platform,      -- null = schools and clubs together
  p_event     public.event_code,
  p_sex       public.sex,
  p_age_group text,
  p_season    int default null,     -- null = all seasons
  p_limit     int default 20
)
returns table (
  rank         int,
  athlete_id   uuid,
  uid          text,
  full_name    text,
  organisation text,
  time_s       numeric,
  wind         numeric,
  competition  text,
  race_date    date
)
language sql stable security invoker set search_path = public
as $$
  with best as (
    select distinct on (r.athlete_id) r.*
    from results r
    where r.status = 'OK'
      and r.event = p_event
      and r.sex = p_sex
      and r.age_group = p_age_group
      and (p_platform is null or r.platform = p_platform)
      and (p_season is null or extract(year from r.race_date) = p_season)
      and (r.event = '400m' or r.wind is null or r.wind <= 2.0)
    order by r.athlete_id, r.time_s asc, r.race_date asc
  )
  select
    (rank() over (order by b.time_s))::int,
    a.id, a.uid, a.first_name || ' ' || a.last_name,
    coalesce(
      case when b.platform = 'club' then c.name else s.name end,
      s.name, c.name),
    b.time_s, b.wind, comp.name, b.race_date
  from best b
  join athletes a          on a.id = b.athlete_id
  join competitions comp   on comp.id = b.competition_id
  left join organisations s on s.id = a.school_id
  left join organisations c on c.id = a.club_id
  order by b.time_s, b.race_date
  limit greatest(1, least(coalesce(p_limit, 20), 5000))
$$;

-- Leaders of every board in one call (dashboard grid).
create or replace function public.board_leaders(p_platform public.platform, p_season int default null)
returns table (event public.event_code, sex public.sex, age_group text, athlete_id uuid, full_name text, time_s numeric, entrants int)
language sql stable security invoker set search_path = public
as $$
  with ok as (
    select r.* from results r
    where r.status = 'OK' and r.age_group <> 'OPEN'
      and (p_platform is null or r.platform = p_platform)
      and (p_season is null or extract(year from r.race_date) = p_season)
      and (r.event = '400m' or r.wind is null or r.wind <= 2.0)
  ),
  best as (
    select distinct on (ok.event, ok.sex, ok.age_group, ok.athlete_id) ok.*
    from ok order by ok.event, ok.sex, ok.age_group, ok.athlete_id, ok.time_s, ok.race_date
  ),
  ranked as (
    select b.*, row_number() over (partition by b.event, b.sex, b.age_group order by b.time_s, b.race_date) rn,
           count(*) over (partition by b.event, b.sex, b.age_group) n
    from best b
  )
  select r.event, r.sex, r.age_group, r.athlete_id, a.first_name || ' ' || a.last_name, r.time_s, r.n::int
  from ranked r join athletes a on a.id = r.athlete_id
  where r.rn = 1
  order by r.event, r.sex, r.age_group
$$;

-- ---------------------------------------------------------------------
-- Scout: athletes whose best time is at or under a threshold.
-- ---------------------------------------------------------------------
create or replace function public.scout(
  p_event       public.event_code,
  p_sex         public.sex,
  p_max_time    numeric,
  p_age_groups  text[] default null,
  p_platform    public.platform default null,
  p_season      int default null,
  p_district    text default null
)
returns table (
  athlete_id   uuid,
  uid          text,
  full_name    text,
  age_group    text,
  school       text,
  club         text,
  district     text,
  best_s       numeric,
  best_date    date,
  races        int,
  last_race    date
)
language plpgsql stable security invoker set search_path = public
as $$
begin
  if not public.can_scout() then
    raise exception 'Scouting is for administrators, data officers and coaches';
  end if;
  return query
  with ok as (
    select r.* from results r
    where r.status = 'OK' and r.event = p_event and r.sex = p_sex
      and (p_platform is null or r.platform = p_platform)
      and (p_season is null or extract(year from r.race_date) = p_season)
      and (p_age_groups is null or r.age_group = any(p_age_groups))
      and (r.event = '400m' or r.wind is null or r.wind <= 2.0)
  ),
  agg as (
    select ok.athlete_id,
           min(ok.time_s) as best_s,
           count(*)::int  as races,
           max(ok.race_date) as last_race
    from ok group by ok.athlete_id
  ),
  best_row as (
    select distinct on (ok.athlete_id) ok.athlete_id, ok.race_date, ok.age_group
    from ok order by ok.athlete_id, ok.time_s, ok.race_date
  )
  select a.id, a.uid, a.first_name || ' ' || a.last_name,
         public.age_group_for(a.dob, make_date(extract(year from current_date)::int, 12, 31)),
         s.name, c.name, coalesce(s.district, c.district),
         g.best_s, b.race_date, g.races, g.last_race
  from agg g
  join best_row b on b.athlete_id = g.athlete_id
  join athletes a on a.id = g.athlete_id
  left join organisations s on s.id = a.school_id
  left join organisations c on c.id = a.club_id
  where g.best_s <= p_max_time
    and (p_district is null or coalesce(s.district, c.district) ilike p_district)
  order by g.best_s, b.race_date;
end $$;

-- ---------------------------------------------------------------------
-- Bulk registration. Rows are JSON objects:
--   first_name, last_name, dob (YYYY-MM-DD), sex (F/M), email, phone,
--   guardian_name, guardian_phone, school_code, club_code, primary_event
-- Each valid row gets a new unique athlete ID (SLA-######).
-- ---------------------------------------------------------------------
create or replace function public.register_athletes(p_rows jsonb, p_filename text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r          jsonb;
  i          int := 0;
  v_school   uuid;
  v_club     uuid;
  v_id       uuid;
  v_uid      text;
  v_email    text;
  v_dob      date;
  v_sex      public.sex;
  v_event    public.event_code;
  created    jsonb := '[]'::jsonb;
  errors     jsonb := '[]'::jsonb;
begin
  if not public.is_staff() then
    raise exception 'Only administrators and data officers can register athletes';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_email := nullif(lower(trim(r ->> 'email')), '');
      v_school := null; v_club := null; v_event := null;

      if coalesce(trim(r ->> 'first_name'), '') = '' or coalesce(trim(r ->> 'last_name'), '') = '' then
        raise exception 'first_name and last_name are required';
      end if;

      begin
        v_dob := (r ->> 'dob')::date;
      exception when others then
        raise exception 'dob "%" is not a date (use YYYY-MM-DD)', r ->> 'dob';
      end;
      if v_dob is null then raise exception 'dob is required'; end if;

      v_sex := case upper(left(trim(coalesce(r ->> 'sex', '')), 1)) when 'F' then 'F' when 'M' then 'M' end;
      if v_sex is null then raise exception 'sex must be F or M'; end if;

      if nullif(trim(r ->> 'school_code'), '') is not null then
        select id into v_school from organisations where code = upper(trim(r ->> 'school_code')) and type = 'school';
        if v_school is null then raise exception 'unknown school_code "%"', r ->> 'school_code'; end if;
      end if;
      if nullif(trim(r ->> 'club_code'), '') is not null then
        select id into v_club from organisations where code = upper(trim(r ->> 'club_code')) and type = 'club';
        if v_club is null then raise exception 'unknown club_code "%"', r ->> 'club_code'; end if;
      end if;
      if nullif(trim(r ->> 'primary_event'), '') is not null then
        v_event := lower(replace(trim(r ->> 'primary_event'), ' ', ''))::public.event_code;
      end if;

      if v_email is not null and exists (select 1 from athlete_contacts where lower(email) = v_email) then
        raise exception 'e-mail % is already registered', v_email;
      end if;
      if exists (select 1 from athletes a
                 where lower(a.first_name) = lower(trim(r ->> 'first_name'))
                   and lower(a.last_name)  = lower(trim(r ->> 'last_name'))
                   and a.dob = v_dob) then
        raise exception 'an athlete with this name and date of birth already exists';
      end if;

      insert into athletes (first_name, last_name, dob, sex, school_id, club_id, primary_event, created_by)
      values (initcap(trim(r ->> 'first_name')), initcap(trim(r ->> 'last_name')), v_dob, v_sex, v_school, v_club, v_event, auth.uid())
      returning id, uid into v_id, v_uid;

      insert into athlete_contacts (athlete_id, email, phone, guardian_name, guardian_phone)
      values (v_id, v_email, nullif(trim(r ->> 'phone'), ''),
              nullif(trim(r ->> 'guardian_name'), ''), nullif(trim(r ->> 'guardian_phone'), ''));

      created := created || jsonb_build_object(
        'row', i, 'id', v_id, 'uid', v_uid,
        'name', initcap(trim(r ->> 'first_name')) || ' ' || initcap(trim(r ->> 'last_name')),
        'email', v_email, 'phone', nullif(trim(r ->> 'phone'), ''));
    exception when others then
      errors := errors || jsonb_build_object('row', i, 'error', sqlerrm);
    end;
  end loop;

  insert into import_batches (kind, filename, rows_total, rows_ok, rows_failed, errors, created_by)
  values ('athletes', p_filename, i, jsonb_array_length(created), jsonb_array_length(errors), errors, auth.uid());

  return jsonb_build_object('created', created, 'errors', errors);
end $$;

-- ---------------------------------------------------------------------
-- Results import. Rows are JSON objects:
--   athlete_uid, event, time (s or m:ss.xx), wind, place, round, status
-- Each row is matched to an athlete by the unique ID. Re-importing the
-- same athlete/event/round for a meet updates the earlier entry.
-- ---------------------------------------------------------------------
create or replace function public.parse_time(p text)
returns numeric
language plpgsql immutable
as $$
declare
  t text := trim(coalesce(p, ''));
begin
  if t = '' then return null; end if;
  if t ~ '^\d{1,2}:\d{1,2}(\.\d{1,3})?$' then
    return round((split_part(t, ':', 1)::numeric * 60) + split_part(t, ':', 2)::numeric, 2);
  elsif t ~ '^\d{1,3}(\.\d{1,3})?$' then
    return round(t::numeric, 2);
  end if;
  raise exception 'time "%" is not valid (use 12.34 or 1:02.34)', p;
end $$;

create or replace function public.import_results(p_competition uuid, p_rows jsonb, p_filename text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r         jsonb;
  i         int := 0;
  v_athlete uuid;
  v_event   public.event_code;
  v_status  public.result_status;
  v_time    numeric;
  v_wind    numeric;
  v_round   text;
  ok        jsonb := '[]'::jsonb;
  errors    jsonb := '[]'::jsonb;
begin
  if not public.is_staff() then
    raise exception 'Only administrators and data officers can import results';
  end if;
  if not exists (select 1 from competitions where id = p_competition) then
    raise exception 'Competition not found';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      select id into v_athlete from athletes where uid = upper(trim(r ->> 'athlete_uid'));
      if v_athlete is null then
        raise exception 'no athlete with ID "%"', r ->> 'athlete_uid';
      end if;

      begin
        v_event := lower(replace(trim(r ->> 'event'), ' ', ''))::public.event_code;
      exception when others then
        raise exception 'event "%" must be 100m, 200m or 400m', r ->> 'event';
      end;

      v_status := coalesce(nullif(upper(trim(r ->> 'status')), ''), 'OK')::public.result_status;
      v_time := case when v_status = 'OK' then public.parse_time(r ->> 'time') end;
      if v_status = 'OK' and v_time is null then
        raise exception 'time is required when status is OK';
      end if;
      v_wind := nullif(trim(r ->> 'wind'), '')::numeric;
      v_round := coalesce(nullif(initcap(trim(r ->> 'round')), ''), 'Final');

      insert into results (competition_id, athlete_id, event, round, status, time_s, wind, place, created_by)
      values (p_competition, v_athlete, v_event, v_round, v_status, v_time, v_wind,
              nullif(trim(r ->> 'place'), '')::int, auth.uid())
      on conflict (competition_id, athlete_id, event, round) do update
        set status = excluded.status, time_s = excluded.time_s, wind = excluded.wind,
            place = excluded.place, created_by = excluded.created_by, created_at = now();

      ok := ok || jsonb_build_object('row', i, 'athlete_id', v_athlete, 'uid', upper(trim(r ->> 'athlete_uid')),
                                     'event', v_event, 'time_s', v_time, 'status', v_status);
    exception when others then
      errors := errors || jsonb_build_object('row', i, 'uid', r ->> 'athlete_uid', 'error', sqlerrm);
    end;
  end loop;

  insert into import_batches (kind, filename, competition_id, rows_total, rows_ok, rows_failed, errors, created_by)
  values ('results', p_filename, p_competition, i, jsonb_array_length(ok), jsonb_array_length(errors), errors, auth.uid());

  return jsonb_build_object('imported', ok, 'errors', errors);
end $$;

-- Athlete's place on each board they appear on.
create or replace function public.athlete_ranks(p_athlete uuid, p_season int default null)
returns table (platform public.platform, event public.event_code, age_group text, rank int, entrants int, best_s numeric)
language sql stable security invoker set search_path = public
as $$
  with ok as (
    select r.* from results r
    where r.status = 'OK' and r.age_group <> 'OPEN'
      and (p_season is null or extract(year from r.race_date) = p_season)
      and (r.event = '400m' or r.wind is null or r.wind <= 2.0)
  ),
  best as (
    select ok.platform, ok.event, ok.sex, ok.age_group, ok.athlete_id, min(ok.time_s) best_s
    from ok group by 1, 2, 3, 4, 5
  ),
  ranked as (
    select b.*, (rank() over (partition by b.platform, b.event, b.sex, b.age_group order by b.best_s))::int rnk,
           (count(*) over (partition by b.platform, b.event, b.sex, b.age_group))::int n
    from best b
  )
  select platform, event, age_group, rnk, n, best_s from ranked
  where athlete_id = p_athlete
  order by event, age_group desc, platform
$$;

-- Simple counts for the home page.
create or replace function public.hub_stats()
returns jsonb
language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'athletes',     (select count(*) from athletes),
    'schools',      (select count(*) from organisations where type = 'school'),
    'clubs',        (select count(*) from organisations where type = 'club'),
    'competitions', (select count(*) from competitions),
    'results',      (select count(*) from results),
    'invited',      (select count(*) from athletes where status in ('invited', 'active')),
    'active',       (select count(*) from athletes where status = 'active')
  )
$$;

-- Athlete accepts the invite and sets a password -> mark active.
create or replace function public.mark_my_account_active()
returns void
language sql security definer set search_path = public
as $$
  update athletes set status = 'active' where id = public.my_athlete_id() and status <> 'active'
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke all on function public.register_athletes(jsonb, text) from public, anon;
revoke all on function public.import_results(uuid, jsonb, text) from public, anon;
revoke all on function public.mark_my_account_active() from public, anon;
grant execute on function public.register_athletes(jsonb, text) to authenticated;
grant execute on function public.import_results(uuid, jsonb, text) to authenticated;
grant execute on function public.mark_my_account_active() to authenticated;

-- ---------------------------------------------------------------------
-- Realtime: the leaderboard page refreshes when results change.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.results;
  end if;
end $$;

-- Counts shown on the sign-in page (no personal data).
create or replace function public.public_stats()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'athletes', (select count(*) from athletes),
    'schools',  (select count(*) from organisations where type = 'school'),
    'clubs',    (select count(*) from organisations where type = 'club'),
    'results',  (select count(*) from results)
  )
$$;
grant execute on function public.public_stats() to anon, authenticated;
