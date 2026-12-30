-- Revisao de seguranca do IACRA
-- Arquivo de preparacao: nao executar em producao antes de publicar o codigo correspondente
-- e validar os tres perfis em um ambiente de teste.
--
-- Objetivos:
-- 1) retirar acesso direto anon as tabelas internas;
-- 2) substituir politicas abertas por regras super_admin/admin/teacher;
-- 3) manter os tres RPCs publicos da matricula digital;
-- 4) permitir que professor salve relatorio somente da propria aula, sem alterar a agenda;
-- 5) revogar a antiga RPC de redefinicao de senha que guardava senha em texto simples;
-- 6) eliminar o campo temp_password depois da troca da tela de usuarios.

BEGIN;

-- ---------------------------------------------------------------------------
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
AS $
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
$;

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
-- 2. Retirar acesso direto de usuarios sem login as tabelas e sequencias.
-- O link publico de matricula continuara funcionando por meio dos RPCs abaixo.
-- ---------------------------------------------------------------------------

-- Remover grants antigos e reconstruir somente os privilegios necessarios.
-- Isso tambem retira TRUNCATE, REFERENCES e TRIGGER de authenticated;
-- essas operacoes nao sao limitadas por politicas RLS.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- O front-end autenticado continua usando a Data API; as RLS abaixo limitam
-- as linhas e operacoes que cada perfil pode utilizar.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Limpar politicas antigas nas tabelas publicas do IACRA e instalar primeiro
-- a regra geral de Super Admin. Em seguida, regras especificas de Admin e
-- Professor serao adicionadas.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_table text;
  v_policy record;
  v_tables text[] := ARRAY[
    'academic_calendar',
    'affiliate_closing_items',
    'affiliate_commission_rules',
    'affiliate_monthly_closings',
    'affiliate_referrals',
    'affiliates',
    'choir_attendance_records',
    'choir_collaborators',
    'choir_registrations',
    'choir_rehearsals',
    'choir_voice_types',
    'class_google_events',
    'class_students',
    'classes',
    'competence_billings',
    'credits',
    'enrollments',
    'financial_discount_rules',
    'financial_plans',
    'groups',
    'profiles',
    'prospects',
    'students',
    'teacher_choir_payments',
    'teacher_google_accounts',
    'teacher_pix_keys',
    'teachers',
    'transactions'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    FOR v_policy IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_table
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', v_policy.policyname, v_table);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format(
      'CREATE POLICY iacra_super_admin_all ON public.%I
       FOR ALL TO authenticated
       USING (app_private.iacra_actor_role() = ''super_admin'')
       WITH CHECK (app_private.iacra_actor_role() = ''super_admin'')',
      v_table
    );
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Admin: acesso integral aos modulos administrativos ja existentes no IACRA.
-- Financeiro transacional e gerenciamento de perfis continuam exclusivos do
-- Super Admin. Planos/regras de desconto ficam disponiveis em leitura para que
-- a tela de matriculas calcule e apresente corretamente os planos.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'academic_calendar',
    'affiliate_closing_items',
    'affiliate_commission_rules',
    'affiliate_monthly_closings',
    'affiliate_referrals',
    'affiliates',
    'choir_attendance_records',
    'choir_collaborators',
    'choir_registrations',
    'choir_rehearsals',
    'choir_voice_types',
    'class_google_events',
    'class_students',
    'classes',
    'competence_billings',
    'credits',
    'enrollments',
    'groups',
    'prospects',
    'teacher_choir_payments',
    'teacher_google_accounts',
    'teacher_pix_keys',
    'teachers',
    'students'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format(
      'CREATE POLICY iacra_admin_all ON public.%I
       FOR ALL TO authenticated
       USING (app_private.iacra_actor_role() = ''admin'')
       WITH CHECK (app_private.iacra_actor_role() = ''admin'')',
      v_table
    );
  END LOOP;
END;
$$;

-- O Dashboard de Admin usa os dados consolidados do extrato, mas o menu
-- Pagamentos/Financeiro continua exclusivo do Super Admin. Por isso o Admin
-- recebe leitura, sem permissao de alteracao, em transactions.
CREATE POLICY iacra_admin_read_transactions
ON public.transactions
FOR SELECT TO authenticated
USING (app_private.iacra_actor_role() = 'admin');

-- Respeitar negativas explicitas do catalogo de permissoes sem substituir
-- as demais regras dos tres perfis.
CREATE POLICY iacra_admin_deny_classes_create
ON public.classes AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (
  app_private.iacra_actor_role() = 'super_admin'
  OR (
    NOT app_private.iacra_actor_explicitly_denied('classes.create')
    AND NOT app_private.iacra_actor_explicitly_denied('agenda.create')
  )
);

