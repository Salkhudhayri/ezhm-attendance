-- =====================================================================
--  نبض المكان (Nabd Al-Makan) — Supabase schema
--  شغّل هذا الملف كاملاً في: Supabase Dashboard → SQL Editor → Run
--  آمن لإعادة التشغيل (idempotent) في معظم أجزائه.
-- =====================================================================

create extension if not exists postgis;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) الجداول
-- ---------------------------------------------------------------------

-- ملاحظة: id يساوي auth.users.id للمستخدمين الحقيقيين (يُنشأ تلقائياً عبر
-- trigger على auth.users). لا يوجد FK على auth.users حتى تعمل البيانات التجريبية.
create table if not exists public.users (
  id                 uuid primary key default gen_random_uuid(),
  phone              text unique not null,
  nickname           text not null,
  verified_district  text,
  trust_points       int not null default 5 check (trust_points >= 0),
  strikes            int not null default 0,
  is_banned          boolean not null default false,
  is_admin           boolean not null default false,
  muted_until        timestamptz,
  -- يبقى NULL حتى يوافق المستخدم على القوانين في أول دخول
  accepted_terms_at  timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists public.places (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  category            text not null check (category in ('cafe','district','mall','walkway')),
  lat                 double precision not null,
  lng                 double precision not null,
  location            geography(Point, 4326),
  radius_meters       int not null default 50 check (radius_meters > 0),
  active_offer        text,
  is_verified_partner boolean not null default false,
  owner_id            uuid references public.users(id) on delete set null,  -- حساب صاحب المكان
  created_at          timestamptz not null default now()
);

create table if not exists public.posts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  place_id         uuid references public.places(id) on delete cascade,
  parent_id        uuid references public.posts(id) on delete cascade,  -- ردود الأسئلة الحية
  post_type        text not null check (post_type in
                     ('cafe_wall','borrow','help_request','store_offer','live_question','live_answer','radar')),
  content          text not null check (char_length(content) between 1 and 500),
  price_or_reward  text,
  category         text,          -- مثل: بقالة / صيدلية / إعارة مجانية ...
  author_alias     text,          -- الاسم المستعار في جدار المكان
  district         text,          -- الحي (لمنشورات مجلس الحي)
  lat              double precision,
  lng              double precision,
  location         geography(Point, 4326),
  reports_count    int not null default 0,
  is_hidden        boolean not null default false,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now()
);

create table if not exists public.banned_words (
  id   serial primary key,
  word text unique not null
);

create table if not exists public.reports (
  id          bigserial primary key,
  post_id     uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references public.users(id) on delete cascade,
  reason      text not null check (reason in ('abuse','spam','inappropriate')),
  created_at  timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create table if not exists public.place_presence (
  user_id   uuid not null references public.users(id) on delete cascade,
  place_id  uuid not null references public.places(id) on delete cascade,
  last_seen timestamptz not null default now(),
  primary key (user_id, place_id)
);

create table if not exists public.offer_redemptions (
  id         bigserial primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  place_id   uuid not null references public.places(id) on delete cascade,
  offer_text text not null,
  code       text not null,
  used_at    timestamptz,          -- وقت تأكيد الكاشير لاستخدام الكود
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id          bigserial primary key,
  post_id     uuid not null references public.posts(id) on delete cascade,
  sender_id   uuid not null references public.users(id) on delete cascade,
  receiver_id uuid not null references public.users(id) on delete cascade,
  content     text not null check (char_length(content) between 1 and 500),
  created_at  timestamptz not null default now()
);

create table if not exists public.meet_invites (
  id          bigserial primary key,
  from_user   uuid not null references public.users(id) on delete cascade,
  to_user     uuid not null references public.users(id) on delete cascade,
  activity    text not null,
  place_text  text not null,
  status      text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at  timestamptz not null default now()
);

-- ترقية التثبيتات السابقة (إن كان الملف قد شُغّل قبل إضافة حساب صاحب المكان)
alter table public.places            add column if not exists owner_id uuid references public.users(id) on delete set null;
alter table public.offer_redemptions add column if not exists used_at timestamptz;

-- فهارس
create index if not exists places_owner_idx      on public.places (owner_id);
create index if not exists redemptions_code_idx  on public.offer_redemptions (place_id, code);
create index if not exists places_location_gix on public.places using gist (location);
create index if not exists posts_location_gix  on public.posts  using gist (location);
create index if not exists posts_feed_idx      on public.posts (post_type, is_hidden, expires_at);
create index if not exists posts_place_idx     on public.posts (place_id);
create index if not exists posts_parent_idx    on public.posts (parent_id);
create index if not exists messages_post_idx   on public.messages (post_id);

-- ---------------------------------------------------------------------
-- 2) دوال مساعدة
-- ---------------------------------------------------------------------

-- تعبئة عمود location من lat/lng تلقائياً
create or replace function public.set_location_from_latlng()
returns trigger language plpgsql as $$
begin
  if new.lat is not null and new.lng is not null then
    new.location := st_setsrid(st_makepoint(new.lng, new.lat), 4326)::geography;
  else
    new.location := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_places_location on public.places;
create trigger trg_places_location before insert or update of lat, lng on public.places
  for each row execute function public.set_location_from_latlng();

drop trigger if exists trg_posts_location on public.posts;
create trigger trg_posts_location before insert or update of lat, lng on public.posts
  for each row execute function public.set_location_from_latlng();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select u.is_admin from public.users u where u.id = auth.uid()), false);
$$;

