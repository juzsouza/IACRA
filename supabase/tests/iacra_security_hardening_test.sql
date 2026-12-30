-- Smoke tests for the IACRA access-hardening migration.
-- Run only against a disposable/test database after applying the migration:
-- supabase test db
begin;

select plan(12);

select ok(
  (select count(*) = 28
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity),
  'RLS is enabled on all 28 public base tables'
);

select ok(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'v', 'm')
      and (
        has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('anon', c.oid, 'INSERT')
        or has_table_privilege('anon', c.oid, 'UPDATE')
        or has_table_privilege('anon', c.oid, 'DELETE')
        or has_table_privilege('anon', c.oid, 'TRUNCATE')
      )
  ),
  'anon has no direct read/write/truncate grants on public tables or views'
);

select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE'),
  'authenticated cannot truncate profiles'
);

select ok(
  not has_table_privilege('authenticated', 'public.classes', 'TRUNCATE'),
  'authenticated cannot truncate classes'
);

select ok(
  not has_table_privilege('authenticated', 'public.transactions', 'TRUNCATE'),
  'authenticated cannot truncate transactions'
);

select ok(
  not has_function_privilege('anon', 'public.admin_reset_user_password(text,text)', 'EXECUTE'),
  'anon cannot execute the legacy password reset RPC'
);

select ok(
  not has_function_privilege('authenticated', 'public.admin_reset_user_password(text,text)', 'EXECUTE'),
  'authenticated cannot execute the legacy password reset RPC'
);

select ok(
  has_function_privilege('anon', 'public.eavra_dev_get_enrollment_offer(text)', 'EXECUTE'),
  'public enrollment offer lookup remains available to the enrollment link'
);

select ok(
  has_function_privilege('anon', 'public.eavra_dev_submit_enrollment(text,jsonb,boolean)', 'EXECUTE'),
  'public enrollment submission remains available to the enrollment link'
);

select ok(
  has_function_privilege('anon', 'public.eavra_dev_track_enrollment_open(text)', 'EXECUTE'),
  'public enrollment open tracking remains available to the enrollment link'
);

select ok(
  not has_function_privilege('anon', 'public.iacra_teacher_save_class_report(text,text,text)', 'EXECUTE'),
  'anonymous visitors cannot save teacher class reports'
);

select ok(
  has_function_privilege('authenticated', 'public.iacra_teacher_save_class_report(text,text,text)', 'EXECUTE'),
  'authenticated clients can call the teacher report RPC, subject to its teacher/ownership checks'
);

select * from finish();
rollback;
