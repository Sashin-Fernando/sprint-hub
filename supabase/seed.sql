-- =====================================================================
-- Sprint Hub sample data. Every athlete, school and club here is
-- fictional. Run after the migration (supabase db reset does both).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Reference marks
-- Olympic records are as of the Paris 2024 Games.
-- Sri Lankan records: CONFIRM WITH SRI LANKA ATHLETICS before use; they
-- are marked verified = false and an administrator can edit them on the
-- Records page.
-- ---------------------------------------------------------------------
insert into public.records (scope, event, sex, mark_s, holder, country, year, venue, verified) values
  ('olympic',   '100m', 'M',  9.63, 'Usain Bolt',                'JAM', 2012, 'London',    true),
  ('olympic',   '200m', 'M', 19.30, 'Usain Bolt',                'JAM', 2008, 'Beijing',   true),
  ('olympic',   '400m', 'M', 43.03, 'Wayde van Niekerk',         'RSA', 2016, 'Rio de Janeiro', true),
  ('olympic',   '100m', 'F', 10.61, 'Elaine Thompson-Herah',     'JAM', 2021, 'Tokyo',     true),
  ('olympic',   '200m', 'F', 21.34, 'Florence Griffith-Joyner',  'USA', 1988, 'Seoul',     true),
  ('olympic',   '400m', 'F', 48.25, 'Marie-José Pérec',          'FRA', 1996, 'Atlanta',   true),
  ('sri_lanka', '100m', 'M', 10.06, 'To be confirmed',           'SRI', null, null,        false),
  ('sri_lanka', '200m', 'M', 20.37, 'To be confirmed',           'SRI', null, null,        false),
  ('sri_lanka', '400m', 'M', 45.01, 'To be confirmed',           'SRI', null, null,        false),
  ('sri_lanka', '100m', 'F', 11.04, 'To be confirmed',           'SRI', null, null,        false),
  ('sri_lanka', '200m', 'F', 22.28, 'To be confirmed',           'SRI', null, null,        false),
  ('sri_lanka', '400m', 'F', 51.05, 'To be confirmed',           'SRI', null, null,        false);

-- ---------------------------------------------------------------------
-- Schools and clubs (fictional)
-- ---------------------------------------------------------------------
insert into public.organisations (code, name, type, district, province) values
  ('LCC',  'Lakeside Central College',     'school', 'Colombo',    'Western'),
  ('HMV',  'Hillcrest Maha Vidyalaya',     'school', 'Kandy',      'Central'),
  ('RGS',  'Riverside Girls'' School',     'school', 'Galle',      'Southern'),
  ('PGC',  'Palmgrove College',            'school', 'Kurunegala', 'North Western'),
  ('SNS',  'Sunrise National School',      'school', 'Jaffna',     'Northern'),
  ('HVC',  'Harbourview College',          'school', 'Matara',     'Southern'),
  ('WFAC', 'Western Flyers Athletic Club', 'club',   'Colombo',    'Western'),
  ('KTC',  'Kandy Track Club',             'club',   'Kandy',      'Central'),
  ('SSAC', 'Southern Speed Athletic Club', 'club',   'Galle',      'Southern'),
  ('NSC',  'Northern Stars Club',          'club',   'Jaffna',     'Northern');

-- ---------------------------------------------------------------------
-- Athletes, meets and results (deterministic pseudo-random)
-- ---------------------------------------------------------------------
do $$
declare
  f_names  text[] := array['Tharushi','Nethmi','Sachini','Imasha','Dilki','Hiruni','Sanduni','Kaveesha','Methmi','Anjali',
                           'Nadeesha','Piumi','Senuri','Thilini','Yashodha','Kavya','Nimesha','Dulmini','Shenali','Oshadi'];
  m_names  text[] := array['Kavindu','Pasindu','Dilshan','Ravindu','Sahan','Tharindu','Nuwan','Chamod','Hasitha','Isuru',
                           'Lahiru','Yasiru','Thisara','Dinuka','Kasun','Arjun','Vithushan','Ruwan','Sandun','Malith'];
  l_names  text[] := array['Wickramasinghe','Jayasekara','Rathnayake','Abeywardena','Gunawardena','Herath','Seneviratne',
                           'Liyanage','Perera','Fernando','Silva','Bandara','Dissanayake','Kumara','Rajapaksha',
                           'Weerasinghe','Karunaratne','Samarasinghe','Ekanayake','Wijesinghe','Sivakumar','Rajendran'];
  schools  uuid[];
  clubs    uuid[];
  v_sex    public.sex;
  v_first  text;
  v_id     uuid;
  i        int;
  comp     record;
  ath      record;
  ev       public.event_code;
  v_age    int;
  base100  numeric;
  t        numeric;
