-- ═══════════════════════════════════════════════════════════════════════
--  نظام الفواتير — قاعدة بيانات Supabase  (الإصدار 3: تقوية أمنية)
--  الطريقة: Supabase ← SQL Editor ← New query ← الصق الملف كامل ← Run
--  آمن تشغيله أكثر من مرة، ويحافظ على كل الموظفين والفواتير الموجودة.
--
--  الجديد في الإصدار 3:
--   • دخول الموظف = الرقم الوظيفي + رمز سري (6 أرقام) مخزّن بـ bcrypt
--   • قفل حساب الموظف 15 دقيقة بعد 5 محاولات خاطئة (ما يعتمد على المتصفح)
--   • حد محاولات حسب عنوان IP الحقيقي + حد عام للنظام كله
--   • توكنات الجلسات مخزنة كـ SHA-256 (حتى لو انكشف الجدول ما تنسرق جلسة)
--   • إنهاء الجلسة فعلياً عند الخروج، وإلغاء كل الجلسات عند تغيير الرمز
--   • تفعيل المسؤول الأول يحتاج "رمز تفعيل" يظهر لك هنا فقط
--   • الإدارة ما تقدر تقرأ الرمز المشفّر (صلاحيات على مستوى العمود)
--   • سجل أمني أوسع (قفل حسابات، حظر IP، تغيير رموز، دخول المسؤول)
--
--  الجديد في الإصدار 4:
--   • الدخول = الرقم الوظيفي ← رمز تحقق (6 أرقام) يوصل فوراً لإيميل الموظف ← دخول
--     (الإرسال عن طريق pg_net ← Mailer.gs على Google Apps Script)
--   • إيميل لكل موظف، ورسالة ترحيب برقمه الوظيفي لما المدير يضيفه
--   • لو الإيميل غير مفعّل، الدخول يرجع للرمز السري (الطريقة القديمة)
-- ═══════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;

-- ───────────── الجداول ─────────────
create table if not exists public.employees (
  job_no     text primary key check (job_no ~ '^[0-9]{4}$'),
  name       text not null check (char_length(name) between 2 and 80),
  dept       text not null default '' check (char_length(dept) <= 80),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employees
  add column if not exists pin_hash     text,
  add column if not exists pin_set_at   timestamptz,
  add column if not exists failed_pins  int not null default 0,
  add column if not exists locked_until timestamptz,
  add column if not exists email        text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'employees_email_ok') then
    alter table public.employees add constraint employees_email_ok
      check (email = '' or (char_length(email) <= 120 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'));
  end if;
end $$;

create table if not exists public.invoices (
  id          text primary key,
  month       text not null,
  created_at  timestamptz not null default now(),
  job_no      text not null,
  name        text not null,
  dept        text not null default '',
  mode        text not null check (mode in ('file', 'text')),
  invoice_no  text not null default '',
  invoice_key text not null default '',
  amount      numeric(14, 2),
  body        text not null default '',
  file_path   text,
  file_type   text,
  file_size   bigint,
  file_name   text,
  status      text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  admin_note  text not null default '' check (char_length(admin_note) <= 1000),
  updated_at  timestamptz not null default now()
);
create unique index if not exists invoices_no_dup on public.invoices (month, job_no, invoice_key) where invoice_key <> '';
create index if not exists invoices_by_month on public.invoices (month, created_at desc);

create table if not exists public.month_seq     (month text primary key, seq int not null default 0);
create table if not exists public.emp_sessions  (token text primary key, job_no text not null, expires_at timestamptz not null);
create index if not exists emp_sessions_by_job on public.emp_sessions (job_no);
create table if not exists public.upload_slots  (key text primary key, job_no text not null, path text not null unique,
                                                 file_type text not null, expires_at timestamptz not null, used boolean not null default false);
create table if not exists public.rate_limits   (key text primary key, fails int not null default 0,
                                                 updated_at timestamptz not null default now(), blocked_until timestamptz);
create table if not exists public.security_log  (id bigserial primary key, at timestamptz not null default now(), msg text not null);
create table if not exists public.admins        (user_id uuid primary key references auth.users (id) on delete cascade,
                                                 created_at timestamptz not null default now());
create table if not exists public.app_config    (key text primary key, value text not null);
create table if not exists public.emp_otps      (job_no text primary key references public.employees (job_no) on update cascade on delete cascade,
                                                 code_hash text not null, expires_at timestamptz not null,
                                                 attempts int not null default 0, sent_at timestamptz not null default now(),
                                                 sent_count int not null default 1, window_start timestamptz not null default now());

alter table public.employees    enable row level security;
alter table public.invoices     enable row level security;
alter table public.month_seq    enable row level security;
alter table public.emp_sessions enable row level security;
alter table public.upload_slots enable row level security;
alter table public.rate_limits  enable row level security;
alter table public.security_log enable row level security;
alter table public.admins       enable row level security;
alter table public.app_config   enable row level security;
alter table public.emp_otps     enable row level security;

-- رمز تفعيل المسؤول الأول (يتولد مرة وحدة، ويظهر في نتيجة هذا الملف فقط)
insert into public.app_config (key, value)
values ('admin_setup_code', upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)))
on conflict (key) do nothing;