-- يُرجع سبب المخالفة أو NULL إذا كان النص سليماً
create or replace function public.detect_violation(p_content text, p_post_type text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_text   text := lower(coalesce(p_content, ''));
  v_digits text;
  v_word   text;
begin
  -- 1) الكلمات المحظورة (مطابقة نصية حرفية بدون أحرف wildcard)
  for v_word in select lower(word) from public.banned_words loop
    if v_word <> '' and position(v_word in v_text) > 0 then
      return 'تم رفض النشر: رسالتك تحتوي على كلمات تخالف قوانين المجتمع.';
    end if;
  end loop;

  -- 2) الروابط وأرقام الجوالات في المساحات العامة
  if p_post_type in ('cafe_wall','live_question','live_answer','radar') then
    if v_text ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|sa|io|me|ly)(\s|/|$))' then
      return 'يُمنع وضع الروابط أو أرقام الجوالات في جدار المكان العام.';
    end if;
    -- تحويل الأرقام العربية/الفارسية وإزالة الفواصل لكشف التحايل مثل: ٠٥ ١٢٣ ٤٥٦٧٨
    v_digits := translate(v_text, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
    v_digits := regexp_replace(v_digits, '[\s\-\.\(\)\+_/]', '', 'g');
    if v_digits ~ '(05[0-9]{8}|9665[0-9]{8})' then
      return 'يُمنع وضع الروابط أو أرقام الجوالات في جدار المكان العام.';
    end if;
  end if;

  return null;
end $$;

-- تسجيل مخالفة وتطبيق العقوبة المتدرجة: 1 تحذير، 2 كتم 24 ساعة، 3 حظر نهائي
create or replace function public.apply_strike(p_user_id uuid)
returns public.users language plpgsql security definer set search_path = public as $$
declare v_user public.users;
begin
  update public.users set
    strikes     = strikes + 1,
    muted_until = case when strikes + 1 = 2 then now() + interval '24 hours' else muted_until end,
    is_banned   = case when strikes + 1 >= 3 then true else is_banned end
  where id = p_user_id
  returning * into v_user;
  return v_user;
end $$;

-- ---------------------------------------------------------------------
-- 3) خط الدفاع الأخير: Trigger على posts (يمنع أي إدراج مخالف حتى لو تم
--    تجاوز الدالة create_post). ملاحظة مهمة: RAISE EXCEPTION يلغي المعاملة
--    كاملة بما فيها أي UPDATE على strikes، لذلك تسجيل المخالفات يتم داخل
--    create_post (التي ترجع خطأً بدون رفع استثناء) وليس هنا.
-- ---------------------------------------------------------------------
create or replace function public.validate_and_filter_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_user public.users;
  v_violation text;
begin
  select * into v_user from public.users where id = new.user_id;
  if not found then raise exception 'المستخدم غير موجود.'; end if;
  if v_user.is_banned then
    raise exception 'تم إيقاف حسابك نهائياً لمخالفة شروط الاستخدام.';
  end if;
  if v_user.muted_until is not null and v_user.muted_until > now() then
    raise exception 'حسابك مقيد مؤقتاً عن النشر بسبب مخالفة سابقة.';
  end if;
  v_violation := public.detect_violation(new.content, new.post_type);
  if v_violation is not null then raise exception '%', v_violation; end if;
  return new;
end $$;

drop trigger if exists trigger_validate_post on public.posts;
create trigger trigger_validate_post before insert on public.posts
  for each row execute function public.validate_and_filter_post();

-- إخفاء تلقائي عند 3 بلاغات
create or replace function public.on_report_inserted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.posts
     set reports_count = reports_count + 1,
         is_hidden     = (reports_count + 1 >= 3) or is_hidden
   where id = new.post_id;
  return new;
end $$;

drop trigger if exists trg_report_inserted on public.reports;
create trigger trg_report_inserted after insert on public.reports
  for each row execute function public.on_report_inserted();