CREATE POLICY iacra_admin_deny_students_create
ON public.students AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (
  app_private.iacra_actor_role() = 'super_admin'
  OR NOT app_private.iacra_actor_explicitly_denied('students.create')
);

CREATE POLICY iacra_admin_deny_teachers_create
ON public.teachers AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (
  app_private.iacra_actor_role() = 'super_admin'
  OR NOT app_private.iacra_actor_explicitly_denied('teachers.create')
);

CREATE POLICY iacra_admin_deny_choir_create
ON public.choir_registrations AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (
  app_private.iacra_actor_role() = 'super_admin'
  OR NOT app_private.iacra_actor_explicitly_denied('coral.create')
);

CREATE POLICY iacra_admin_read_financial_plans
ON public.financial_plans
FOR SELECT TO authenticated
USING (app_private.iacra_actor_role() = 'admin');

CREATE POLICY iacra_admin_read_discount_rules
ON public.financial_discount_rules
FOR SELECT TO authenticated
USING (app_private.iacra_actor_role() = 'admin');

-- Admin e Professor podem consultar apenas o proprio perfil.
-- Somente Super Admin tem permissao de listar/editar outros perfis.
CREATE POLICY iacra_user_read_own_profile
ON public.profiles
FOR SELECT TO authenticated
USING (
  id = (SELECT auth.uid())::text
  OR lower(email) = lower((SELECT auth.jwt() ->> 'email'))
);

-- ---------------------------------------------------------------------------
-- 5. Professor: leitura apenas dos proprios alunos, turmas, matriculas, aulas
-- e dados de calendario associados. Nenhuma permissao de escrita generica e
-- concedida ao Professor nessas tabelas.
-- ---------------------------------------------------------------------------

CREATE POLICY iacra_teacher_read_own_students
ON public.students
FOR SELECT TO authenticated
USING (app_private.iacra_teacher_can_access_student(id::text));

CREATE POLICY iacra_teacher_read_own_teacher_record
ON public.teachers
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND id::text = app_private.iacra_actor_teacher_id()
);

CREATE POLICY iacra_teacher_read_own_groups
ON public.groups
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id = app_private.iacra_actor_teacher_id()
);

CREATE POLICY iacra_teacher_read_own_enrollments
ON public.enrollments
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND (
    teacher_id = app_private.iacra_actor_teacher_id()
    OR EXISTS (
      SELECT 1
      FROM public.groups AS g
      WHERE g.id = enrollments.group_id
        AND g.teacher_id = app_private.iacra_actor_teacher_id()
    )
  )
);

CREATE POLICY iacra_teacher_read_own_classes
ON public.classes
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id = app_private.iacra_actor_teacher_id()
);

CREATE POLICY iacra_teacher_read_own_class_students
ON public.class_students
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND EXISTS (
    SELECT 1
    FROM public.classes AS c
    WHERE c.id = class_students.class_id
      AND c.teacher_id = app_private.iacra_actor_teacher_id()
  )
);

CREATE POLICY iacra_teacher_read_own_credits
ON public.credits
FOR SELECT TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id::text = app_private.iacra_actor_teacher_id()
);

-- Google Calendar: manter o funcionamento da integracao individual do professor.
CREATE POLICY iacra_teacher_own_google_events
ON public.class_google_events
FOR ALL TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id::text = app_private.iacra_actor_teacher_id()
)
WITH CHECK (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id::text = app_private.iacra_actor_teacher_id()
);

CREATE POLICY iacra_teacher_own_google_account
ON public.teacher_google_accounts
FOR ALL TO authenticated
USING (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id::text = app_private.iacra_actor_teacher_id()
)
WITH CHECK (
  app_private.iacra_actor_role() = 'teacher'
  AND teacher_id::text = app_private.iacra_actor_teacher_id()
);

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
-- 7. Funcoes publicas: apenas as tres operacoes controladas do link de matricula
-- permanecem executaveis sem login. A antiga RPC de senha e funcoes de trigger
-- nao devem ser chamadas diretamente pela API.
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.admin_reset_user_password(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.eavra_dev_get_enrollment_offer(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.eavra_dev_submit_enrollment(text, jsonb, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.eavra_dev_track_enrollment_open(text) TO anon, authenticated;

-- O gatilho de criacao de usuario segue funcionando, mas com search_path fixo.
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

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Remover o campo que armazenava senhas temporarias em texto simples.
-- A senha real e o hash do Supabase Auth nao sao alterados por esta operacao.
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles DROP COLUMN IF EXISTS temp_password;

COMMIT;