-- رمز التحقق بالإيميل: الإيميل اللي توصله الرموز + سر مشترك مع Mailer.gs
insert into public.app_config (key, value) values ('otp_email', 'brazilianbrown91@gmail.com') on conflict (key) do nothing;
update public.app_config set value = 'brazilianbrown91@gmail.com' where key = 'otp_email' and value = 't13531608@gmail.com';
insert into public.app_config (key, value) values ('site_url', 'https://brazilianbrown91-web.github.io/ZX/') on conflict (key) do nothing;
-- هوية الإيميلات: اسم الشركة + رابط الشعار (PNG أو JPG — Gmail ما يعرض SVG)
insert into public.app_config (key, value) values ('company_name', 'رفع الفواتير') on conflict (key) do nothing;
insert into public.app_config (key, value) values ('logo_url', 'https://brazilianbrown91-web.github.io/ZX/v2/logo.png') on conflict (key) do nothing;
insert into public.app_config (key, value)
values ('mailer_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- ترقية الجلسات القديمة (كانت مخزنة بدون تشفير) — تُنفذ مرة وحدة فقط
do $$
begin
  if not exists (select 1 from public.app_config where key = 'sessions_hashed') then
    delete from public.emp_sessions;
    insert into public.app_config (key, value) values ('sessions_hashed', now()::text);
  end if;
end $$;

-- ───────────── دوال مساعدة ─────────────
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- الموظفين: نحدّث "آخر تعديل" فقط لما تتغير البيانات الأساسية (مو مع كل محاولة دخول)
create or replace function public.touch_employee() returns trigger language plpgsql as $$
begin
  if (new.job_no, new.name, new.dept, new.active) is distinct from (old.job_no, old.name, old.dept, old.active) then
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists employees_touch on public.employees;
create trigger employees_touch before update on public.employees for each row execute function public.touch_employee();
drop trigger if exists invoices_touch on public.invoices;
create trigger invoices_touch before update on public.invoices for each row execute function public.touch_updated_at();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public._fail(p_msg text, p_code text default '') returns jsonb
language sql immutable as $$
  select jsonb_build_object('ok', false, 'message', p_msg, 'code', p_code);
$$;

create or replace function public._digits(p text) returns text
language sql immutable as $$
  select btrim(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'));
$$;

create or replace function public._line(p text) returns text
language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

create or replace function public._invoice_key(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(public._line(public._digits(p)), '\s+', '', 'g'));
$$;

create or replace function public._token() returns text
language sql volatile as $$
  select encode(extensions.gen_random_bytes(32), 'hex');
$$;

create or replace function public._hash_token(p text) returns text
language sql immutable as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex');
$$;

create or replace function public._riyadh_month(p timestamptz default now()) returns text
language sql stable as $$
  select to_char(p at time zone 'Asia/Riyadh', 'YYYY-MM');
$$;

-- عنوان IP الحقيقي للطلب (من ترويسات Supabase، ما يقدر المتصفح يزوّره)
create or replace function public._client_ip() returns text
language plpgsql stable as $$
declare h json; v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  v := btrim(coalesce(h ->> 'cf-connecting-ip',
                      nullif(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1), ''),
                      h ->> 'x-real-ip', ''));
  return case when v ~ '^[0-9a-fA-F:.]{3,45}$' then v else 'unknown' end;
end $$;

create or replace function public._rl_blocked(p_key text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select ceil(extract(epoch from (blocked_until - now())) / 60)::int
                   from public.rate_limits where key = p_key and blocked_until > now()), 0);
$$;

create or replace function public._rl_fail(p_key text, p_max int, p_block_min int, p_window_min int) returns int
language plpgsql security definer set search_path = public as $$
declare v_fails int;
begin
  insert into public.rate_limits as r (key, fails, updated_at) values (p_key, 1, now())
  on conflict (key) do update
    set fails = case when r.updated_at < now() - make_interval(mins => p_window_min) then 1 else r.fails + 1 end,
        updated_at = now()
  returning fails into v_fails;
  if v_fails >= p_max then
    update public.rate_limits set fails = 0, blocked_until = now() + make_interval(mins => p_block_min) where key = p_key;
    return 0;
  end if;
  return p_max - v_fails;
end $$;

-- الموظف صاحب الجلسة (التوكن يُقارن بعد تشفيره)
create or replace function public._session_emp(p_token text) returns public.employees
language sql stable security definer set search_path = public as $$
  select e.* from public.emp_sessions s join public.employees e on e.job_no = s.job_no
  where s.token = public._hash_token(p_token) and s.expires_at > now() and e.active limit 1;
$$;

create or replace function public.upload_slot_ok(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.upload_slots where path = p_name and not used and expires_at > now());
$$;

-- رمز ضعيف = أرقام متكررة أو متسلسلة
create or replace function public._weak_pin(p text) returns boolean
language sql immutable as $$
  select p ~ '^([0-9])\1{5}$' or position(p in '01234567890') > 0 or position(p in '09876543210') > 0;
$$;

create or replace function public._random_pin() returns text
language plpgsql volatile as $$
declare v text;
begin
  loop
    v := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not public._weak_pin(v);
  end loop;
  return v;
end $$;

-- ───────────── API الموظفين ─────────────
-- الطريقة القديمة (رقم وظيفي فقط) متوقفة
create or replace function public.lookup_employee(p_job_no text, p_cid text default '') returns jsonb
language sql stable as $$
  select public._fail('تم تحديث النظام — حدّث الصفحة وأدخل رمزك السري', 'UPGRADE');
$$;