-- إنشاء ملف المستخدم تلقائياً بعد التسجيل برقم الجوال في Supabase Auth
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, phone, nickname)
  values (new.id,
          coalesce(new.phone, new.email, new.id::text),
          'جار #' || upper(substr(replace(new.id::text, '-', ''), 1, 4)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------
-- 4) دوال RPC يستدعيها التطبيق
-- ---------------------------------------------------------------------

create or replace function public.my_profile()
returns public.users language sql stable security definer set search_path = public as $$
  select * from public.users where id = auth.uid();
$$;

create or replace function public.accept_terms()
returns public.users language sql security definer set search_path = public as $$
  update public.users set accepted_terms_at = now() where id = auth.uid() returning *;
$$;

create or replace function public.update_nickname(p_nickname text)
returns public.users language plpgsql security definer set search_path = public as $$
declare v public.users;
begin
  if char_length(trim(p_nickname)) not between 2 and 30 then
    raise exception 'الاسم المستعار يجب أن يكون بين 2 و 30 حرفاً.';
  end if;
  if public.detect_violation(p_nickname, 'cafe_wall') is not null then
    raise exception 'الاسم المستعار يخالف قوانين المجتمع.';
  end if;
  update public.users set nickname = trim(p_nickname) where id = auth.uid() returning * into v;
  return v;
end $$;

-- اعتماد المستخدم كساكن في حي (بالـ GPS إن توفر، أو اختيار يدوي)
create or replace function public.set_district(p_place_id uuid, p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_place public.places; v_inside boolean := null; v_user public.users;
begin
  select * into v_place from public.places where id = p_place_id and category = 'district';
  if not found then raise exception 'الحي غير موجود.'; end if;
  if p_lat is not null and p_lng is not null then
    v_inside := st_dwithin(v_place.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, v_place.radius_meters);
  end if;
  update public.users set verified_district = v_place.name where id = auth.uid() returning * into v_user;
  return jsonb_build_object('profile', to_jsonb(v_user), 'gps_verified', v_inside);
end $$;

-- الأماكن القريبة + عدد المتواجدين حالياً
create or replace function public.nearby_places(p_lat double precision, p_lng double precision, p_radius int default 5000)
returns table (id uuid, name text, category text, lat double precision, lng double precision,
               radius_meters int, active_offer text, is_verified_partner boolean,
               distance_m double precision, is_inside boolean, present_count bigint)
language sql stable security definer set search_path = public as $$
  with me as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography g)
  select p.id, p.name, p.category, p.lat, p.lng, p.radius_meters, p.active_offer, p.is_verified_partner,
         st_distance(p.location, me.g) as distance_m,
         st_dwithin(p.location, me.g, p.radius_meters) as is_inside,
         (select count(*) from public.place_presence pp
           where pp.place_id = p.id and pp.last_seen > now() - interval '45 minutes') as present_count
    from public.places p, me
   where st_dwithin(p.location, me.g, greatest(p_radius, p.radius_meters))
   order by distance_m;
$$;

create or replace function public.check_in(p_place_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_count bigint;
begin
  insert into public.place_presence (user_id, place_id, last_seen)
  values (auth.uid(), p_place_id, now())
  on conflict (user_id, place_id) do update set last_seen = excluded.last_seen;
  select count(*) into v_count from public.place_presence
   where place_id = p_place_id and last_seen > now() - interval '45 minutes';
  return v_count;
end $$;

-- النشر الموحّد مع الرقابة التلقائية والعقوبات
create or replace function public.create_post(
  p_post_type       text,
  p_content         text,
  p_place_id        uuid default null,
  p_price_or_reward text default null,
  p_lat             double precision default null,
  p_lng             double precision default null,
  p_parent_id       uuid default null,
  p_category        text default null,
  p_alias           text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := auth.uid();
  v_user      public.users;
  v_violation text;
  v_place     public.places;
  v_parent    public.posts;
  v_post      public.posts;
  v_expires   timestamptz;
  v_district  text;
  v_trust_delta int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'auth', 'message', 'يجب تسجيل الدخول أولاً.');
  end if;
  select * into v_user from public.users where id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'auth', 'message', 'الملف الشخصي غير موجود.');
  end if;
  if v_user.accepted_terms_at is null then
    return jsonb_build_object('ok', false, 'code', 'terms', 'message', 'يجب الموافقة على قوانين المجتمع أولاً.');
  end if;
  if v_user.is_banned then
    return jsonb_build_object('ok', false, 'code', 'banned', 'message', 'تم إيقاف حسابك نهائياً لمخالفة شروط الاستخدام.');
  end if;
  if v_user.muted_until is not null and v_user.muted_until > now() then
    return jsonb_build_object('ok', false, 'code', 'muted', 'message', 'حسابك مقيد مؤقتاً عن النشر بسبب مخالفة سابقة.',
                              'muted_until', v_user.muted_until);
  end if;
  if p_content is null or char_length(trim(p_content)) = 0 or char_length(p_content) > 500 then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'النص يجب أن يكون بين 1 و 500 حرف.');
  end if;

  -- الفلترة قبل النشر (تشمل السعر/المكافأة والاسم المستعار)
  v_violation := coalesce(
    public.detect_violation(p_content, p_post_type),
    public.detect_violation(coalesce(p_price_or_reward, ''), p_post_type),
    public.detect_violation(coalesce(p_alias, ''), 'cafe_wall'));
  if v_violation is not null then
    v_user := public.apply_strike(v_uid);
    return jsonb_build_object('ok', false, 'code', 'violation', 'message', v_violation,
                              'strikes', v_user.strikes, 'muted_until', v_user.muted_until,
                              'is_banned', v_user.is_banned);
  end if;

  case p_post_type
    when 'cafe_wall' then
      select * into v_place from public.places where id = p_place_id;
      if not found then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'المكان غير موجود.');
      end if;
      if p_lat is null or not st_dwithin(v_place.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
                                         v_place.radius_meters + 25) then
        return jsonb_build_object('ok', false, 'code', 'location', 'message', 'يجب أن تكون داخل نطاق المكان للنشر في جداره.');
      end if;
      v_expires := now() + interval '24 hours';

    when 'borrow', 'help_request', 'store_offer' then
      if v_user.verified_district is null then
        return jsonb_build_object('ok', false, 'code', 'district', 'message', 'حدّد حيّك أولاً للمشاركة في مجلس الحي.');
      end if;
      v_district := v_user.verified_district;
      v_expires := now() + case p_post_type when 'help_request' then interval '3 days' else interval '7 days' end;

    when 'live_question' then
      if v_user.trust_points < 1 then
        return jsonb_build_object('ok', false, 'code', 'points', 'message', 'رصيد نقاط الثقة لا يكفي. أجب على أسئلة الآخرين لكسب النقاط.');
      end if;
      perform 1 from public.places where id = p_place_id;
      if not found then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'اختر المكان الذي تسأل عنه.');
      end if;
      v_trust_delta := -1;
      v_expires := now() + interval '3 hours';

    when 'live_answer' then
      select * into v_parent from public.posts
       where id = p_parent_id and post_type = 'live_question' and not is_hidden and expires_at > now();
      if not found then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'السؤال غير متاح.');
      end if;
      if v_parent.user_id = v_uid then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'لا يمكنك الإجابة على سؤالك.');
      end if;
      -- يجب أن يكون المجيب فعلاً في المكان (سجّل حضوره خلال 45 دقيقة)
      perform 1 from public.place_presence
       where user_id = v_uid and place_id = v_parent.place_id and last_seen > now() - interval '45 minutes';
      if not found then
        return jsonb_build_object('ok', false, 'code', 'location', 'message', 'يمكنك الإجابة فقط على أسئلة المكان المتواجد فيه حالياً.');
      end if;
      perform 1 from public.posts where parent_id = p_parent_id and user_id = v_uid;
      if found then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'أجبت على هذا السؤال مسبقاً.');
      end if;
      p_place_id := v_parent.place_id;
      v_trust_delta := 2;
      v_expires := v_parent.expires_at;

    when 'radar' then
      if p_content not in ('baloot','walk','study','coffee') then
        return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'نشاط غير معروف.');
      end if;
      if p_lat is null or p_lng is null then
        return jsonb_build_object('ok', false, 'code', 'location', 'message', 'الرادار يحتاج موقعك الحالي.');
      end if;
      -- نية واحدة فعّالة لكل مستخدم
      update public.posts set expires_at = now()
       where user_id = v_uid and post_type = 'radar' and expires_at > now();
      v_expires := now() + interval '2 hours';

    else
      return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'نوع منشور غير معروف.');
  end case;

  insert into public.posts (user_id, place_id, parent_id, post_type, content, price_or_reward,
                            category, author_alias, district, lat, lng, expires_at)
  values (v_uid, p_place_id, p_parent_id, p_post_type, trim(p_content), nullif(trim(p_price_or_reward), ''),
          p_category, nullif(trim(p_alias), ''), v_district, p_lat, p_lng, v_expires)
  returning * into v_post;

  if v_trust_delta <> 0 then
    update public.users set trust_points = trust_points + v_trust_delta where id = v_uid returning * into v_user;
  end if;

  return jsonb_build_object('ok', true, 'post', to_jsonb(v_post), 'trust_points', v_user.trust_points);