begin
  perform setseed(0.2026);
  select array_agg(id order by code) into schools from public.organisations where type = 'school';
  select array_agg(id order by code) into clubs   from public.organisations where type = 'club';

  create temporary table tmp_talent (athlete_id uuid primary key, talent numeric) on commit drop;

  for i in 1..180 loop
    v_sex := case when random() < 0.5 then 'F' else 'M' end;
    v_first := case when v_sex = 'F' then f_names[1 + floor(random() * 20)::int] else m_names[1 + floor(random() * 20)::int] end;
    insert into public.athletes (first_name, last_name, dob, sex, school_id, club_id, primary_event, status)
    values (
      v_first,
      l_names[1 + floor(random() * 22)::int],
      date '2008-01-01' + floor(random() * (date '2016-12-31' - date '2008-01-01'))::int,
      v_sex,
      schools[1 + floor(random() * array_length(schools, 1))::int],
      case when random() < 0.55 then clubs[1 + floor(random() * array_length(clubs, 1))::int] end,
      (array['100m','200m','400m']::public.event_code[])[1 + floor(random() * 3)::int],
      'registered'
    ) returning id into v_id;

    insert into public.athlete_contacts (athlete_id, email, phone)
    values (v_id, 'athlete' || i || '@example.lk', '+9477' || lpad((1000000 + i * 37)::text, 7, '0'));

    -- talent: 0.93 (gifted) .. 1.09
    insert into tmp_talent values (v_id, 0.93 + (random() + random() + random()) / 3 * 0.16);
  end loop;

  insert into public.competitions (name, platform, level, venue, start_date) values
    ('Western Province Schools Meet 2025',  'school', 'provincial', 'Sugathadasa Stadium, Colombo', date '2025-06-14'),
    ('National Club Championships 2025',    'club',   'national',   'Diyagama Stadium',             date '2025-09-20'),
    ('All-Island Schools Games 2025',       'school', 'national',   'Sugathadasa Stadium, Colombo', date '2025-10-18'),
    ('Junior Club Open (January)',          'club',   'open',       'Bogambara Stadium, Kandy',     date '2026-01-24'),
    ('Central Zone Schools Meet',           'school', 'zonal',      'Bogambara Stadium, Kandy',     date '2026-02-21'),
    ('Southern Schools Sprint Day',         'school', 'district',   'Galle International Stadium',  date '2026-03-14'),
    ('Club Sprint Series, Round 1',         'club',   'open',       'Diyagama Stadium',             date '2026-04-11'),
    ('Provincial Schools Championships',    'school', 'provincial', 'Sugathadasa Stadium, Colombo', date '2026-06-06'),
    ('Club Sprint Series, Round 2',         'club',   'open',       'Duraiyappah Stadium, Jaffna',  date '2026-07-18'),
    ('National Club Championships 2026',    'club',   'national',   'Diyagama Stadium',             date '2026-09-12'),
    ('All-Island Schools Games 2026',       'school', 'national',   'Sugathadasa Stadium, Colombo', date '2026-10-24'),
    ('Year-end Junior Club Open',           'club',   'open',       'Diyagama Stadium',             date '2026-11-28');

  for comp in select * from public.competitions order by start_date loop
    for ath in
      select a.*, tt.talent from public.athletes a join tmp_talent tt on tt.athlete_id = a.id
      where (comp.platform = 'school' and a.school_id is not null)
         or (comp.platform = 'club' and a.club_id is not null)
    loop
      continue when random() > 0.55;
      v_age := extract(year from comp.start_date)::int - extract(year from ath.dob)::int;
      continue when v_age < 9 or v_age > 18;
      base100 := case when ath.sex = 'M' then 14.6 - 0.45 * (v_age - 10) else 15.0 - 0.33 * (v_age - 10) end;

      foreach ev in array (array['100m','200m','400m']::public.event_code[]) loop
        continue when ev <> ath.primary_event and random() > 0.35;
        t := base100 * ath.talent * (1 + (random() - 0.5) * 0.03);
        t := case ev
               when '100m' then t
               when '200m' then t * 2.03 + 0.3
               else (t * 2.03 + 0.3) * (case when ath.sex = 'M' then 2.25 else 2.3 end)
             end;
        insert into public.results (competition_id, athlete_id, event, status, time_s, wind)
        values (
          comp.id, ath.id, ev,
          case when random() < 0.03 then 'DNF'::public.result_status else 'OK' end,
          round(t, 2),
          case when ev <> '400m' then round((random() * 4.3 - 1.5)::numeric, 1) end
        );
      end loop;
    end loop;
  end loop;

  -- places within each race group
  update public.results r set place = x.p
  from (
    select id, row_number() over (partition by competition_id, event, sex, age_group order by time_s) p
    from public.results where status = 'OK'
  ) x
  where x.id = r.id;
end $$;

-- ---------------------------------------------------------------------
-- Demo accounts. Password for all: SprintHub2026!
-- (Remove these before going live.)
-- ---------------------------------------------------------------------
do $$
declare
  u record;
  v_uid uuid;
begin
  for u in
    select * from (values
      ('admin@sprinthub.demo',   'Anoma Kularatne',   'admin'::public.app_role),
      ('officer@sprinthub.demo', 'Ruwani Dias',       'data_officer'::public.app_role),
      ('coach@sprinthub.demo',   'Chaminda Perera',   'coach'::public.app_role),
      ('athlete@sprinthub.demo', null,                'athlete'::public.app_role)
    ) as t(email, full_name, role)
  loop
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', u.email,
            extensions.crypt('SprintHub2026!', extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            jsonb_build_object('full_name', u.full_name), now(), now(), '', '', '', '');

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
            jsonb_build_object('sub', v_uid::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());

    update public.profiles set role = u.role where id = v_uid;

    if u.role = 'coach' then
      update public.profiles set organisation_id = (select id from public.organisations where code = 'LCC') where id = v_uid;
    elsif u.role = 'athlete' then
      -- link to the fastest U17-U19 100m athlete so the profile has plenty to show
      update public.profiles p
      set athlete_id = a.id, full_name = a.first_name || ' ' || a.last_name
      from (
        select r.athlete_id as id, at.first_name, at.last_name
        from public.results r join public.athletes at on at.id = r.athlete_id
        where r.event = '100m' and r.status = 'OK' and r.age_group in ('U17', 'U18', 'U19')
        order by r.time_s limit 1
      ) a
      where p.id = v_uid;
      update public.athletes set user_id = v_uid, status = 'active'
      where id = (select athlete_id from public.profiles where id = v_uid);
      update public.athlete_contacts set email = 'athlete@sprinthub.demo'
      where athlete_id = (select athlete_id from public.profiles where id = v_uid);
    end if;
  end loop;
end $$;
