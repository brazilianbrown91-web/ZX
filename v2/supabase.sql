-- ═══════════════════════════════════════════════════════════════════════
--  نظام الفواتير — قاعدة بيانات Supabase
--  الطريقة: Supabase ← SQL Editor ← New query ← الصق الملف كامل ← Run
--  آمن تشغيله أكثر من مرة (ما يمسح أي بيانات موجودة).
-- ═══════════════════════════════════════════════════════════════════════

-- ───────────── الجداول ─────────────
create table if not exists public.employees (
  job_no     text primary key check (job_no ~ '^[0-9]{4}$'),
  name       text not null check (char_length(name) between 2 and 80),
  dept       text not null default '' check (char_length(dept) <= 80),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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
-- منع تكرار نفس رقم الفاتورة لنفس الموظف في نفس الشهر (حتى لو انرفعت بنفس اللحظة)
create unique index if not exists invoices_no_dup on public.invoices (month, job_no, invoice_key) where invoice_key <> '';
create index if not exists invoices_by_month on public.invoices (month, created_at desc);

create table if not exists public.month_seq     (month text primary key, seq int not null default 0);
create table if not exists public.emp_sessions  (token text primary key, job_no text not null, expires_at timestamptz not null);
create table if not exists public.upload_slots  (key text primary key, job_no text not null, path text not null unique,
                                                 file_type text not null, expires_at timestamptz not null, used boolean not null default false);
create table if not exists public.rate_limits   (key text primary key, fails int not null default 0,
                                                 updated_at timestamptz not null default now(), blocked_until timestamptz);
create table if not exists public.security_log  (id bigserial primary key, at timestamptz not null default now(), msg text not null);
create table if not exists public.admins        (user_id uuid primary key references auth.users (id) on delete cascade,
                                                 created_at timestamptz not null default now());

-- كل الجداول مقفلة افتراضياً (RLS) — الموظفين يوصلون فقط عن طريق الدوال تحت
alter table public.employees    enable row level security;
alter table public.invoices     enable row level security;
alter table public.month_seq    enable row level security;
alter table public.emp_sessions enable row level security;
alter table public.upload_slots enable row level security;
alter table public.rate_limits  enable row level security;
alter table public.security_log enable row level security;
alter table public.admins       enable row level security;

-- ───────────── دوال مساعدة ─────────────
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists employees_touch on public.employees;
create trigger employees_touch before update on public.employees for each row execute function public.touch_updated_at();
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

-- أرقام عربية/فارسية ← إنجليزية
create or replace function public._digits(p text) returns text
language sql immutable as $$
  select btrim(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'));
$$;

-- سطر واحد بدون رموز تحكم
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
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

create or replace function public._riyadh_month(p timestamptz default now()) returns text
language sql stable as $$
  select to_char(p at time zone 'Asia/Riyadh', 'YYYY-MM');
$$;

-- حد المحاولات الخاطئة: يرجّع الدقائق المتبقية للحظر (0 = غير محظور)
create or replace function public._rl_blocked(p_key text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select ceil(extract(epoch from (blocked_until - now())) / 60)::int
                   from public.rate_limits where key = p_key and blocked_until > now()), 0);
$$;

-- يسجّل محاولة خاطئة ويرجّع عدد المحاولات المتبقية (0 = انحظر الحين)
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

-- الموظف صاحب الجلسة (null لو الجلسة منتهية أو الموظف موقوف)
create or replace function public._session_emp(p_token text) returns public.employees
language sql stable security definer set search_path = public as $$
  select e.* from public.emp_sessions s join public.employees e on e.job_no = s.job_no
  where s.token = p_token and s.expires_at > now() and e.active limit 1;
$$;

-- تستخدمها سياسة التخزين: يسمح برفع الملف فقط لمسار محجوز مسبقاً وصالح
create or replace function public.upload_slot_ok(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.upload_slots where path = p_name and not used and expires_at > now());
$$;

-- ───────────── API الموظفين ─────────────
create or replace function public.lookup_employee(p_job_no text, p_cid text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cid  text := case when coalesce(p_cid, '') ~ '^[a-f0-9]{12,64}$' then p_cid else 'anon' end;
  v_job  text := public._digits(p_job_no);
  v_min  int;
  v_left int;
  v_tok  text;
  e      public.employees;
begin
  v_min := public._rl_blocked('lookup:all');
  if v_min > 0 then return public._fail('تم إيقاف التحقق مؤقتاً بسبب محاولات كثيرة، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;
  v_min := public._rl_blocked('lookup:' || v_cid);
  if v_min > 0 then return public._fail('محاولات خاطئة كثيرة، حاول بعد ' || v_min || ' دقيقة', 'BLOCKED'); end if;

  if v_job !~ '^[0-9]{4}$' then return public._fail('الرقم الوظيفي لازم يكون 4 أرقام'); end if;

  select * into e from public.employees where job_no = v_job and active;
  if not found then
    v_left := public._rl_fail('lookup:' || v_cid, 5, 15, 15);
    if public._rl_fail('lookup:all', 60, 30, 10) = 0 then
      insert into public.security_log (msg) values ('محاولات خاطئة كثيرة على الأرقام الوظيفية — تم إيقاف التحقق 30 دقيقة');
    end if;
    if v_left = 0 then return public._fail('محاولات خاطئة كثيرة، حاول بعد 15 دقيقة', 'BLOCKED'); end if;
    return public._fail('الرقم الوظيفي غير موجود أو غير مفعّل'
      || case when v_left <= 2 then ' (باقي ' || v_left || ' محاولة)' else '' end);
  end if;

  delete from public.rate_limits where key = 'lookup:' || v_cid;
  delete from public.emp_sessions where expires_at < now();
  v_tok := public._token();
  insert into public.emp_sessions (token, job_no, expires_at) values (v_tok, e.job_no, now() + interval '12 hours');
  return jsonb_build_object('ok', true, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept, 'token', v_tok);
end $$;

create or replace function public.resume_session(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.employees;
begin
  e := public._session_emp(p_token);
  if e.job_no is null then return public._fail('انتهت الجلسة، أدخل رقمك الوظيفي', 'SESSION'); end if;
  return jsonb_build_object('ok', true, 'jobNo', e.job_no, 'name', e.name, 'dept', e.dept, 'token', p_token);
end $$;

-- حجز مسار لرفع ملف (صالح 15 دقيقة، ولمرة وحدة)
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
  if e.job_no is null then return public._fail('انتهت الجلسة، أدخل رقمك الوظيفي من جديد', 'SESSION'); end if;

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
  if e.job_no is null then return public._fail('انتهت الجلسة، أدخل رقمك الوظيفي من جديد', 'SESSION'); end if;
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

  -- عدّاد ثابت لكل شهر ← رقم المرجع ما يتكرر حتى لو انحذفت فواتير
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
-- أول حساب يسجل دخول للوحة الإدارة يصير هو المسؤول، وبعدها ما أحد ثاني يقدر
create or replace function public.claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  lock table public.admins in exclusive mode;
  if not exists (select 1 from public.admins) then
    insert into public.admins (user_id) values (auth.uid());
    insert into public.security_log (msg) values ('تم تعيين أول مسؤول للنظام');
  end if;
  return exists (select 1 from public.admins where user_id = auth.uid());
end $$;

create or replace function public.admin_months() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  return coalesce((select jsonb_agg(m order by m desc) from (select distinct month as m from public.invoices) x), '[]'::jsonb);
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
revoke all on function public._rl_fail(text, int, int, int) from public, anon, authenticated;
revoke all on function public._rl_blocked(text)            from public, anon, authenticated;
revoke all on function public._session_emp(text)           from public, anon, authenticated;
revoke all on function public._token()                     from public, anon, authenticated;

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
-- يحتاجها الرفع داخلياً؛ تشمل فقط ملف لسا ما اكتمل حفظه، مساره عشوائي، وصالح 15 دقيقة
create policy "invoices pending upload" on storage.objects for select to anon, authenticated
  using (bucket_id = 'invoices' and public.upload_slot_ok(name));
create policy "invoices admin read"   on storage.objects for select to authenticated using (bucket_id = 'invoices' and public.is_admin());
create policy "invoices admin delete" on storage.objects for delete to authenticated using (bucket_id = 'invoices' and public.is_admin());

-- ───────────── فتح الدوال للموقع (Data API) ─────────────
-- المشاريع الجديدة في Supabase ممكن ما تعطي صلاحيات تلقائياً للجداول والدوال الجديدة
grant usage on schema public to anon, authenticated;
grant execute on function public.lookup_employee(text, text)          to anon, authenticated;
grant execute on function public.resume_session(text)                 to anon, authenticated;
grant execute on function public.create_upload(text, text, bigint, text) to anon, authenticated;
grant execute on function public.submit_invoice(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.upload_slot_ok(text)                 to anon, authenticated;
grant execute on function public.is_admin()                           to anon, authenticated;
grant execute on function public.claim_admin()                        to authenticated;
grant execute on function public.admin_months()                       to authenticated;
-- الجداول: الإدارة فقط (والصلاحية الفعلية تتحدد بسياسات RLS فوق)
grant select, insert, update, delete on public.employees, public.invoices, public.security_log to authenticated;
grant usage, select on sequence public.security_log_id_seq to authenticated;

-- تحديث قائمة الـ API فوراً
notify pgrst, 'reload schema';

-- فحص سريع: كل القيم لازم تكون true
select
  'تم تجهيز قاعدة البيانات ✓'                                                         as result,
  exists (select 1 from pg_proc where proname = 'lookup_employee')                   as functions_ok,
  exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'employees') as tables_ok,
  exists (select 1 from storage.buckets where id = 'invoices')                       as storage_ok,
  has_function_privilege('anon', 'public.lookup_employee(text, text)', 'execute')    as api_ok;