end $$;

-- الخلاصة الموحّدة (تُخفي رقم الجوال، وتُخفي هوية كاتب جدار المكان)
create or replace function public.get_feed(
  p_post_type text,
  p_place_id  uuid default null,
  p_district  text default null
) returns table (
  id uuid, user_id uuid, author_name text, place_id uuid, place_name text, post_type text,
  content text, price_or_reward text, category text, district text, reports_count int,
  expires_at timestamptz, created_at timestamptz, is_mine boolean, reported_by_me boolean,
  answers jsonb
) language sql stable security definer set search_path = public as $$
  select p.id,
         case when p.post_type = 'cafe_wall' and p.user_id <> auth.uid() then null else p.user_id end,
         case when p.post_type = 'cafe_wall' then coalesce(p.author_alias, 'زائر في المكان') else u.nickname end,
         p.place_id, pl.name, p.post_type, p.content, p.price_or_reward, p.category, p.district,
         p.reports_count, p.expires_at, p.created_at,
         p.user_id = auth.uid(),
         exists (select 1 from public.reports r where r.post_id = p.id and r.reporter_id = auth.uid()),
         case when p.post_type = 'live_question' then coalesce((
           select jsonb_agg(jsonb_build_object('id', a.id, 'content', a.content, 'author_name', au.nickname,
                                               'is_mine', a.user_id = auth.uid(), 'created_at', a.created_at) order by a.created_at)
             from public.posts a join public.users au on au.id = a.user_id
            where a.parent_id = p.id and not a.is_hidden), '[]'::jsonb)
         end
    from public.posts p
    join public.users u on u.id = p.user_id
    left join public.places pl on pl.id = p.place_id
   where p.post_type = p_post_type
     and not p.is_hidden
     and p.expires_at > now()
     and (p_place_id is null or p.place_id = p_place_id)
     and (p_district is null or p.district = p_district)
   order by p.created_at desc
   limit 100;
$$;

