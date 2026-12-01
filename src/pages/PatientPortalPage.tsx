import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CalendarCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { apiFetch, ApiError, getMemoryAuthToken } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSite } from '../context/SiteContext';

interface PatientDashboardData {
  profile: {
    email: string;
    cpf: string | null;
    mfa_enabled: number;
    full_name: string | null;
    phone: string | null;
    birth_date: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
  } | null;
  patient: { id: string; identity_validated: number } | null;
  dependents: Array<{ id: string; relationship: string; validated_at: string | null; full_name: string }>;
  appointments: Array<{
    id: string;
    protocol_code: string;
    attendance_type: string;
    exam_or_specialty: string;
    doctor_name: string | null;
    preferred_date: string;
    preferred_time: string;
    status: string;
  }>;
  examOrders: Array<{
    id: string;
    protocol_number: string;
    exam_name: string;
    requested_at: string;
    estimated_delivery_at: string | null;
    order_status: string;
    result_id: string | null;
    result_status: string | null;
    released_at: string | null;
    document_id: string | null;
    original_filename: string | null;
    patient_name: string;
  }>;
  notifications: Array<{ id: string; title: string; body: string; is_read: number; created_at: string }>;
  lgpdRequests: Array<{ id: string; protocol_code: string; request_type: string; status: string; created_at: string }>;
  resultsMode: 'external' | 'internal';
  clinicalModuleEnabled?: boolean;
}

interface SessionRecord {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  last_active_at: string;
  expires_at: string;
}

