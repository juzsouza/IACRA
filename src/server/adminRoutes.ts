import { Router } from 'express';
import { createClient } from '@supabase/supabase-js';
import {
  getTeacherPixKey,
  getAllTeacherPixKeys,
  setTeacherPixKey,
  deleteTeacherPixKey,
  TeacherPixStorageNotReadyError,
} from './teacherPixService.js';

export const adminRouter = Router();

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();

// POST /api/admin/create-or-resolve-user
// Garante que public.profiles.id seja rigorosamente idêntico ao auth.users.id
adminRouter.post('/create-or-resolve-user', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Token de autenticação não fornecido.' });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const { email, password, role, teacher_id } = req.body;

    if (!email || !role) {
      return res.status(400).json({ success: false, error: 'E-mail e role são obrigatórios.' });
    }
    if (!['super_admin', 'admin', 'teacher'].includes(role)) {
      return res.status(400).json({ success: false, error: 'Nível de acesso inválido.' });
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Validar solicitante via JWT
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user: callerUser }, error: callerErr } = await userClient.auth.getUser();
    if (callerErr || !callerUser) {
      return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
    }

    // 2. Validar que solicitante é super_admin
    const { data: callerProfile, error: profileErr } = await userClient
      .from('profiles')
      .select('role,access_status')
      .eq('id', callerUser.id)
      .maybeSingle();

    if (profileErr || !callerProfile || callerProfile.role !== 'super_admin' ||
        (callerProfile.access_status && callerProfile.access_status !== 'active')) {
      return res.status(403).json({
        success: false,
        error: 'Permissão negada. Apenas um Super Admin com acesso ativo pode criar ou sincronizar usuários.'
      });
    }

    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return res.status(503).json({
        success: false,
        error: 'Chave administrativa não configurada no servidor.'
      });
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // 3. Buscar se o usuário já existe no Supabase Auth
    let authUserId: string | null = null;
    const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers();
    if (!listErr && listData?.users) {
      const existing = listData.users.find((u: any) => u.email?.toLowerCase().trim() === cleanEmail);
      if (existing) {
        authUserId = existing.id;
      }
    }

    // 4. Se não existir no Auth e houver senha, criar conta oficial no Supabase Auth
    if (!authUserId) {
      if (!password || password.length < 6) {
        return res.status(400).json({
          success: false,
          error: 'Para criar um novo usuário no Supabase Auth é necessário fornecer uma senha de no mínimo 6 dígitos.'
        });
      }

      const { data: createdAuth, error: createAuthErr } = await adminClient.auth.admin.createUser({
        email: cleanEmail,
        password: password,
        email_confirm: true,
      });

      if (createAuthErr || !createdAuth?.user) {
        return res.status(500).json({
          success: false,
          error: `Falha ao criar usuário no Supabase Auth: ${createAuthErr?.message || 'Erro desconhecido'}`
        });
      }

      authUserId = createdAuth.user.id;
    }

    // 5. Garantir que public.profiles receba EXATAMENTE o authUserId como chave primária
    const profilePayload = {
      id: authUserId,
      email: cleanEmail,
      role: role,
      teacher_id: role === 'teacher' && teacher_id ? teacher_id : null,
      access_status: 'active',
      created_at: new Date().toISOString()
    };

    const { data: savedProfile, error: profileErr } = await adminClient
      .from('profiles')
      .upsert([profilePayload])
      .select('id,email,role,teacher_id,access_status,created_at')
      .single();

    if (profileErr) {
      return res.status(500).json({
        success: false,
        error: `Falha ao salvar perfil sincronizado em public.profiles: ${profileErr.message}`
      });
    }

    return res.json({
      success: true,
      authUserId,
      profile: savedProfile,
      message: 'Usuário sincronizado com sucesso: profiles.id é rigorosamente igual a auth.users.id.'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Erro interno do servidor.' });
  }

});

// POST /api/admin/reset-user-password
// Altera a senha exclusivamente pela Auth Admin API; nunca grava a senha em public.profiles.
adminRouter.post('/reset-user-password', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Token de autenticação não fornecido.' });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const { target_user_id, new_password } = req.body || {};

    if (typeof target_user_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(target_user_id)) {
      return res.status(400).json({ success: false, error: 'Identificação do usuário inválida.' });
    }
    if (typeof new_password !== 'string' || new_password.length < 6 || new_password.length > 128) {
      return res.status(400).json({ success: false, error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
    }

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user: callerUser }, error: callerErr } = await userClient.auth.getUser();
    if (callerErr || !callerUser) {
      return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
    }

    const { data: callerProfile, error: profileErr } = await userClient
      .from('profiles')
      .select('role,access_status')
      .eq('id', callerUser.id)
      .maybeSingle();

    if (profileErr || !callerProfile || callerProfile.role !== 'super_admin' ||
        (callerProfile.access_status && callerProfile.access_status !== 'active')) {
      return res.status(403).json({
        success: false,
        error: 'Permissão negada. Apenas um Super Admin com acesso ativo pode redefinir senhas.'
      });
    }

    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return res.status(503).json({
        success: false,
        error: 'Chave administrativa não configurada no servidor.'
      });
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: targetUser, error: targetErr } = await adminClient.auth.admin.getUserById(target_user_id);
    if (targetErr || !targetUser?.user) {
      return res.status(404).json({ success: false, error: 'Usuário não encontrado no Supabase Auth.' });
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(target_user_id, {
      password: new_password,
    });
    if (updateErr) {
      return res.status(400).json({ success: false, error: 'O Supabase não conseguiu atualizar a senha. Verifique os requisitos da senha.' });
    }

    return res.json({
      success: true,
      message: 'Senha alterada com sucesso. Por segurança, ela não foi salva no cadastro.'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Erro interno ao redefinir senha.' });
  }
});