create or replace function public.report_post(p_post_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_post public.posts;
begin
  select * into v_post from public.posts where id = p_post_id;
  if not found then raise exception 'المنشور غير موجود.'; end if;
  if v_post.user_id = auth.uid() then raise exception 'لا يمكنك الإبلاغ عن منشورك.'; end if;
  insert into public.reports (post_id, reporter_id, reason) values (p_post_id, auth.uid(), p_reason)
  on conflict (post_id, reporter_id) do nothing;
  select * into v_post from public.posts where id = p_post_id;
  return jsonb_build_object('reports_count', v_post.reports_count, 'is_hidden', v_post.is_hidden);
end $$;

-- تفعيل العرض اللحظي وتوليد كود خصم (كود واحد لكل مستخدم/عرض/يوم)
create or replace function public.redeem_offer(p_place_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_place public.places; v_red public.offer_redemptions;
begin
  select * into v_place from public.places where id = p_place_id;
  if not found or v_place.active_offer is null then raise exception 'لا يوجد عرض فعّال لهذا المكان.'; end if;
  select * into v_red from public.offer_redemptions
   where user_id = auth.uid() and place_id = p_place_id and offer_text = v_place.active_offer
     and created_at > now() - interval '24 hours'
   order by created_at desc limit 1;
  if not found then
    insert into public.offer_redemptions (user_id, place_id, offer_text, code)
    values (auth.uid(), p_place_id, v_place.active_offer,
            'NBD-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6)))
    returning * into v_red;
  end if;
  return jsonb_build_object('code', v_red.code, 'offer', v_red.offer_text, 'created_at', v_red.created_at, 'used_at', v_red.used_at);
end $$;

-- ---------------------------------------------------------------------
-- حساب صاحب المكان: يدير عرضه اللحظي ويتحقق من أكواد العملاء
-- ---------------------------------------------------------------------
create or replace function public.my_places()
returns table (id uuid, name text, category text, active_offer text, is_verified_partner boolean,
               present_count bigint, codes_today bigint, codes_week bigint, used_week bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.category, p.active_offer, p.is_verified_partner,
         (select count(*) from public.place_presence pp where pp.place_id = p.id and pp.last_seen > now() - interval '45 minutes'),
         (select count(*) from public.offer_redemptions r where r.place_id = p.id and r.created_at > now() - interval '24 hours'),
         (select count(*) from public.offer_redemptions r where r.place_id = p.id and r.created_at > now() - interval '7 days'),
         (select count(*) from public.offer_redemptions r where r.place_id = p.id and r.used_at > now() - interval '7 days')
    from public.places p
   where p.owner_id = auth.uid()
   order by p.name;
$$;

create or replace function public.owner_update_offer(p_place_id uuid, p_offer text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_offer text := nullif(trim(coalesce(p_offer, '')), ''); v_violation text;
begin
  perform 1 from public.places where id = p_place_id and owner_id = auth.uid();
  if not found then raise exception 'لا تملك صلاحية إدارة هذا المكان.'; end if;
  if v_offer is not null then
    if char_length(v_offer) > 140 then raise exception 'نص العرض يجب ألا يتجاوز 140 حرفاً.'; end if;
    v_violation := public.detect_violation(v_offer, 'cafe_wall');
    if v_violation is not null then raise exception 'نص العرض مرفوض: %', v_violation; end if;
  end if;
  update public.places set active_offer = v_offer where id = p_place_id;
  return jsonb_build_object('ok', true, 'active_offer', v_offer);
end $$;

-- التحقق من كود العميل عند الكاشير (يُسجَّل استخدامه مرة واحدة فقط)
create or replace function public.owner_verify_code(p_place_id uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_red public.offer_redemptions; v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  perform 1 from public.places where id = p_place_id and owner_id = auth.uid();
  if not found then raise exception 'لا تملك صلاحية إدارة هذا المكان.'; end if;
  if v_code !~ '^NBD-' then v_code := 'NBD-' || v_code; end if;
  select * into v_red from public.offer_redemptions
   where place_id = p_place_id and code = v_code order by created_at desc limit 1;
  if not found then return jsonb_build_object('status', 'invalid', 'code', v_code); end if;
  if v_red.used_at is not null then
    return jsonb_build_object('status', 'used', 'code', v_code, 'offer', v_red.offer_text, 'used_at', v_red.used_at);
  end if;
  if v_red.created_at < now() - interval '24 hours' then
    return jsonb_build_object('status', 'expired', 'code', v_code, 'offer', v_red.offer_text);
  end if;
  update public.offer_redemptions set used_at = now() where id = v_red.id;
  return jsonb_build_object('status', 'valid', 'code', v_code, 'offer', v_red.offer_text);
end $$;

-- رادار الرفقة: من لديهم نفس النية ضمن 2 كم (المسافة مقرّبة لأقرب 100م للخصوصية)
create or replace function public.radar_nearby(p_lat double precision, p_lng double precision, p_activity text)
returns table (user_id uuid, nickname text, activity text, distance_m int, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.user_id, u.nickname, p.content,
         (ceil(st_distance(p.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) / 100) * 100)::int,
         p.expires_at
    from public.posts p join public.users u on u.id = p.user_id
   where p.post_type = 'radar' and p.content = p_activity
     and p.expires_at > now() and not p.is_hidden and not u.is_banned
     and p.user_id <> auth.uid()
     and st_dwithin(p.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 2000)
   order by 4;
$$;

create or replace function public.send_invite(p_to_user uuid, p_activity text, p_place_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user public.users; v_violation text;
begin
  select * into v_user from public.users where id = auth.uid();
  if v_user.is_banned or (v_user.muted_until is not null and v_user.muted_until > now()) then
    raise exception 'حسابك مقيد حالياً.';
  end if;
  v_violation := public.detect_violation(p_place_text, 'cafe_wall');
  if v_violation is not null then
    v_user := public.apply_strike(auth.uid());
    return jsonb_build_object('ok', false, 'message', v_violation, 'strikes', v_user.strikes);
  end if;
  insert into public.meet_invites (from_user, to_user, activity, place_text)
  values (auth.uid(), p_to_user, p_activity, p_place_text);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_invites()
returns table (id bigint, from_nickname text, activity text, place_text text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, u.nickname, i.activity, i.place_text, i.status, i.created_at
    from public.meet_invites i join public.users u on u.id = i.from_user
   where i.to_user = auth.uid() and i.created_at > now() - interval '1 day'
   order by i.created_at desc;
$$;

create or replace function public.respond_invite(p_invite_id bigint, p_accept boolean)
returns void language sql security definer set search_path = public as $$
  update public.meet_invites set status = case when p_accept then 'accepted' else 'declined' end
   where id = p_invite_id and to_user = auth.uid();
$$;

-- نافذة التواصل الآمنة (طلب استعارة) — بدون كشف أرقام الجوالات
create or replace function public.send_message(p_post_id uuid, p_content text, p_receiver uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_post public.posts; v_user public.users; v_violation text; v_to uuid;
begin
  select * into v_user from public.users where id = auth.uid();
  if v_user.is_banned or (v_user.muted_until is not null and v_user.muted_until > now()) then
    raise exception 'حسابك مقيد حالياً.';
  end if;
  select * into v_post from public.posts where id = p_post_id;
  if not found then raise exception 'المنشور غير موجود.'; end if;
  v_to := case when v_post.user_id = auth.uid() then p_receiver else v_post.user_id end;
  if v_to is null then raise exception 'حدّد المستلم.'; end if;
  v_violation := public.detect_violation(p_content, 'borrow');
  if v_violation is not null then
    v_user := public.apply_strike(auth.uid());
    return jsonb_build_object('ok', false, 'message', v_violation, 'strikes', v_user.strikes);
  end if;
  insert into public.messages (post_id, sender_id, receiver_id, content) values (p_post_id, auth.uid(), v_to, p_content);
  return jsonb_build_object('ok', true);
end $$;

drop function if exists public.get_messages(uuid);
create or replace function public.get_messages(p_post_id uuid)
returns table (id bigint, content text, is_mine boolean, sender_id uuid, sender_nickname text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.content, m.sender_id = auth.uid(), m.sender_id, u.nickname, m.created_at
    from public.messages m join public.users u on u.id = m.sender_id
   where m.post_id = p_post_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())
   order by m.created_at;
$$;

-- ---------------------------------------------------------------------
-- 5) دوال الأدمن (تتحقق من is_admin داخلياً)
-- ---------------------------------------------------------------------
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'صلاحيات الأدمن مطلوبة.'; end if;
  return jsonb_build_object(
    'verified_users',  (select count(*) from public.users where accepted_terms_at is not null),
    'district_users',  (select count(*) from public.users where verified_district is not null),
    'active_posts',    (select count(*) from public.posts where post_type = 'cafe_wall' and not is_hidden and expires_at > now()),
    'pending_reports', (select count(*) from public.posts where is_hidden or reports_count > 0),
    'banned_users',    (select count(*) from public.users where is_banned),
    'muted_users',     (select count(*) from public.users where muted_until > now())
  );
end $$;

create or replace function public.admin_review_queue()
returns table (post_id uuid, post_type text, content text, place_name text, reports_count int,
               is_hidden boolean, created_at timestamptz, reasons text[],
               author_id uuid, author_nickname text, author_phone text, author_strikes int, author_banned boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'صلاحيات الأدمن مطلوبة.'; end if;
  return query
  select p.id, p.post_type, p.content, pl.name, p.reports_count, p.is_hidden, p.created_at,
         array(select r.reason from public.reports r where r.post_id = p.id),
         u.id, u.nickname, u.phone, u.strikes, u.is_banned
    from public.posts p
    join public.users u on u.id = p.user_id
    left join public.places pl on pl.id = p.place_id
   where p.is_hidden or p.reports_count > 0
   order by p.is_hidden desc, p.reports_count desc, p.created_at desc;
end $$;

-- p_action: 'restore' (تبرئة وإعادة نشر) | 'delete_strike' (حذف + مخالفة) | 'delete_ban' (حذف + حظر)
create or replace function public.admin_moderate_post(p_post_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_post public.posts; v_user public.users;
begin
  if not public.is_admin() then raise exception 'صلاحيات الأدمن مطلوبة.'; end if;
  select * into v_post from public.posts where id = p_post_id;
  if not found then raise exception 'المنشور غير موجود.'; end if;
  if p_action = 'restore' then
    delete from public.reports where post_id = p_post_id;
    update public.posts set is_hidden = false, reports_count = 0 where id = p_post_id;
  elsif p_action = 'delete_strike' then
    delete from public.posts where id = p_post_id;
    v_user := public.apply_strike(v_post.user_id);
  elsif p_action = 'delete_ban' then
    delete from public.posts where id = p_post_id;
    update public.users set is_banned = true, strikes = greatest(strikes, 3)
     where id = v_post.user_id returning * into v_user;
  else
    raise exception 'إجراء غير معروف.';
  end if;
  return jsonb_build_object('ok', true, 'author', to_jsonb(v_user));
end $$;

-- قائمة الأماكن مع صاحب كل مكان (للأدمن)
create or replace function public.admin_places()
returns table (id uuid, name text, category text, lat double precision, lng double precision, radius_meters int,
               active_offer text, is_verified_partner boolean, owner_id uuid, owner_nickname text, owner_phone text,
               created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'صلاحيات الأدمن مطلوبة.'; end if;
  return query
  select p.id, p.name, p.category, p.lat, p.lng, p.radius_meters, p.active_offer, p.is_verified_partner,
         p.owner_id, u.nickname, u.phone, p.created_at
    from public.places p left join public.users u on u.id = p.owner_id
   order by p.created_at;
end $$;

-- ربط مكان بحساب صاحبه عبر رقم جواله المسجّل في التطبيق (أو فك الربط برقم فارغ)
create or replace function public.admin_set_place_owner(p_place_id uuid, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text; v_user public.users;
begin
  if not public.is_admin() then raise exception 'صلاحيات الأدمن مطلوبة.'; end if;
  if p_phone is null or trim(p_phone) = '' then
    update public.places set owner_id = null where id = p_place_id;
    return jsonb_build_object('ok', true, 'owner', null);
  end if;
  v_phone := regexp_replace(translate(p_phone, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g');
  if v_phone like '00%' then v_phone := substr(v_phone, 3); end if;
  if v_phone like '966%' then v_phone := substr(v_phone, 4); end if;
  if v_phone like '0%' then v_phone := substr(v_phone, 2); end if;
  v_phone := '966' || v_phone;
  select * into v_user from public.users where phone = v_phone;
  if not found then
    raise exception 'لا يوجد مستخدم مسجّل بهذا الرقم. اطلب من صاحب المكان التسجيل في التطبيق أولاً.';
  end if;
  update public.places set owner_id = v_user.id, is_verified_partner = true where id = p_place_id;
  return jsonb_build_object('ok', true, 'owner', jsonb_build_object('nickname', v_user.nickname, 'phone', v_user.phone));
end $$;

-- تنظيف المنشورات المنتهية (اختياري — اربطه بـ pg_cron في الأسفل)
create or replace function public.purge_expired()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.posts where expires_at < now() - interval '1 hour' and parent_id is null;
  get diagnostics n = row_count;
  delete from public.place_presence where last_seen < now() - interval '1 day';
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 6) الأمان: RLS والصلاحيات
-- ---------------------------------------------------------------------
alter table public.users             enable row level security;
alter table public.places            enable row level security;
alter table public.posts             enable row level security;
alter table public.banned_words      enable row level security;
alter table public.reports           enable row level security;
alter table public.place_presence    enable row level security;
alter table public.offer_redemptions enable row level security;
alter table public.messages          enable row level security;
alter table public.meet_invites      enable row level security;

-- users: يرى صفّه فقط (الأدمن يرى الجميع). التعديل يتم عبر RPC فقط.
drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists users_admin_update on public.users;
create policy users_admin_update on public.users for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- places: قراءة للجميع، الكتابة للأدمن
drop policy if exists places_select on public.places;
create policy places_select on public.places for select to anon, authenticated using (true);
drop policy if exists places_admin_write on public.places;
create policy places_admin_write on public.places for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- posts: القراءة العامة عبر get_feed فقط؛ الإدراج عبر create_post فقط.
drop policy if exists posts_select_own on public.posts;
create policy posts_select_own on public.posts for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists posts_delete_own on public.posts;
create policy posts_delete_own on public.posts for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- banned_words: قراءة للمستخدمين (للفحص المسبق في الواجهة)، الكتابة للأدمن
drop policy if exists banned_select on public.banned_words;
create policy banned_select on public.banned_words for select to authenticated using (true);
drop policy if exists banned_admin_write on public.banned_words;
create policy banned_admin_write on public.banned_words for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- reports / presence / redemptions / messages / invites: صاحبها فقط أو الأدمن (الكتابة عبر RPC)
drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists presence_select on public.place_presence;
create policy presence_select on public.place_presence for select to authenticated
  using (user_id = auth.uid());
drop policy if exists redemptions_select on public.offer_redemptions;
create policy redemptions_select on public.offer_redemptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());
drop policy if exists invites_select on public.meet_invites;
create policy invites_select on public.meet_invites for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());

-- صلاحيات الجداول
revoke all on all tables in schema public from anon;
grant select on public.places to anon;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.places, public.banned_words to authenticated;  -- محكومة بـ RLS للأدمن
grant update on public.users to authenticated;                                      -- محكومة بـ RLS للأدمن
grant delete on public.posts to authenticated;
grant usage on all sequences in schema public to authenticated;

-- صلاحيات الدوال: الداخلية ممنوعة على العملاء
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_admin(), public.my_profile(), public.accept_terms(), public.update_nickname(text),
  public.set_district(uuid, double precision, double precision),
  public.nearby_places(double precision, double precision, int), public.check_in(uuid),
  public.create_post(text, text, uuid, text, double precision, double precision, uuid, text, text),
  public.get_feed(text, uuid, text), public.report_post(uuid, text), public.redeem_offer(uuid),
  public.radar_nearby(double precision, double precision, text),
  public.send_invite(uuid, text, text), public.my_invites(), public.respond_invite(bigint, boolean),
  public.send_message(uuid, text, uuid), public.get_messages(uuid),
  public.admin_stats(), public.admin_review_queue(), public.admin_moderate_post(uuid, text),
  public.my_places(), public.owner_update_offer(uuid, text), public.owner_verify_code(uuid, text),
  public.admin_places(), public.admin_set_place_owner(uuid, text)
to authenticated;
revoke execute on function public.apply_strike(uuid), public.detect_violation(text, text), public.purge_expired()
  from authenticated;

-- ---------------------------------------------------------------------
-- 7) بيانات تجريبية (الرياض)
-- ---------------------------------------------------------------------
insert into public.banned_words (word) values ('كلمة_ممنوعة'), ('سبام'), ('احتيال'), ('غبي'), ('حقير')
on conflict (word) do nothing;

insert into public.places (id, name, category, lat, lng, radius_meters, active_offer, is_verified_partner) values
  ('11111111-0000-4000-8000-000000000001', 'كافيه نسمة الصباح', 'cafe',     24.82480, 46.64210,   50, 'خصم 20% على جميع المشروبات الباردة حتى 6 مساءً', true),
  ('11111111-0000-4000-8000-000000000002', 'مقهى الركن الهادئ', 'cafe',     24.81910, 46.63620,   50, 'كوب قهوة اليوم مجاناً مع أي حلى', true),
  ('11111111-0000-4000-8000-000000000003', 'مول الواحة',        'mall',     24.80750, 46.62990,  150, 'هدية لأول 50 زائر من بوابة 3', false),
  ('11111111-0000-4000-8000-000000000004', 'ممشى الحي الأخضر',  'walkway',  24.83120, 46.65040,  300, null, false),
  ('22222222-0000-4000-8000-000000000001', 'حي الياسمين',       'district', 24.82360, 46.64070, 2500, null, false),
  ('22222222-0000-4000-8000-000000000002', 'حي النرجس',         'district', 24.85260, 46.66270, 2500, null, false),
  ('22222222-0000-4000-8000-000000000003', 'حي الملقا',         'district', 24.80990, 46.60900, 2500, null, false)
on conflict (id) do nothing;

insert into public.users (id, phone, nickname, verified_district, trust_points, strikes, accepted_terms_at) values
  ('33333333-0000-4000-8000-000000000001', '966500000001', 'أبو فهد',  'حي الياسمين', 12, 0, now()),
  ('33333333-0000-4000-8000-000000000002', '966500000002', 'نورة',     'حي الياسمين',  8, 0, now()),
  ('33333333-0000-4000-8000-000000000003', '966500000003', 'سلمان',    'حي الياسمين',  6, 1, now()),
  ('33333333-0000-4000-8000-000000000004', '966500000004', 'ريم',      'حي النرجس',    9, 0, now()),
  ('33333333-0000-4000-8000-000000000005', '966500000005', 'متجر الحي', 'حي الياسمين', 5, 0, now())
on conflict (id) do nothing;

-- منشورات تجريبية. نوقف trigger الفلترة مؤقتاً حتى لا تفشل إعادة التشغيل
-- إذا كان أحد مستخدمي التجربة قد كُتم أو حُظر أثناء التجربة.
alter table public.posts disable trigger trigger_validate_post;
insert into public.posts (id, user_id, place_id, post_type, content, author_alias, district, category, price_or_reward, lat, lng, reports_count, is_hidden, expires_at, created_at) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'cafe_wall',
   'الموسيقى اليوم هادية والجلسة الخارجية رايقة جداً ☕', 'زائرة الطاولة 4', null, null, null, 24.82481, 46.64211, 0, false, now() + interval '20 hours', now() - interval '4 hours'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'cafe_wall',
   'أحد نسي شاحن آيفون عند الكاشير، سلمته للموظف 👍', null, null, null, null, 24.82482, 46.64212, 0, false, now() + interval '23 hours', now() - interval '1 hour'),
  ('44444444-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'cafe_wall',
   'تعالوا جربوا متجري الجديد ترى أسعاري أرخص من الكل!!', 'عرض خاص', null, null, null, 24.82480, 46.64210, 3, true, now() + interval '22 hours', now() - interval '2 hours'),
  ('44444444-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000001', null, 'borrow',
   'دريل كهربائي بوش مع طقم رؤوس كامل', null, 'حي الياسمين', 'تأجير', '15 ريال/اليوم', null, null, 0, false, now() + interval '6 days', now() - interval '1 day'),
  ('44444444-0000-4000-8000-000000000005', '33333333-0000-4000-8000-000000000002', null, 'borrow',
   'كراسي وطاولة رحلات (6 كراسي) للكشتات', null, 'حي الياسمين', 'إعارة مجانية', 'مجاناً', null, null, 0, false, now() + interval '5 days', now() - interval '3 hours'),
  ('44444444-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000003', null, 'help_request',
   'أحد يعرف سباك ممتاز وأمين في الحي؟ عندي تسريب بسيط بالمطبخ', null, 'حي الياسمين', 'توصية', null, null, null, 0, false, now() + interval '2 days', now() - interval '2 hours'),
  ('44444444-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000002', null, 'help_request',
   'فزعة: سيارتي بطاريتها فاضية عند مسجد الحي، أحد عنده كيابل؟', null, 'حي الياسمين', 'فزعة', 'قهوة على حسابي ☕', null, null, 0, false, now() + interval '1 day', now() - interval '20 minutes'),
  ('44444444-0000-4000-8000-000000000008', '33333333-0000-4000-8000-000000000005', null, 'store_offer',
   'بقالة الياسمين: توصيل مجاني للطلبات فوق 50 ريال داخل الحي', null, 'حي الياسمين', 'بقالة', 'توصيل مجاني', null, null, 0, false, now() + interval '7 days', now() - interval '5 hours'),
  ('44444444-0000-4000-8000-000000000009', '33333333-0000-4000-8000-000000000005', null, 'store_offer',
   'مغسلة النقاء: غسيل وكوي 10 قطع بـ 25 ريال هذا الأسبوع', null, 'حي الياسمين', 'مغسلة', '25 ريال', null, null, 0, false, now() + interval '6 days', now() - interval '8 hours'),
  ('44444444-0000-4000-8000-000000000010', '33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000003', 'live_question',
   'كيف الزحمة في مول الواحة الحين؟ والمواقف متوفرة؟', null, null, null, null, null, null, 0, false, now() + interval '2 hours', now() - interval '15 minutes'),
  ('44444444-0000-4000-8000-000000000011', '33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'live_question',
   'فيه طاولات فاضية في كافيه نسمة الصباح؟ أبي أذاكر', null, null, null, null, null, null, 0, false, now() + interval '2 hours', now() - interval '5 minutes'),
  ('44444444-0000-4000-8000-000000000012', '33333333-0000-4000-8000-000000000001', null, 'radar',
   'baloot', null, null, null, null, 24.82600, 46.64400, 0, false, now() + interval '90 minutes', now() - interval '30 minutes'),
  ('44444444-0000-4000-8000-000000000013', '33333333-0000-4000-8000-000000000002', null, 'radar',
   'walk', null, null, null, null, 24.83000, 46.64900, 0, false, now() + interval '100 minutes', now() - interval '20 minutes'),
  ('44444444-0000-4000-8000-000000000014', '33333333-0000-4000-8000-000000000003', null, 'radar',
   'study', null, null, null, null, 24.82000, 46.63700, 0, false, now() + interval '60 minutes', now() - interval '60 minutes')
on conflict (id) do nothing;

insert into public.reports (post_id, reporter_id, reason)
select '44444444-0000-4000-8000-000000000003', r, 'spam'
  from unnest(array['33333333-0000-4000-8000-000000000001','33333333-0000-4000-8000-000000000002','33333333-0000-4000-8000-000000000004']::uuid[]) r
on conflict do nothing;
-- (المنشور 3 أُدخل مسبقاً بعدد بلاغات 3 ومخفي؛ نصحح العداد بعد trigger البلاغات)
update public.posts set reports_count = 3, is_hidden = true where id = '44444444-0000-4000-8000-000000000003';
alter table public.posts enable trigger trigger_validate_post;

-- مثال: ربط "مقهى الركن الهادئ" بحساب صاحبه
update public.places set owner_id = '33333333-0000-4000-8000-000000000005'
 where id = '11111111-0000-4000-8000-000000000002' and owner_id is null;

insert into public.place_presence (user_id, place_id, last_seen) values
  ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', now()),
  ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', now()),
  ('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', now())
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 8) بعد التشغيل
-- ---------------------------------------------------------------------
-- أ) فعّل Phone Auth: Authentication → Providers → Phone (Twilio / MessageBird / Vonage).
-- ب) لربط كافيه بصاحبه: يسجّل صاحب الكافيه في التطبيق برقمه، ثم من لوحة الإدارة ← الأماكن والعروض
--    أدخل رقمه تحت المكان. سيظهر له زر "إدارة مكاني" في الإعدادات.
-- ج) بعد أول تسجيل دخول برقمك، اجعل نفسك أدمن:
--      update public.users set is_admin = true where phone = '9665XXXXXXXX';
-- د) (اختياري) حذف المنشورات المنتهية كل ساعة عبر pg_cron (Database → Extensions → pg_cron):
--      select cron.schedule('nabd-purge', '0 * * * *', $$ select public.purge_expired(); $$);
