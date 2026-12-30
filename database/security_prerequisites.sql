-- IACRA Security - Phase 1 prerequisites
-- Apply this first in a disposable test database, then in the coordinated production rollout.
-- This phase ADDS the narrowly-scoped teacher-report RPC and helper functions,
-- but does not tighten table grants/RLS, drop temp_password, or revoke existing RPCs.
-- It is designed to keep the currently deployed application working while the
-- frontend/backend update is prepared and deployed.
BEGIN;

-- 1. Funcoes auxiliares: leem somente o perfil do usuario autenticado.
-- SECURITY DEFINER evita recursao quando essas funcoes sao usadas pelas RLS.
-- O search_path vazio e os nomes qualificados evitam resolucao insegura.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_private.iacra_actor_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles AS p
  WHERE (
      p.id = (SELECT auth.uid())::text
      OR lower(p.email) = lower((SELECT auth.jwt() ->> 'email'))
    )
    AND (p.access_status IS NULL OR p.access_status = 'active')
  ORDER BY (p.id = (SELECT auth.uid())::text) DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app_private.iacra_actor_teacher_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.teacher_id
  FROM public.profiles AS p
  WHERE (
      p.id = (SELECT auth.uid())::text
      OR lower(p.email) = lower((SELECT auth.jwt() ->> 'email'))
    )
    AND p.role = 'teacher'
    AND (p.access_status IS NULL OR p.access_status = 'active')
  ORDER BY (p.id = (SELECT auth.uid())::text) DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app_private.iacra_teacher_can_access_student(p_student_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    app_private.iacra_actor_role() = 'teacher'
    AND app_private.iacra_actor_teacher_id() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.enrollments AS e
        LEFT JOIN public.groups AS g ON g.id = e.group_id
        WHERE e.student_id = p_student_id
          AND (
            e.teacher_id = app_private.iacra_actor_teacher_id()
            OR g.teacher_id = app_private.iacra_actor_teacher_id()
          )
      )
      OR EXISTS (
        SELECT 1
        FROM public.classes AS c
        JOIN public.class_students AS cs ON cs.class_id = c.id
        WHERE c.teacher_id = app_private.iacra_actor_teacher_id()
          AND cs.student_id = p_student_id
      )
    );
$$;

REVOKE ALL ON FUNCTION app_private.iacra_actor_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.iacra_actor_teacher_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.iacra_teacher_can_access_student(text) FROM PUBLIC, anon;

-- Respeita negativas explicitas ja cadastradas para perfil ou usuario.
-- Uma excecao individual tem precedencia sobre a regra geral do perfil.
CREATE OR REPLACE FUNCTION app_private.iacra_actor_explicitly_denied(p_permission_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH actor_profile AS (
    SELECT p.id, p.role
    FROM public.profiles AS p
    WHERE (
        p.id = (SELECT auth.uid())::text
        OR lower(p.email) = lower((SELECT auth.jwt() ->> 'email'))
      )
      AND (p.access_status IS NULL OR p.access_status = 'active')
    ORDER BY (p.id = (SELECT auth.uid())::text) DESC
    LIMIT 1
  )
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN p.role = 'super_admin' THEN false
        ELSE COALESCE(
          (SELECT o.decision = 'deny'
           FROM app_private.eavra_user_permission_overrides AS o
           WHERE o.profile_id = p.id
             AND o.permission_key = p_permission_key),
          (SELECT r.decision = 'deny'
           FROM app_private.eavra_role_permissions AS r
           WHERE r.role = p.role
             AND r.permission_key = p_permission_key),
          false
        )
      END
      FROM actor_profile AS p
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION app_private.iacra_actor_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.iacra_actor_teacher_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.iacra_teacher_can_access_student(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION app_private.iacra_actor_explicitly_denied(text) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.iacra_actor_role() TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.iacra_actor_teacher_id() TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.iacra_teacher_can_access_student(text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.iacra_actor_explicitly_denied(text) TO authenticated;

-- ---------------------------------------------------------------------------

-- 6. Relatorio de aula: o Professor pode enviar somente o texto do relatorio
-- da propria aula. Nao pode alterar professor, data, horario, grupo, alunos
-- associados, sala ou outros campos de programacao.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.iacra_teacher_save_class_report(
  p_class_id text,
  p_report text,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_teacher_id text;
  v_class public.classes%rowtype;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT p.teacher_id
    INTO v_teacher_id
  FROM public.profiles AS p
  WHERE (
      p.id = (SELECT auth.uid())::text
      OR lower(p.email) = lower((SELECT auth.jwt() ->> 'email'))
    )
    AND p.role = 'teacher'
    AND (p.access_status IS NULL OR p.access_status = 'active')
  ORDER BY (p.id = (SELECT auth.uid())::text) DESC
  LIMIT 1;

  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'teacher_profile_required' USING ERRCODE = '42501';
  END IF;

  IF p_class_id IS NULL OR length(p_class_id) = 0
     OR p_report IS NULL OR length(p_report) > 100000
     OR p_status IS NULL OR p_status NOT IN ('scheduled', 'completed') THEN
    RAISE EXCEPTION 'invalid_report_payload' USING ERRCODE = '22023';
  END IF;

  SELECT c.*
    INTO v_class
  FROM public.classes AS c
  WHERE c.id = p_class_id
    AND c.teacher_id = v_teacher_id
    AND c.status <> 'cancelled'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'class_not_found_or_not_owned' USING ERRCODE = '42501';
  END IF;

  UPDATE public.classes AS c
  SET report = p_report,
      status = CASE
        WHEN c.status = 'scheduled' AND p_status = 'completed' THEN 'completed'
        ELSE c.status
      END
  WHERE c.id = p_class_id
  RETURNING c.* INTO v_class;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_class.id,
    'date', v_class.date,
    'start_time', v_class.start_time,
    'end_time', v_class.end_time,
    'teacher_id', v_class.teacher_id,
    'group_id', v_class.group_id,
    'status', v_class.status,
    'report', v_class.report,
    'allow_makeup', v_class.allow_makeup,
    'makeup_scheduled', v_class.makeup_scheduled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.iacra_teacher_save_class_report(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iacra_teacher_save_class_report(text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------

-- Keep the existing Auth trigger in place while fixing its search_path.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
  SET email_confirmed_at = now()
  WHERE id = NEW.id
    AND email_confirmed_at IS NULL;

  INSERT INTO public.profiles (id, email, role)
  VALUES (NEW.id::text, NEW.email, 'teacher')
  ON CONFLICT (email) DO UPDATE
    SET id = EXCLUDED.id;

  RETURN NEW;
END;
$$;

COMMIT;