// POST /api/admin/toggle-user-access
adminRouter.post('/toggle-user-access', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Token de autenticação não fornecido.' });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const { target_user_id, target_access_status } = req.body;

    if (!target_user_id || !target_access_status) {
      return res.status(400).json({ success: false, error: 'target_user_id e target_access_status são obrigatórios.' });
    }

    if (target_access_status !== 'active' && target_access_status !== 'blocked') {
      return res.status(400).json({ success: false, error: 'Status deve ser "active" ou "blocked".' });
    }

    // Criar cliente autenticado com o JWT do solicitante
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
    }

    // Validar se o solicitante possui role super_admin
    const { data: callerProfile, error: profErr } = await userClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profErr || !callerProfile || callerProfile.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: 'Permissão negada. Apenas Super Administradores podem alterar o status de acesso de usuários.'
      });
    }

    // Impedir auto-bloqueio
    if (user.id === target_user_id && target_access_status === 'blocked') {
      return res.status(400).json({
        success: false,
        error: 'Operação não permitida: você não pode bloquear seu próprio acesso de Super Administrador.'
      });
    }

    // 1. Execução direta via Supabase Auth Admin API (Mecanismo Oficial Server-Side)
    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return res.status(503).json({
        success: false,
        error: 'Chave SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Utilize a Supabase Edge Function ou configure a chave secreta de serviço nas variáveis de ambiente do backend.',
      });
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // Validar se o usuário existe no Auth do Supabase
    const { data: targetAuthUser, error: getAuthErr } = await adminClient.auth.admin.getUserById(target_user_id);
    if (getAuthErr || !targetAuthUser?.user) {
      return res.status(404).json({
        success: false,
        error: `Usuário não encontrado no Supabase Auth: ${getAuthErr?.message || 'ID inexistente'}`
      });
    }

    // Atualizar Supabase Auth com ban_duration
    const isBlocking = target_access_status === 'blocked';
    const banDuration = isBlocking ? '876000h' : 'none';

    const { data: updatedAuthUser, error: authErr } = await adminClient.auth.admin.updateUserById(target_user_id, {
      ban_duration: banDuration,
    });

    if (authErr || !updatedAuthUser?.user) {
      return res.status(500).json({
        success: false,
        error: `Falha ao sincronizar estado no Supabase Auth via Admin API: ${authErr?.message || 'Erro desconhecido'}`
      });
    }

    // Atualizar profiles.access_status SOMENTE APÓS confirmação de sucesso no Auth
    const { error: profileUpdateErr } = await adminClient
      .from('profiles')
      .update({ access_status: target_access_status })
      .eq('id', target_user_id);

    if (profileUpdateErr) {
      // Reverter alteração no Auth para manter consistência absoluta
      const rollbackBanDuration = isBlocking ? 'none' : '876000h';
      await adminClient.auth.admin.updateUserById(target_user_id, { ban_duration: rollbackBanDuration });

      return res.status(500).json({
        success: false,
        error: `Falha ao atualizar public.profiles: ${profileUpdateErr.message}. Ação revertida no Supabase Auth por consistência.`
      });
    }

    return res.json({
      success: true,
      message: isBlocking
        ? 'Usuário bloqueado com sucesso no Supabase Auth e no perfil.'
        : 'Acesso do usuário liberado com sucesso no Supabase Auth e no perfil.',
      access_status: target_access_status,
      banned: isBlocking,
      user_id: target_user_id,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Erro interno do servidor.' });
  }
});

/**
 * Helper para validar autenticação e permissões administrativas (super_admin ou admin)
 */
async function checkAdminPixAuthorization(req: any): Promise<{
  authorized: boolean;
  statusCode: number;
  error?: string;
  user?: any;
  profile?: any;
}> {
  const authHeader = req.headers?.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return {
      authorized: false,
      statusCode: 401,
      error: 'Token de autenticação não fornecido.',
    };
  }

  const token = authHeader.replace('Bearer ', '').trim();
  if (!token) {
    return {
      authorized: false,
      statusCode: 401,
      error: 'Token de autenticação não fornecido.',
    };
  }

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser();
  if (userErr || !user) {
    return {
      authorized: false,
      statusCode: 401,
      error: 'Sessão inválida ou expirada.',
    };
  }

  const { data: callerProfile, error: profErr } = await userClient
    .from('profiles')
    .select('id, role, teacher_id')
    .eq('id', user.id)
    .maybeSingle();

  if (
    profErr ||
    !callerProfile ||
    !['super_admin', 'admin'].includes(callerProfile.role)
  ) {
    return {
      authorized: false,
      statusCode: 403,
      error: 'Permissão negada. Apenas administradores podem gerenciar chaves Pix de professores.',
    };
  }

  return { authorized: true, statusCode: 200, user, profile: callerProfile };
}