export function PatientPortalPage() {
  const { user, loading: authLoading, setSessionUser, refreshUser, logout } = useAuth();
  const { siteData } = useSite();
  const s = siteData?.settings;

  const [authTab, setAuthTab] = useState<'login' | 'register' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaPending, setMfaPending] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regBirth, setRegBirth] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regPrivacy, setRegPrivacy] = useState(false);

  // Forgot/Reset password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');

  // Portal dashboard state
  const [tab, setTab] = useState<'overview' | 'results' | 'appointments' | 'profile' | 'security' | 'lgpd'>('overview');
  const [dash, setDash] = useState<PatientDashboardData | null>(null);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [loadingDash, setLoadingDash] = useState(false);
  const [portalFeedback, setPortalFeedback] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  // Profile form
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profBirth, setProfBirth] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profCity, setProfCity] = useState('');
  const [profState, setProfState] = useState('');
  const [profPostal, setProfPostal] = useState('');

  // Security actions
  const [mfaSetupData, setMfaSetupData] = useState<{ mfaSecret: string; otpAuthUri: string } | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState('');
  const [disableMfaPassword, setDisableMfaPassword] = useState('');
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    try {
      const [d, sess] = await Promise.all([
        apiFetch<PatientDashboardData>('/api/patient/dashboard'),
        apiFetch<{ currentSessionId: string; sessions: SessionRecord[] }>('/api/auth/sessions'),
      ]);
      setDash(d);
      setSessions(sess.sessions || []);
      setCurrentSessionId(sess.currentSessionId || '');
      if (d.profile) {
        setProfName(d.profile.full_name || '');
        setProfPhone(d.profile.phone || '');
        setProfBirth(d.profile.birth_date || '');
        setProfAddress(d.profile.address || '');
        setProfCity(d.profile.city || '');
        setProfState(d.profile.state || '');
        setProfPostal(d.profile.postal_code || '');
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (user && (!user.mfaEnabled || user.mfaVerified)) {
      loadDashboard();
    }
  }, [user, loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setSubmittingAuth(true);
    try {
      const res = await apiFetch<{
        token: string;
        mfaRequired: boolean;
        user: NonNullable<typeof user>;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setSessionUser(res.user, res.token);
      if (res.mfaRequired && !res.user.mfaVerified) {
        setMfaPending(true);
      }
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Erro ao entrar.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: mfaCode }),
      });
      setMfaPending(false);
      await refreshUser();
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Código MFA inválido.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const res = await apiFetch<{ token: string; user: NonNullable<typeof user> }>('/api/auth/patient/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          phone: regPhone,
          cpf: regCpf || undefined,
          birthDate: regBirth || undefined,
          password: regPass,
          privacyAccepted: regPrivacy,
        }),
      });
      setSessionUser(res.user, res.token);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Não foi possível concluir o cadastro.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    try {
      const res = await apiFetch<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setAuthInfo(
        res.devResetToken
          ? `${res.message} (Ambiente de desenvolvimento — token temporário: ${res.devResetToken})`
          : res.message,
      );
      if (res.devResetToken) setResetToken(res.devResetToken);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Erro ao solicitar redefinição.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword: newResetPassword }),
      });
      setAuthInfo(res.message);
      setAuthTab('login');
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Erro ao redefinir senha.');
    }
  };

  const handleCancelAppointment = async (id: string) => {
    setPortalError(null);
    setPortalFeedback(null);
    try {
      await apiFetch(`/api/patient/appointments/${id}/cancel`, { method: 'POST' });
      setConfirmCancelId(null);
      setPortalFeedback('Agendamento cancelado com sucesso.');
      await loadDashboard();
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Erro ao cancelar agendamento.');
    }
  };

  const handleDownloadResult = async (documentId: string, filename: string) => {
    setPortalError(null);
    try {
      const tokenRes = await apiFetch<{ downloadUrl: string }>(`/api/patient/results/${documentId}/download-token`, {
        method: 'POST',
      });
      const bearer = getMemoryAuthToken();
      const fileResp = await fetch(tokenRes.downloadUrl, {
        credentials: 'include',
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
      });
      if (!fileResp.ok) {
        const errData = await fileResp.json().catch(() => ({}));
        throw new Error(String(errData.error || 'Falha ao baixar o laudo.'));
      }
      const blob = await fileResp.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename || 'laudo-prontanalises.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Erro ao baixar laudo.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError(null);
    setPortalFeedback(null);
    try {
      await apiFetch('/api/patient/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: profName,
          phone: profPhone,
          birthDate: profBirth,
          address: profAddress,
          city: profCity,
          state: profState,
          postalCode: profPostal,
        }),
      });
      setPortalFeedback('Dados cadastrais atualizados.');
      await loadDashboard();
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Erro ao salvar perfil.');
    }
  };

  const handleStartMfa = async () => {
    setPortalError(null);
    try {
      const res = await apiFetch<{ mfaSecret: string; otpAuthUri: string }>('/api/auth/mfa/enroll', { method: 'POST' });
      setMfaSetupData(res);
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Erro ao iniciar MFA.');
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError(null);
    try {
      await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: mfaSetupCode }),
      });
      setMfaSetupData(null);
      setMfaSetupCode('');
      setPortalFeedback('Autenticação multifator (TOTP) ativada.');
      await refreshUser();
      await loadDashboard();
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Código inválido.');
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError(null);
    try {
      await apiFetch('/api/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disableMfaPassword }),
      });
      setDisableMfaPassword('');
      setPortalFeedback('MFA desativado.');
      await refreshUser();
      await loadDashboard();
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Erro ao desativar MFA.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError(null);
    setPortalFeedback(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPass, newPassword: nextPass }),
      });
      setCurPass('');
      setNextPass('');
      setPortalFeedback('Senha alterada e demais sessões encerradas.');
      await loadDashboard();
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Erro ao alterar senha.');
    }
  };

  const handleRevokeSession = async (id: string) => {
    await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    await loadDashboard();
  };

  const handleMarkRead = async (id: string) => {
    await apiFetch(`/api/patient/notifications/${id}/read`, { method: 'POST' });
    await loadDashboard();
  };

  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-20">
        <div className="h-64 bg-slate-200/70 rounded-2xl animate-pulse" />
      </div>
    );
  }

  // Unauthenticated or MFA pending screen
  if (!user || (user.mfaEnabled && !user.mfaVerified) || mfaPending) {
    return (
      <div className="bg-[#F8FAFC] py-14">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8">
            <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">Área Exclusiva</p>
            <h1 className="text-3xl font-bold text-[#0C171A]">Portal do Paciente</h1>
            <p className="text-sm text-[#666B68] mt-2">
              Acompanhe seus agendamentos, atualize seus dados e consulte seus exames com proteção individual.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
            {mfaPending || (user && user.mfaEnabled && !user.mfaVerified) ? (
              <form onSubmit={handleMfaVerify} className="space-y-4">
                <h2 className="text-xl font-bold text-[#0C171A]">Verificação em duas etapas (MFA)</h2>
                <p className="text-sm text-[#666B68]">
                  Informe o código de 6 dígitos do seu aplicativo autenticador para concluir o acesso.
                </p>
                {authError ? (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{authError}</div>
                ) : null}
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="000000"
                  className="w-full px-4 py-3 border border-slate-300 rounded-lg text-center text-lg font-mono tracking-widest"
                />
                <button
                  type="submit"
                  disabled={submittingAuth}
                  className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold"
                >
                  Confirmar código
                </button>
              </form>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 p-1 bg-[#F2F7F5] rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setAuthError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      authTab === 'login' ? 'bg-white text-[#26256C] shadow-sm' : 'text-[#666B68]'
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setAuthError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      authTab === 'register' ? 'bg-white text-[#26256C] shadow-sm' : 'text-[#666B68]'
                    }`}
                  >
                    Primeiro acesso
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('reset');
                      setAuthError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      authTab === 'reset' ? 'bg-white text-[#26256C] shadow-sm' : 'text-[#666B68]'
                    }`}
                  >
                    Esqueci a senha
                  </button>
                </div>

                {authError ? (
                  <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                    {authError}
                  </div>
                ) : null}
                {authInfo ? (
                  <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 break-all">
                    {authInfo}
                  </div>
                ) : null}

                {authTab === 'login' ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#0C171A] mb-1">E-mail ou CPF</label>
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="seu@email.com ou CPF"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#0C171A] mb-1">Senha</label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submittingAuth}
                      className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold transition-colors"
                    >
                      {submittingAuth ? 'Verificando...' : 'Entrar no Portal do Paciente'}
                    </button>
                  </form>
                ) : null}

                {authTab === 'register' ? (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#0C171A] mb-1">Nome completo</label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-semibold text-[#0C171A] mb-1">E-mail</label>
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-[#0C171A] mb-1">Telefone / WhatsApp</label>
                        <input
                          type="tel"
                          required
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-[#0C171A] mb-1">CPF (opcional)</label>
                        <input
                          type="text"
                          value={regCpf}
                          onChange={(e) => setRegCpf(e.target.value)}
                          placeholder="Somente números"
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-[#0C171A] mb-1">Data de nascimento</label>
                        <input
                          type="date"
                          value={regBirth}
                          onChange={(e) => setRegBirth(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#0C171A] mb-1">Senha de acesso</label>
                      <input
                        type="password"
                        required
                        minLength={10}
                        value={regPass}
                        onChange={(e) => setRegPass(e.target.value)}
                        placeholder="Mín. 10 caracteres, maiúscula, minúscula, número e símbolo"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <label className="flex items-start gap-2 text-xs text-[#666B68] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regPrivacy}
                        onChange={(e) => setRegPrivacy(e.target.checked)}
                        className="mt-0.5 accent-[#26256C]"
                      />
                      <span>
                        Li e aceito a{' '}
                        <Link to="/privacidade" className="text-[#26256C] underline">
                          Política de Privacidade
                        </Link>{' '}
                        para criação do meu acesso ao Portal do Paciente.
                      </span>
                    </label>
                    <button
                      type="submit"
                      disabled={submittingAuth}
                      className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold"
                    >
                      {submittingAuth ? 'Cadastrando...' : 'Criar conta de paciente'}
                    </button>
                  </form>
                ) : null}

                {authTab === 'reset' ? (
                  <div className="space-y-6">
                    <form onSubmit={handleForgotPassword} className="space-y-3">
                      <h3 className="text-sm font-bold text-[#0C171A]">1. Solicitar token temporário</h3>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="E-mail cadastrado"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-bold"
                      >
                        Enviar instruções
                      </button>
                    </form>

                    <form onSubmit={handleResetPassword} className="space-y-3 pt-4 border-t border-slate-200">
                      <h3 className="text-sm font-bold text-[#0C171A]">2. Definir nova senha</h3>
                      <input
                        type="text"
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder="Token recebido"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                      <input
                        type="password"
                        required
                        minLength={10}
                        value={newResetPassword}
                        onChange={(e) => setNewResetPassword(e.target.value)}
                        placeholder="Nova senha forte (mín. 10 caracteres)"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2.5 rounded-lg bg-[#0C171A] text-white text-xs font-bold"
                      >
                        Redefinir senha
                      </button>
                    </form>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = dash?.notifications.filter((n) => n.is_read === 0).length || 0;

  return (
    <div className="bg-[#F8FAFC] py-10">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-6">
        {/* Top Greeting Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider">Portal do Paciente</p>
            <h1 className="text-2xl font-bold text-[#0C171A] mt-0.5">
              Olá, {dash?.profile?.full_name || user.fullName}
            </h1>
            <p className="text-xs text-[#666B68] mt-1">
              {dash?.patient?.identity_validated
                ? 'Identidade cadastral validada pela recepção da Prontanálises'
                : 'Cadastro ativo · validação presencial concluída na primeira coleta'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/agendar"
              className="px-4 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <CalendarCheck className="w-4 h-4" />
              Novo agendamento
            </Link>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#0C171A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
        </div>

        {portalFeedback ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{portalFeedback}</span>
          </div>
        ) : null}
        {portalError ? (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {portalError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Sidebar Menu */}
          <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-3 space-y-1">
            {[
              { id: 'overview', label: `Visão geral${unreadCount ? ` (${unreadCount})` : ''}`, icon: Bell },
              { id: 'results', label: 'Meus resultados', icon: FileCheck2 },
              { id: 'appointments', label: 'Meus agendamentos', icon: CalendarCheck },
              { id: 'profile', label: 'Meus dados cadastrais', icon: User },
              { id: 'security', label: 'Segurança e sessões', icon: KeyRound },
              { id: 'lgpd', label: 'Solicitações LGPD', icon: Shield },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-colors text-left ${
                    tab === item.id
                      ? 'bg-[#26256C] text-white'
                      : 'text-[#0C171A] hover:bg-[#F2F7F5]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Tab Panel */}
          <div className="lg:col-span-9 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
            {loadingDash && !dash ? (
              <div className="h-48 bg-slate-100 rounded-xl animate-pulse" />
            ) : null}

            {tab === 'overview' && dash ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-5 rounded-xl bg-[#F2F7F5] border border-slate-200">
                    <p className="text-xs text-[#666B68]">Agendamentos registrados</p>
                    <p className="text-2xl font-bold text-[#26256C] mt-1 tabular-nums">{dash.appointments.length}</p>
                  </div>
                  <div className="p-5 rounded-xl bg-[#F2F7F5] border border-slate-200">
                    <p className="text-xs text-[#666B68]">Pedidos de exames</p>
                    <p className="text-2xl font-bold text-[#26256C] mt-1 tabular-nums">{dash.examOrders.length}</p>
                  </div>
                  <div className="p-5 rounded-xl bg-[#F2F7F5] border border-slate-200">
                    <p className="text-xs text-[#666B68]">Autenticação em 2 etapas</p>
                    <p className="text-base font-bold text-[#0C171A] mt-2">
                      {dash.profile?.mfa_enabled ? 'Ativada' : 'Opcional (recomendada)'}
                    </p>
                  </div>
                </div>

                <div>
                  <h2 className="text-lg font-bold text-[#0C171A] mb-3">Notificações recentes</h2>
                  {dash.notifications.length === 0 ? (
                    <p className="text-sm text-[#666B68]">Nenhuma notificação até o momento.</p>
                  ) : (
                    <div className="space-y-3">
                      {dash.notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            n.is_read ? 'bg-white border-slate-200' : 'bg-[#F2F7F5] border-[#26256C]/25'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold text-[#0C171A]">{n.title}</p>
                            <p className="text-xs text-[#666B68] mt-1">{n.body}</p>
                          </div>
                          {!n.is_read ? (
                            <button
                              type="button"
                              onClick={() => handleMarkRead(n.id)}
                              className="text-xs font-semibold text-[#26256C] hover:underline shrink-0"
                            >
                              Marcar como lida
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {tab === 'results' && dash ? (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-xl font-bold text-[#0C171A]">Meus Resultados de Exames</h2>
                    <p className="text-xs text-[#666B68] mt-1">
                      {dash.clinicalModuleEnabled && dash.resultsMode === 'internal'
                        ? 'Laudos liberados pelo Responsável Técnico com link temporário de download.'
                        : 'O módulo oficial de entrega de laudos está operando pela Modalidade 1.'}
                    </p>
                  </div>
                  <a
                    href={s?.results_portal_url || 'https://www.laboratorioprontanalises.com.br/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    Portal Oficial <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {!(dash.clinicalModuleEnabled && dash.resultsMode === 'internal') ? (
                  <div className="p-5 rounded-xl bg-[#F2F7F5] border border-slate-200 text-sm text-[#334155] leading-relaxed">
                    <p className="font-bold text-[#0C171A] mb-1">Acesso oficial ativo em laboratorioprontanalises.com.br</p>
                    <p>
                      Por decisão de segurança e validação clínica, utilize o botão acima com o usuário e senha do seu
                      protocolo de coleta para baixar seus laudos laboratoriais.
                    </p>
                  </div>
                ) : null}

                {dash.examOrders.length === 0 ? (
                  <p className="text-sm text-[#666B68]">Nenhum pedido de exame vinculado ao seu cadastro.</p>
                ) : (
                  <div className="space-y-3">
                    {dash.examOrders.map((ord) => {
                      const internalActive = Boolean(dash.clinicalModuleEnabled) && dash.resultsMode === 'internal';
                      const canDownload =
                        internalActive &&
                        ord.document_id &&
                        (ord.result_status === 'Disponível' || ord.result_status === 'Retificado');
                      return (
                        <div
                          key={ord.id}
                          className="border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div>
                            <p className="text-xs font-mono text-[#26256C] font-semibold tabular-nums">
                              {ord.protocol_number} · {ord.patient_name}
                            </p>
                            <h3 className="text-base font-bold text-[#0C171A] mt-0.5">{ord.exam_name}</h3>
                            <p className="text-xs text-[#666B68] mt-1">
                              Status: <strong>{ord.result_status || ord.order_status}</strong>
                            </p>
                          </div>
                          {canDownload ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadResult(ord.document_id!, ord.original_filename || 'laudo.pdf')
                              }
                              className="px-4 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                            >
                              <Download className="w-4 h-4" />
                              Baixar laudo PDF
                            </button>
                          ) : (
                            <span className="text-xs text-[#666B68] inline-flex items-center gap-1">
                              <Lock className="w-3.5 h-3.5" />
                              {internalActive
                                ? 'Aguardando liberação técnica'
                                : 'Consulte no portal oficial'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {tab === 'appointments' && dash ? (
              <div className="space-y-5">
                <h2 className="text-xl font-bold text-[#0C171A]">Meus Agendamentos</h2>
                {dash.appointments.length === 0 ? (
                  <p className="text-sm text-[#666B68]">Você ainda não possui agendamentos registrados com este e-mail.</p>
                ) : (
                  <div className="space-y-3">
                    {dash.appointments.map((a) => (
                      <div
                        key={a.id}
                        className="border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-xs font-mono text-[#26256C] font-semibold tabular-nums">
                            {a.protocol_code}
                          </p>
                          <h3 className="text-base font-bold text-[#0C171A] mt-0.5">{a.exam_or_specialty}</h3>
                          <p className="text-xs text-[#666B68] mt-1 tabular-nums">
                            {a.attendance_type} · {a.preferred_date} às {a.preferred_time}
                            {a.doctor_name ? ` · ${a.doctor_name}` : ''}
                          </p>
                          <p className="text-xs font-semibold text-[#0C171A] mt-1">Situação: {a.status}</p>
                        </div>

                        {a.status !== 'Cancelado' && a.status !== 'Atendimento realizado' ? (
                          confirmCancelId === a.id ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCancelAppointment(a.id)}
                                className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
                              >
                                Confirmar cancelamento
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                              >
                                Voltar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(a.id)}
                              className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold shrink-0"
                            >
                              Cancelar solicitação
                            </button>
                          )
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {tab === 'profile' && dash ? (
              <div className="space-y-8">
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <h2 className="text-xl font-bold text-[#0C171A]">Meus Dados Cadastrais</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">Nome completo</label>
                      <input
                        type="text"
                        required
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">Telefone / WhatsApp</label>
                      <input
                        type="tel"
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">Data de nascimento</label>
                      <input
                        type="date"
                        value={profBirth}
                        onChange={(e) => setProfBirth(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">CEP</label>
                      <input
                        type="text"
                        value={profPostal}
                        onChange={(e) => setProfPostal(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">Endereço</label>
                      <input
                        type="text"
                        value={profAddress}
                        onChange={(e) => setProfAddress(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">Cidade</label>
                      <input
                        type="text"
                        value={profCity}
                        onChange={(e) => setProfCity(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0C171A] mb-1">UF</label>
                      <input
                        type="text"
                        value={profState}
                        onChange={(e) => setProfState(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-xs font-semibold"
                  >
                    Salvar alterações
                  </button>
                </form>

                <div className="pt-6 border-t border-slate-200">
                  <h3 className="text-base font-bold text-[#0C171A] flex items-center gap-2 mb-2">
                    <Users className="w-4 h-4 text-[#26256C]" />
                    Dependentes autorizados
                  </h3>
                  {dash.dependents.length === 0 ? (
                    <p className="text-xs text-[#666B68]">
                      Nenhum dependente vinculado. A vinculação de menores ou responsáveis legais é validada
                      presencialmente pela recepção.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {dash.dependents.map((d) => (
                        <li key={d.id} className="p-3 bg-[#F2F7F5] rounded-lg">
                          <strong>{d.full_name}</strong> · {d.relationship}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}

            {tab === 'security' && dash ? (
              <div className="space-y-8">
                {/* TOTP MFA */}
                <div className="space-y-3">
                  <h2 className="text-xl font-bold text-[#0C171A] flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#26256C]" />
                    Autenticação em duas etapas (TOTP)
                  </h2>
                  {dash.profile?.mfa_enabled ? (
                    <form onSubmit={handleDisableMfa} className="p-4 bg-[#F2F7F5] rounded-xl space-y-3">
                      <p className="text-xs font-semibold text-emerald-800">MFA ativo na sua conta.</p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="password"
                          required
                          value={disableMfaPassword}
                          onChange={(e) => setDisableMfaPassword(e.target.value)}
                          placeholder="Senha atual para desativar"
                          className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg border border-red-300 text-red-700 text-xs font-semibold bg-white"
                        >
                          Desativar MFA
                        </button>
                      </div>
                    </form>
                  ) : mfaSetupData ? (
                    <form onSubmit={handleConfirmMfa} className="p-5 bg-[#F2F7F5] rounded-xl space-y-3">
                      <p className="text-xs text-[#0C171A]">
                        Adicione a chave secreta abaixo no seu aplicativo autenticador (Google Authenticator / Authy) e
                        digite o código de 6 dígitos:
                      </p>
                      <p className="font-mono text-xs bg-white p-3 rounded border border-slate-200 break-all">
                        Chave: <strong>{mfaSetupData.mfaSecret}</strong>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={mfaSetupCode}
                          onChange={(e) => setMfaSetupCode(e.target.value)}
                          placeholder="Código 6 dígitos"
                          className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-mono"
                        />
                        <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold">
                          Confirmar ativação
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={handleStartMfa}
                        className="px-4 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-semibold"
                      >
                        Ativar autenticação em 2 etapas
                      </button>
                    </div>
                  )}
                </div>

                {/* Change Password */}
                <form onSubmit={handleChangePassword} className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="text-base font-bold text-[#0C171A]">Alterar senha</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="password"
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      placeholder="Senha atual"
                      className="px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={nextPass}
                      onChange={(e) => setNextPass(e.target.value)}
                      placeholder="Nova senha forte (mín. 10 caracteres)"
                      className="px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <button type="submit" className="px-4 py-2.5 rounded-lg bg-[#0C171A] text-white text-xs font-semibold">
                    Atualizar senha
                  </button>
                </form>

                {/* Active Sessions */}
                <div className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="text-base font-bold text-[#0C171A]">Sessões ativas</h3>
                  <div className="space-y-2">
                    {sessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#0C171A]">
                            {sess.id === currentSessionId ? 'Sessão atual' : 'Outro dispositivo'} ·{' '}
                            <span className="font-mono">{sess.ip_address || 'IP registrado'}</span>
                          </p>
                          <p className="text-[#666B68] truncate max-w-md">{sess.user_agent || 'Navegador'}</p>
                        </div>
                        {sess.id !== currentSessionId ? (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(sess.id)}
                            className="text-red-700 font-semibold hover:underline shrink-0"
                          >
                            Encerrar sessão
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === 'lgpd' && dash ? (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-[#0C171A]">Minhas Solicitações LGPD</h2>
                    <p className="text-xs text-[#666B68]">Acompanhamento de pedidos realizados com seu e-mail.</p>
                  </div>
                  <Link to="/lgpd" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">
                    Nova solicitação LGPD
                  </Link>
                </div>

                {dash.lgpdRequests.length === 0 ? (
                  <p className="text-sm text-[#666B68]">Nenhuma solicitação LGPD registrada com este e-mail.</p>
                ) : (
                  <div className="space-y-3">
                    {dash.lgpdRequests.map((r) => (
                      <div key={r.id} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-mono font-bold text-[#26256C] tabular-nums">{r.protocol_code}</p>
                          <p className="text-sm font-semibold text-[#0C171A]">{r.request_type}</p>
                        </div>
                        <span className="text-xs font-semibold text-[#0C171A]">{r.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