drop function if exists public.employee_login(text, text, text);
create or replace function public.employee_login(p_job_no text, p_pin text, p_cid text default '', p_device text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip   text := public._client_ip();
  v_job  text := public._digits(p_job_no);
  v_pin  text := public._digits(p_pin);
  v_min  int;
  v_tok  text;
  v_ok   boolean := false;
  v_has  boolean;
  e      public.employees;
  c_msg  constant text := 'الرقم الوظيفي أو الرمز السري غير صحيح';
begin
  v_min := public._rl_blocked('login:all');
  if v_min > 0 then return public._fail('تم إيقاف الدخول مؤقتاً بسبب محاولات كثيرة، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  v_min := public._rl_blocked('login:ip:' || v_ip);
  if v_min > 0 then return public._fail('محاولات خاطئة كثيرة من هذا الجهاز، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;

  if v_job !~ '^[0-9]{4}$' or v_pin !~ '^[0-9]{6}$' then
    return public._fail('أدخل الرقم الوظيفي (4 أرقام) والرمز السري (6 أرقام)');
  end if;

  select * into e from public.employees where job_no = v_job for update;
  v_has := found;

  if v_has and e.locked_until > now() then
    return public._fail('الحساب مقفل مؤقتاً بسبب محاولات خاطئة، حاول بعد '
      || ceil(extract(epoch from (e.locked_until - now())) / 60)::int || ' دقيقة', 'LOCKED');
  end if;

  if v_has and e.active and e.pin_hash is not null then
    v_ok := e.pin_hash = extensions.crypt(v_pin, e.pin_hash);
  else
    perform extensions.crypt(v_pin, extensions.gen_salt('bf', 10));   -- نفس الوقت تقريباً ← ما ينكشف وجود الرقم
  end if;

  if not v_ok then
    if v_has then
      if e.failed_pins + 1 >= 5 then
        update public.employees set failed_pins = 0, locked_until = now() + interval '15 minutes' where job_no = e.job_no;
        insert into public.security_log (msg) values ('تم قفل حساب الموظف ' || e.job_no || ' لمدة 15 دقيقة بعد 5 محاولات خاطئة (IP: ' || v_ip || ')');
      else
        update public.employees set failed_pins = e.failed_pins + 1 where job_no = e.job_no;
      end if;
    end if;
    if public._rl_fail('login:ip:' || v_ip, 20, 30, 15) = 0 then
      insert into public.security_log (msg) values ('حظر الجهاز ' || v_ip || ' لمدة 30 دقيقة بعد 20 محاولة دخول خاطئة');
    end if;
    if public._rl_fail('login:all', 150, 15, 10) = 0 then
      insert into public.security_log (msg) values ('محاولات دخول خاطئة كثيرة على النظام — تم إيقاف الدخول 15 دقيقة');
    end if;
    return public._fail(c_msg);
  end if;

  if e.failed_pins <> 0 or e.locked_until is not null then
    update public.employees set failed_pins = 0, locked_until = null where job_no = e.job_no;
  end if;
  -- الرمز السري صحيح ← لو الإيميل مفعّل: نرسل رمز تحقق بدل ما نفتح الجلسة
  if public._mailer_ready() then
    return public._issue_otp(e, p_device);
  end if;
  delete from public.emp_sessions where expires_at < now();
  v_tok := public._token();
  insert into public.emp_sessions (token, job_no, expires_at)
  values (public._hash_token(v_tok), e.job_no, now() + interval '12 hours');
  return jsonb_build_object('ok', true, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept, 'token', v_tok);
end $$;

create or replace function public.resume_session(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.employees;
begin
  e := public._session_emp(p_token);
  if e.job_no is null then return public._fail('انتهت الجلسة، سجّل دخولك من جديد', 'SESSION'); end if;
  return jsonb_build_object('ok', true, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept, 'token', p_token);
end $$;

-- تسجيل خروج حقيقي: يحذف الجلسة من الخادم
create or replace function public.end_session(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from public.emp_sessions where token = public._hash_token(p_token);
  return jsonb_build_object('ok', true);
end $$;


-- ───────────── رمز التحقق بالإيميل ─────────────
create or replace function public._mask_email(p text) returns text
language sql immutable as $$
  select case when position('@' in coalesce(p, '')) < 2 then ''
              when length(split_part(p, '@', 1)) <= 4 then left(p, 1) || '•••@' || split_part(p, '@', 2)
              else left(p, 2) || '••••' || right(split_part(p, '@', 1), 2) || '@' || split_part(p, '@', 2) end;
$$;


create or replace function public._mailer_ready() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_config where key = 'mailer_url'), '') ~ '^https://script\.google\.com/'
     and coalesce((select value from public.app_config where key = 'mailer_secret'), '') <> '';
$$;

-- يرسل إيميل عن طريق Mailer.gs (بعد حفظ العملية). يرجع false لو الإرسال غير مفعّل
create or replace function public._send_mail(p jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public._mailer_ready() or coalesce(p ->> 'to', '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then
    return false;
  end if;
  perform net.http_post(
    url := (select value from public.app_config where key = 'mailer_url'),
    body := p || jsonb_build_object(
      'company', coalesce((select value from public.app_config where key = 'company_name'), ''),
      'logo', coalesce((select value from public.app_config where key = 'logo_url'), ''),
      'secret', (select value from public.app_config where key = 'mailer_secret'),
      'ts', floor(extract(epoch from now()))::bigint,
      'time', to_char(now() at time zone 'Asia/Riyadh', 'YYYY/MM/DD — HH12:MI AM')),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return true;
end $$;

-- ينشئ رمز تحقق ويرسله لإيميل الموظف (أو إيميل الإدارة لو ما عنده إيميل)
create or replace function public._issue_otp(e public.employees, p_device text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip   text := public._client_ip();
  v_to   text := coalesce(nullif(e.email, ''), (select value from public.app_config where key = 'otp_email'), '');
  v_mask text := public._mask_email(v_to);
  v_code text;
  o      public.emp_otps;
  c_ttl  constant int := 300;   -- صلاحية الرمز بالثواني (5 دقائق)
  c_gap  constant int := 60;    -- أقل مدة بين رمزين
begin
  if v_to = '' then return public._fail('ما فيه إيميل لإرسال رمز التحقق — تواصل مع الإدارة'); end if;

  select * into o from public.emp_otps where job_no = e.job_no for update;
  if found and o.expires_at > now() and o.sent_at > now() - make_interval(secs => c_gap) then
    return jsonb_build_object('ok', true, 'otp', true, 'alreadySent', true, 'email', v_mask,
      'cooldown', ceil(c_gap - extract(epoch from (now() - o.sent_at)))::int,
      'ttl', floor(extract(epoch from (o.expires_at - now())))::int);
  end if;
  if found and o.window_start > now() - interval '1 hour' and o.sent_count >= 5 then
    return public._fail('طلبت رموز كثيرة، حاول بعد ساعة', 'BLOCKED');
  end if;
  if public._rl_blocked('otp:ip:' || v_ip) > 0 then
    return public._fail('طلبات كثيرة من هذا الجهاز، حاول بعد ساعة', 'BLOCKED');
  end if;
  if public._rl_fail('otp:ip:' || v_ip, 15, 60, 60) = 0 then
    insert into public.security_log (msg) values ('حظر الجهاز ' || v_ip || ' ساعة بعد 15 طلب رمز تحقق');
  end if;
  if public._rl_fail('otp:all', 90, 60, 1440) = 0 then
    insert into public.security_log (msg) values ('تم إيقاف إرسال رموز التحقق ساعة (وصل الحد اليومي)');
    return public._fail('تم إيقاف إرسال الرموز مؤقتاً، حاول بعد ساعة', 'BLOCKED');
  end if;

  v_code := public._random_pin();
  insert into public.emp_otps as t (job_no, code_hash, expires_at, attempts, sent_at, sent_count, window_start)
  values (e.job_no, extensions.crypt(v_code, extensions.gen_salt('bf', 8)), now() + make_interval(secs => c_ttl), 0, now(), 1, now())
  on conflict (job_no) do update set
    code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = now(),
    sent_count   = case when t.window_start > now() - interval '1 hour' then t.sent_count + 1 else 1 end,
    window_start = case when t.window_start > now() - interval '1 hour' then t.window_start else now() end;

  perform public._send_mail(jsonb_build_object(
    'type', 'otp', 'to', v_to, 'code', v_code,
    'jobNo', e.job_no, 'name', e.name, 'dept', e.dept,
    'device', left(public._line(p_device), 60), 'ip', v_ip));

  return jsonb_build_object('ok', true, 'otp', true, 'email', v_mask, 'cooldown', c_gap, 'ttl', c_ttl);
end $$;

-- يرسل للموظف رقمه الوظيفي ورمزه السري (يُستدعى من دوال الإدارة فقط)
create or replace function public._send_credentials(p_job_no text, p_pin text) returns boolean
language plpgsql security definer set search_path = public as $$
declare e public.employees;
begin
  select * into e from public.employees where job_no = p_job_no;
  if not found or e.email = '' then return false; end if;
  return public._send_mail(jsonb_build_object(
    'type', 'pin', 'to', e.email, 'pin', p_pin, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept,
    'url', coalesce((select value from public.app_config where key = 'site_url'), '')));
end $$;

-- الخطوة 1: الموظف يدخل رقمه الوظيفي ← يوصله رمز تحقق على إيميله فوراً
-- (نفس الرد سواء الرقم موجود أو لا ← ما ينكشف وجود الرقم)
create or replace function public.request_otp(p_job_no text, p_device text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip  text := public._client_ip();
  v_job text := public._digits(p_job_no);
  v_min int;
  v_res jsonb;
  e     public.employees;
begin
  if not public._mailer_ready() then return public._fail('إرسال رمز التحقق غير مفعّل', 'MAILER'); end if;
  v_min := public._rl_blocked('login:all');
  if v_min > 0 then return public._fail('تم إيقاف الدخول مؤقتاً بسبب محاولات كثيرة، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  v_min := greatest(public._rl_blocked('login:ip:' || v_ip), public._rl_blocked('otp:ip:' || v_ip));
  if v_min > 0 then return public._fail('طلبات كثيرة من هذا الجهاز، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  if v_job !~ '^[0-9]{4}$' then return public._fail('الرقم الوظيفي لازم يكون 4 أرقام'); end if;

  select * into e from public.employees where job_no = v_job and active for update;
  if not found then
    if public._rl_fail('otp:ip:' || v_ip, 15, 60, 60) = 0 then
      insert into public.security_log (msg) values ('حظر الجهاز ' || v_ip || ' ساعة بعد 15 طلب رمز تحقق');
    end if;
    return jsonb_build_object('ok', true, 'otp', true, 'email', '', 'cooldown', 60, 'ttl', 300);
  end if;
  if e.locked_until > now() then
    return public._fail('الحساب مقفل مؤقتاً بسبب محاولات خاطئة، حاول بعد '
      || ceil(extract(epoch from (e.locked_until - now())) / 60)::int || ' دقيقة', 'LOCKED');
  end if;
  v_res := public._issue_otp(e, p_device);
  -- ما نرجع الإيميل المخفي ← الرد يبقى نفسه لكل الأرقام
  return case when (v_res ->> 'ok')::boolean then v_res || jsonb_build_object('email', '') else v_res end;
end $$;

-- رسالة ترحيب للموظف برقمه الوظيفي ورابط الصفحة (من لوحة الإدارة)
create or replace function public.admin_send_welcome(p_job_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.employees; v_sent boolean;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  select * into e from public.employees where job_no = public._digits(p_job_no);
  if not found then return public._fail('الموظف غير موجود'); end if;
  if e.email = '' then return jsonb_build_object('ok', true, 'emailed', false, 'email', ''); end if;
  v_sent := public._send_mail(jsonb_build_object(
    'type', 'welcome', 'to', e.email, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept,
    'url', coalesce((select value from public.app_config where key = 'site_url'), '')));
  return jsonb_build_object('ok', true, 'emailed', v_sent, 'email', e.email);
end $$;

-- الخطوة 2: يتحقق من رمز الإيميل ويفتح الجلسة
create or replace function public.verify_otp(p_job_no text, p_code text, p_cid text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip   text := public._client_ip();
  v_job  text := public._digits(p_job_no);
  v_code text := public._digits(p_code);
  v_min  int;
  v_tok  text;
  v_ok   boolean := false;
  v_has  boolean;
  v_otp  boolean;
  e      public.employees;
  o      public.emp_otps;
  c_msg  constant text := 'الرمز غير صحيح أو انتهت صلاحيته';
begin
  v_min := public._rl_blocked('login:all');
  if v_min > 0 then return public._fail('تم إيقاف الدخول مؤقتاً بسبب محاولات كثيرة، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  v_min := public._rl_blocked('login:ip:' || v_ip);
  if v_min > 0 then return public._fail('محاولات خاطئة كثيرة من هذا الجهاز، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  if v_job !~ '^[0-9]{4}$' or v_code !~ '^[0-9]{6}$' then return public._fail('أدخل رمز التحقق (6 أرقام)'); end if;

  select * into e from public.employees where job_no = v_job for update;
  v_has := found;
  if v_has and e.locked_until > now() then
    return public._fail('الحساب مقفل مؤقتاً بسبب محاولات خاطئة، حاول بعد '
      || ceil(extract(epoch from (e.locked_until - now())) / 60)::int || ' دقيقة', 'LOCKED');
  end if;

  select * into o from public.emp_otps where job_no = v_job and expires_at > now() for update;
  v_otp := found;
  if v_has and e.active and v_otp then
    v_ok := o.code_hash = extensions.crypt(v_code, o.code_hash);
  else
    perform extensions.crypt(v_code, extensions.gen_salt('bf', 8));
  end if;

  if not v_ok then
    if v_otp then
      if o.attempts + 1 >= 5 then
        delete from public.emp_otps where job_no = v_job;
      else
        update public.emp_otps set attempts = o.attempts + 1 where job_no = v_job;
      end if;
    end if;
    if v_has then
      if e.failed_pins + 1 >= 5 then
        update public.employees set failed_pins = 0, locked_until = now() + interval '15 minutes' where job_no = e.job_no;
        delete from public.emp_otps where job_no = e.job_no;
        insert into public.security_log (msg) values ('تم قفل حساب الموظف ' || e.job_no || ' لمدة 15 دقيقة بعد 5 رموز تحقق خاطئة (IP: ' || v_ip || ')');
      else
        update public.employees set failed_pins = e.failed_pins + 1 where job_no = e.job_no;
      end if;
    end if;
    if public._rl_fail('login:ip:' || v_ip, 20, 30, 15) = 0 then
      insert into public.security_log (msg) values ('حظر الجهاز ' || v_ip || ' لمدة 30 دقيقة بعد 20 محاولة دخول خاطئة');
    end if;
    if public._rl_fail('login:all', 150, 15, 10) = 0 then
      insert into public.security_log (msg) values ('محاولات دخول خاطئة كثيرة على النظام — تم إيقاف الدخول 15 دقيقة');
    end if;
    return public._fail(c_msg, 'BADCODE');
  end if;

  delete from public.emp_otps where job_no = e.job_no;
  if e.failed_pins <> 0 or e.locked_until is not null then
    update public.employees set failed_pins = 0, locked_until = null where job_no = e.job_no;
  end if;
  delete from public.emp_sessions where expires_at < now();
  v_tok := public._token();
  insert into public.emp_sessions (token, job_no, expires_at)
  values (public._hash_token(v_tok), e.job_no, now() + interval '12 hours');
  return jsonb_build_object('ok', true, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept, 'token', v_tok);
end $$;

create or replace function public.create_upload(p_token text, p_type text, p_size bigint, p_invoice_no text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e       public.employees;
  v_ext   text;
  v_key   text := public._invoice_key(p_invoice_no);
  v_month text := public._riyadh_month();
  v_slot  text := replace(gen_random_uuid()::text, '-', '');
  v_path  text;
begin
  e := public._session_emp(p_token);
  if e.job_no is null then return public._fail('انتهت الجلسة، سجّل دخولك من جديد', 'SESSION'); end if;

  v_ext := case p_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
                       when 'image/webp' then 'webp' when 'image/heic' then 'heic' when 'image/heif' then 'heif' end;
  if v_ext is null then return public._fail('نوع الملف غير مدعوم (PDF أو صورة فقط)'); end if;
  if p_size is null or p_size <= 0 or p_size > 10485760 then return public._fail('حجم الملف أكبر من 10 ميجابايت'); end if;

  if v_key <> '' and exists (select 1 from public.invoices where month = v_month and job_no = e.job_no and invoice_key = v_key) then
    return public._fail('رقم الفاتورة ' || public._line(public._digits(p_invoice_no)) || ' مرفوع مسبقاً هذا الشهر');
  end if;

  delete from public.upload_slots where expires_at < now() - interval '1 day';
  if (select count(*) from public.upload_slots where job_no = e.job_no and expires_at > now() and not used) >= 20 then
    return public._fail('محاولات رفع كثيرة، حاول بعد شوي');
  end if;

  v_path := v_month || '/' || e.job_no || '/' || v_slot || '.' || v_ext;
  insert into public.upload_slots (key, job_no, path, file_type, expires_at)
  values (v_slot, e.job_no, v_path, p_type, now() + interval '15 minutes');
  return jsonb_build_object('ok', true, 'key', v_slot, 'path', v_path);
end $$;

create or replace function public.submit_invoice(
  p_token text, p_mode text, p_invoice_no text default '', p_amount text default '',
  p_text text default '', p_upload_key text default null, p_file_name text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e        public.employees;
  s        public.upload_slots;
  v_size   bigint;
  v_now    timestamptz := now();
  v_local  timestamp := now() at time zone 'Asia/Riyadh';
  v_month  text := public._riyadh_month(now());
  v_mode   text := case when p_mode = 'file' then 'file' else 'text' end;
  v_no     text := left(public._line(public._digits(p_invoice_no)), 60);
  v_key    text;
  v_text   text := left(btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), E'\r\n?', E'\n', 'g'),
                                             E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g')), 5000);
  v_amt_s  text := regexp_replace(replace(public._digits(p_amount), '٫', '.'), '[,،٬[:space:]]', '', 'g');
  v_amount numeric;
  v_seq    int;
  v_id     text;
  v_fname  text;
begin
  e := public._session_emp(p_token);
  if e.job_no is null then return public._fail('انتهت الجلسة، سجّل دخولك من جديد', 'SESSION'); end if;
  v_key := public._invoice_key(v_no);

  if v_amt_s <> '' then
    if v_amt_s !~ '^[0-9]+(\.[0-9]+)?$' or length(v_amt_s) > 16 or v_amt_s::numeric > 1000000000 then
      return public._fail('المبلغ غير صحيح');
    end if;
    v_amount := round(v_amt_s::numeric, 2);
  end if;

  if v_mode = 'text' and char_length(v_text) < 5 then return public._fail('الصق نص الفاتورة (على الأقل 5 أحرف)'); end if;

  if v_mode = 'file' then
    select * into s from public.upload_slots where key = p_upload_key and job_no = e.job_no for update;
    if not found or s.used then return public._fail('اختر ملف الفاتورة من جديد'); end if;
    select (metadata ->> 'size')::bigint into v_size from storage.objects where bucket_id = 'invoices' and name = s.path;
    if not found then return public._fail('الملف ما وصل، حاول مرة ثانية'); end if;
    if v_size > 10485760 then return public._fail('حجم الملف أكبر من 10 ميجابايت'); end if;
  end if;

  if v_key <> '' and exists (select 1 from public.invoices where month = v_month and job_no = e.job_no and invoice_key = v_key) then
    return public._fail('رقم الفاتورة ' || v_no || ' مرفوع مسبقاً هذا الشهر');
  end if;

  insert into public.month_seq as m (month, seq) values (v_month, 1)
  on conflict (month) do update set seq = m.seq + 1
  returning seq into v_seq;
  v_id := 'INV-' || replace(v_month, '-', '') || '-' || lpad(v_seq::text, 4, '0');

  if v_mode = 'file' then
    v_fname := left(btrim(regexp_replace(regexp_replace(coalesce(nullif(p_file_name, ''), 'invoice'), '\.[^.]*$', ''),
                                         '[/\\:*?"<>|#%[:cntrl:]]+', '_', 'g')), 80);
    v_fname := v_id || '_' || e.job_no || '_' || coalesce(nullif(v_fname, ''), 'invoice') || '.' || split_part(s.path, '.', 2);
  end if;

  insert into public.invoices (id, month, created_at, job_no, name, dept, mode, invoice_no, invoice_key, amount, body,
                               file_path, file_type, file_size, file_name)
  values (v_id, v_month, v_now, e.job_no, e.name, e.dept, v_mode, v_no, v_key, v_amount, v_text,
          case when v_mode = 'file' then s.path end, case when v_mode = 'file' then s.file_type end,
          case when v_mode = 'file' then v_size end, v_fname);

  if v_mode = 'file' then update public.upload_slots set used = true where key = s.key; end if;

  return jsonb_build_object('ok', true, 'ref', v_id, 'name', e.name,
    'time', to_char(v_local, 'YYYY/MM/DD') || ' — ' || to_char(v_local, 'HH12:MI')
            || case when extract(hour from v_local) < 12 then ' ص' else ' م' end);
exception when unique_violation then
  return public._fail('رقم الفاتورة ' || v_no || ' مرفوع مسبقاً هذا الشهر');
end $$;

-- ───────────── API الإدارة ─────────────
-- هل النظام ما زال بدون مسؤول؟ (عشان صفحة الدخول تطلب رمز التفعيل)
create or replace function public.admin_setup_needed() returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.admins);
$$;

-- المسؤول الأول يحتاج رمز التفعيل اللي يظهر في نتيجة هذا الملف (ما يقدر أحد من برا يعرفه)
drop function if exists public.claim_admin();
create or replace function public.claim_admin(p_code text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ip text := public._client_ip();
begin
  if auth.uid() is null then return false; end if;
  lock table public.admins in exclusive mode;
  if exists (select 1 from public.admins where user_id = auth.uid()) then
    insert into public.security_log (msg) values ('دخول المسؤول (IP: ' || v_ip || ')');
    return true;
  end if;
  if exists (select 1 from public.admins) then
    insert into public.security_log (msg) values ('محاولة دخول للوحة الإدارة بحساب غير مسؤول (IP: ' || v_ip || ')');
    return false;
  end if;
  if p_code is null or btrim(p_code) = '' then return false; end if;
  if public._rl_blocked('claim:' || v_ip) > 0 then return false; end if;
  if upper(btrim(p_code)) <> (select value from public.app_config where key = 'admin_setup_code') then
    perform public._rl_fail('claim:' || v_ip, 5, 60, 60);
    insert into public.security_log (msg) values ('محاولة تفعيل مسؤول برمز تفعيل خاطئ (IP: ' || v_ip || ')');
    return false;
  end if;
  insert into public.admins (user_id) values (auth.uid());
  insert into public.security_log (msg) values ('تم تفعيل أول مسؤول للنظام (IP: ' || v_ip || ')');
  return true;
end $$;

create or replace function public.admin_months() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  return coalesce((select jsonb_agg(m order by m desc) from (select distinct month as m from public.invoices) x), '[]'::jsonb);
end $$;

-- تعيين رمز سري لموظف (يلغي كل جلساته المفتوحة)
-- المدير ما يختار الرمز: النظام يولّده ويرسله لإيميل الموظف (يظهر للمدير فقط لو ما انرسل)
drop function if exists public.admin_set_pin(text, text);
create or replace function public.admin_reset_pin(p_job_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_job text := public._digits(p_job_no); v_pin text; v_sent boolean; v_email text;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  v_pin := public._random_pin();
  update public.employees
     set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 10)), pin_set_at = now(), failed_pins = 0, locked_until = null
   where job_no = v_job
  returning email into v_email;
  if not found then return public._fail('الموظف غير موجود'); end if;
  delete from public.emp_sessions where job_no = v_job;
  delete from public.emp_otps where job_no = v_job;
  v_sent := public._send_credentials(v_job, v_pin);
  insert into public.security_log (msg) values ('تم إنشاء رمز سري جديد للموظف ' || v_job || case when v_sent then ' (أُرسل بالإيميل)' else '' end);
  return jsonb_build_object('ok', true, 'emailed', v_sent, 'email', v_email,
                            'pin', case when v_sent then null else v_pin end);
end $$;

-- إنشاء رموز عشوائية لكل موظف نشط ما عنده رمز (ينرسل بالإيميل، ويرجع للمدير فقط رمز اللي ما انرسل له)
create or replace function public.admin_generate_missing_pins() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_pin text; v_out jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  for r in select job_no, name from public.employees where pin_hash is null and active order by job_no for update loop
    v_pin := public._random_pin();
    update public.employees set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 10)), pin_set_at = now(),
           failed_pins = 0, locked_until = null where job_no = r.job_no;
    if public._send_credentials(r.job_no, v_pin) then
      v_out := v_out || jsonb_build_object('jobNo', r.job_no, 'name', r.name, 'emailed', true);
    else
      v_out := v_out || jsonb_build_object('jobNo', r.job_no, 'name', r.name, 'emailed', false, 'pin', v_pin);
    end if;
  end loop;
  if jsonb_array_length(v_out) > 0 then
    insert into public.security_log (msg) values ('تم إنشاء رموز سرية لـ ' || jsonb_array_length(v_out) || ' موظف');
  end if;
  return jsonb_build_object('ok', true, 'pins', v_out);
end $$;

create or replace function public.admin_unlock_employee(p_job_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_job text := public._digits(p_job_no);
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  update public.employees set failed_pins = 0, locked_until = null where job_no = v_job;
  if not found then return public._fail('الموظف غير موجود'); end if;
  insert into public.security_log (msg) values ('تم فك قفل حساب الموظف ' || v_job);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_revoke_sessions(p_job_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_job text := public._digits(p_job_no); n int;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  delete from public.emp_sessions where job_no = v_job;
  get diagnostics n = row_count;
  insert into public.security_log (msg) values ('تم إنهاء ' || n || ' جلسة للموظف ' || v_job);
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- ───────────── الصلاحيات ─────────────
drop policy if exists "admin employees" on public.employees;
create policy "admin employees" on public.employees for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin invoices read"   on public.invoices;
drop policy if exists "admin invoices update" on public.invoices;
drop policy if exists "admin invoices delete" on public.invoices;
create policy "admin invoices read"   on public.invoices for select to authenticated using (public.is_admin());
create policy "admin invoices update" on public.invoices for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin invoices delete" on public.invoices for delete to authenticated using (public.is_admin());

drop policy if exists "admin log" on public.security_log;
create policy "admin log" on public.security_log for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- الدوال الداخلية ممنوعة من الاستدعاء المباشر
revoke all on function public._rl_fail(text, int, int, int)  from public, anon, authenticated;
revoke all on function public._rl_blocked(text)             from public, anon, authenticated;
revoke all on function public._session_emp(text)            from public, anon, authenticated;
revoke all on function public._token()                      from public, anon, authenticated;
revoke all on function public._random_pin()                 from public, anon, authenticated;
revoke all on function public._client_ip()                  from public, anon, authenticated;
revoke all on function public.admin_reset_pin(text)                   from public, anon;
revoke all on function public.admin_send_welcome(text)                from public, anon;
revoke all on function public.admin_generate_missing_pins()           from public, anon;
revoke all on function public.admin_unlock_employee(text)             from public, anon;
revoke all on function public.admin_revoke_sessions(text)             from public, anon;

-- ───────────── تخزين المرفقات ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "invoices upload via slot" on storage.objects;
drop policy if exists "invoices admin read"      on storage.objects;
drop policy if exists "invoices admin delete"    on storage.objects;
drop policy if exists "invoices pending upload"  on storage.objects;
create policy "invoices upload via slot" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'invoices' and public.upload_slot_ok(name));
create policy "invoices pending upload" on storage.objects for select to anon, authenticated
  using (bucket_id = 'invoices' and public.upload_slot_ok(name));
create policy "invoices admin read"   on storage.objects for select to authenticated using (bucket_id = 'invoices' and public.is_admin());
create policy "invoices admin delete" on storage.objects for delete to authenticated using (bucket_id = 'invoices' and public.is_admin());

-- ───────────── فتح الدوال للموقع (Data API) ─────────────
grant usage on schema public to anon, authenticated;
grant execute on function public.lookup_employee(text, text)              to anon, authenticated;
grant execute on function public.employee_login(text, text, text, text)   to anon, authenticated;
grant execute on function public.resume_session(text)                     to anon, authenticated;
grant execute on function public.end_session(text)                        to anon, authenticated;
grant execute on function public.verify_otp(text, text, text)             to anon, authenticated;
grant execute on function public.create_upload(text, text, bigint, text)  to anon, authenticated;
grant execute on function public.submit_invoice(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.upload_slot_ok(text)                     to anon, authenticated;
grant execute on function public.is_admin()                               to anon, authenticated;
grant execute on function public.admin_setup_needed()                     to authenticated;
grant execute on function public.claim_admin(text)                        to authenticated;
grant execute on function public.admin_months()                           to authenticated;
grant execute on function public.admin_reset_pin(text)                    to authenticated;
grant execute on function public.admin_send_welcome(text)                 to authenticated;
grant execute on function public.request_otp(text, text)                  to anon, authenticated;
grant execute on function public.admin_generate_missing_pins()            to authenticated;
grant execute on function public.admin_unlock_employee(text)              to authenticated;
grant execute on function public.admin_revoke_sessions(text)              to authenticated;

-- الفواتير والسجل: للإدارة فقط (والصلاحية الفعلية تتحدد بسياسات RLS فوق)
revoke all on public.invoices, public.security_log from anon;
grant select, insert, update, delete on public.invoices, public.security_log to authenticated;
grant usage, select on sequence public.security_log_id_seq to authenticated;

-- الموظفين: الإدارة تشوف كل شيء ما عدا الرمز المشفّر، والرمز ما يتغير إلا عن طريق admin_reset_pin
revoke all on public.employees from anon, authenticated;
grant select (job_no, name, dept, active, created_at, updated_at, pin_set_at, failed_pins, locked_until, email)
  on public.employees to authenticated;
grant insert (job_no, name, dept, active, email) on public.employees to authenticated;
grant update (job_no, name, dept, active, email) on public.employees to authenticated;
grant delete on public.employees to authenticated;

-- الجداول الداخلية: ممنوعة تماماً من الموقع
revoke all on public.emp_sessions, public.upload_slots, public.rate_limits, public.month_seq, public.admins, public.app_config,
              public.emp_otps
  from anon, authenticated;

-- الدوال الداخلية للإيميل: ممنوعة من الموقع
revoke execute on function public._send_mail(jsonb), public._issue_otp(public.employees, text),
  public._send_credentials(text, text), public._mailer_ready() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ───────────── النتيجة ─────────────
select
  'تم تجهيز قاعدة البيانات (الإصدار 4) ✓' as result,
  case when exists (select 1 from public.admins)
       then 'المسؤول مفعّل مسبقاً ✓'
       else (select value from public.app_config where key = 'admin_setup_code') end as admin_setup_code,
  (select count(*) from public.employees where pin_hash is null) as employees_without_pin,
  exists (select 1 from storage.buckets where id = 'invoices') as storage_ok,
  has_function_privilege('anon', 'public.employee_login(text, text, text, text)', 'execute') as api_ok,
  (select value from public.app_config where key = 'otp_email') as otp_email,
  (select value from public.app_config where key = 'mailer_secret') as mailer_secret,
  coalesce((select value from public.app_config where key = 'mailer_url'), '⚠️ لم يُضبط — شوف آخر الملف') as mailer_url;

-- ═══════════════════════════════════════════════════════════════════════
--  ربط إرسال الإيميل (مرة وحدة، بعد نشر Mailer.gs):
--  انسخ السطر التالي في New query، وحط رابط /exec مكان الرابط، ثم Run
--
--  insert into public.app_config (key, value) values ('mailer_url', 'https://script.google.com/macros/s/XXXX/exec')
--  on conflict (key) do update set value = excluded.value;
--
--  إيميل الإدارة (يوصله رمز التحقق للموظف اللي ما عنده إيميل):
--  update public.app_config set value = 'name@example.com' where key = 'otp_email';
--
--  اسم الشركة وشعارها في الإيميلات:
--  update public.app_config set value = 'اسم شركتك' where key = 'company_name';
--  update public.app_config set value = 'https://…/logo.png' where key = 'logo_url';
--
--  إيقاف كل الإيميلات (الدخول يرجع للرمز السري فقط):
--  delete from public.app_config where key = 'mailer_url';
-- ═══════════════════════════════════════════════════════════════════════