// GET /api/admin/teachers/pix-keys
// Lista todas as chaves Pix dos professores (restrito a super_admin e admin)
adminRouter.get('/teachers/pix-keys', async (req, res) => {
  try {
    const authCheck = await checkAdminPixAuthorization(req);
    if (!authCheck.authorized) {
      return res.status(authCheck.statusCode).json({
        success: false,
        error: authCheck.error,
      });
    }

    const pixKeys = await getAllTeacherPixKeys();
    return res.json({
      success: true,
      pixKeys,
    });
  } catch (err: any) {
    const statusCode = err?.statusCode || (err instanceof TeacherPixStorageNotReadyError ? 503 : 500);
    return res.status(statusCode).json({
      success: false,
      code: err?.code || (err instanceof TeacherPixStorageNotReadyError ? 'STORAGE_NOT_READY' : undefined),
      error: err?.message || 'Erro ao consultar chaves Pix dos professores.',
    });
  }
});

// GET /api/admin/teachers/:teacherId/pix-key
// Consulta a chave Pix de um professor específico (restrito a super_admin e admin)
adminRouter.get('/teachers/:teacherId/pix-key', async (req, res) => {
  try {
    const authCheck = await checkAdminPixAuthorization(req);
    if (!authCheck.authorized) {
      return res.status(authCheck.statusCode).json({
        success: false,
        error: authCheck.error,
      });
    }

    const { teacherId } = req.params;
    if (!teacherId) {
      return res.status(400).json({ success: false, error: 'teacherId é obrigatório.' });
    }

    const pixKey = await getTeacherPixKey(teacherId);
    return res.json({
      success: true,
      teacherId,
      pix_key: pixKey,
    });
  } catch (err: any) {
    const statusCode = err?.statusCode || (err instanceof TeacherPixStorageNotReadyError ? 503 : 500);
    return res.status(statusCode).json({
      success: false,
      code: err?.code || (err instanceof TeacherPixStorageNotReadyError ? 'STORAGE_NOT_READY' : undefined),
      error: err?.message || 'Erro ao consultar chave Pix do professor.',
    });
  }
});

// PUT /api/admin/teachers/:teacherId/pix-key
// Cadastra ou atualiza a chave Pix de um professor (restrito a super_admin e admin)
adminRouter.put('/teachers/:teacherId/pix-key', async (req, res) => {
  try {
    const authCheck = await checkAdminPixAuthorization(req);
    if (!authCheck.authorized) {
      return res.status(authCheck.statusCode).json({
        success: false,
        error: authCheck.error,
      });
    }

    const { teacherId } = req.params;
    if (!teacherId) {
      return res.status(400).json({ success: false, error: 'teacherId é obrigatório.' });
    }

    const { pix_key } = req.body;
    // pix_key pode ser string (com zeros à esquerda, símbolos) ou null/undefined se vazio
    const cleanPixKey = typeof pix_key === 'string' ? pix_key.trim() : null;

    await setTeacherPixKey(teacherId, cleanPixKey);

    return res.json({
      success: true,
      teacherId,
      pix_key: cleanPixKey,
      message: cleanPixKey ? 'Chave Pix salva com sucesso.' : 'Chave Pix removida.',
    });
  } catch (err: any) {
    const statusCode = err?.statusCode || (err instanceof TeacherPixStorageNotReadyError ? 503 : 500);
    return res.status(statusCode).json({
      success: false,
      code: err?.code || (err instanceof TeacherPixStorageNotReadyError ? 'STORAGE_NOT_READY' : undefined),
      error: err?.message || 'Erro ao atualizar chave Pix do professor.',
    });
  }
});

// DELETE /api/admin/teachers/:teacherId/pix-key
// Remove a chave Pix de um professor (restrito a super_admin e admin)
adminRouter.delete('/teachers/:teacherId/pix-key', async (req, res) => {
  try {
    const authCheck = await checkAdminPixAuthorization(req);
    if (!authCheck.authorized) {
      return res.status(authCheck.statusCode).json({
        success: false,
        error: authCheck.error,
      });
    }

    const { teacherId } = req.params;
    if (!teacherId) {
      return res.status(400).json({ success: false, error: 'teacherId é obrigatório.' });
    }

    await deleteTeacherPixKey(teacherId);

    return res.json({
      success: true,
      teacherId,
      message: 'Chave Pix removida com sucesso.',
    });
  } catch (err: any) {
    const statusCode = err?.statusCode || (err instanceof TeacherPixStorageNotReadyError ? 503 : 500);
    return res.status(statusCode).json({
      success: false,
      code: err?.code || (err instanceof TeacherPixStorageNotReadyError ? 'STORAGE_NOT_READY' : undefined),
      error: err?.message || 'Erro ao remover chave Pix do professor.',
    });
  }
});

