import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FlaskConical,
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Plug,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, ApiError, getMemoryAuthToken } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSite } from '../context/SiteContext';
import { SafeImage } from '../components/SafeImage';
import { sanitizeBlogHtml } from './BlogPostPage';

type AdminTab =
  | 'dashboard'
  | 'site'
  | 'pages'
  | 'exams'
  | 'doctors'
  | 'appointments'
  | 'clinical'
  | 'blog'
  | 'media'
  | 'messages'
  | 'users'
  | 'lgpd'
  | 'audit'
  | 'integrations'
  | 'system'
  | 'backups'
  | 'account';

interface BootstrapStatus {
  needsBootstrap: boolean;
  requiresPasscode: boolean;
  bootstrapEnabled?: boolean;
}

export function AdminPage() {
  const { user, loading: authLoading, setSessionUser, refreshUser, logout } = useAuth();
  const { siteData, refreshSiteData } = useSite();
  const [clinicalModuleEnabled, setClinicalModuleEnabled] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [bName, setBName] = useState('');
  const [bEmail, setBEmail] = useState('');
  const [bPass, setBPass] = useState('');
  const [bPasscode, setBPasscode] = useState('');
  const [mfaEnrollInfo, setMfaEnrollInfo] = useState<{
    mfaSecret?: string;
    otpAuthUri?: string;
    currentPreviewCode?: string;
  } | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Module Data States
  const [dashData, setDashData] = useState<{
    kpis: Record<string, number | null>;
    appointmentSeries: Array<{ date: string; total: number }>;
  } | null>(null);
  const [siteSettings, setSiteSettings] = useState<Record<string, string>>({});
  const [pagesData, setPagesData] = useState<{
    pages: Array<Record<string, unknown>>;
    sections: Array<Record<string, unknown>>;
    versions: Array<{ id: string; page_id: string; created_at: string }>;
  }>({ pages: [], sections: [], versions: [] });
  const [banners, setBanners] = useState<Array<Record<string, unknown>>>([]);
  const [menus, setMenus] = useState<Array<Record<string, unknown>>>([]);
  const [examsData, setExamsData] = useState<{
    categories: Array<{ id: string; name: string }>;
    exams: Array<Record<string, unknown>>;
  }>({ categories: [], exams: [] });
  const [doctorsData, setDoctorsData] = useState<{
    doctors: Array<Record<string, unknown>>;
    specialties: Array<{ id: string; name: string }>;
  }>({ doctors: [], specialties: [] });
  const [providers, setProviders] = useState<Array<Record<string, unknown>>>([]);
  const [apptData, setApptData] = useState<{
    appointments: Array<Record<string, unknown>>;
    holidays: Array<{ id: string; holiday_date: string; name: string }>;
    blockedSlots: Array<{ id: string; block_date: string; start_time: string | null; end_time: string | null; reason: string }>;
  }>({ appointments: [], holidays: [], blockedSlots: [] });
  const [patients, setPatients] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [blogData, setBlogData] = useState<{
    posts: Array<Record<string, unknown>>;
    categories: Array<{ id: string; name: string }>;
  }>({ posts: [], categories: [] });
  const [mediaItems, setMediaItems] = useState<Array<{ id: string; filename: string; url: string; created_at: string }>>([]);
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);
  const [usersData, setUsersData] = useState<{
    users: Array<Record<string, unknown>>;
    roles: Array<{ id: string; slug: string; name: string }>;
  }>({ users: [], roles: [] });
  const [lgpdData, setLgpdData] = useState<{
    requests: Array<Record<string, unknown>>;
    consents: Array<Record<string, unknown>>;
    securityEvents: Array<Record<string, unknown>>;
  }>({ requests: [], consents: [], securityEvents: [] });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [integrations, setIntegrations] = useState<Array<Record<string, unknown>>>([]);
  const [backups, setBackups] = useState<Array<Record<string, unknown>>>([]);
  const [backupPolicy, setBackupPolicy] = useState<{ retentionCount: number; autoBackupEnabled: boolean }>({
    retentionCount: 14,
    autoBackupEnabled: false,
  });
  const [systemData, setSystemData] = useState<{
    indicators: Record<string, { label: string; status: string; detail: string }>;
    areas: {
      institutional: Record<string, string>;
      site: { seoTitle: string; gscConfigured: boolean; robotsUrl: string; sitemapUrl: string };
      database: { driver: string; migrations: Array<{ version: string; applied_at: string }>; strictMysqlInProd: boolean };
      security: Record<string, boolean>;
      integrations: Array<{ id: string; slug: string; name: string; category: string; systemStatus: string; details: string }>;
      backups: { total: number; lastBackup: { filename: string; created_at: string } | null; retentionCount: number; autoBackupEnabled: boolean };
      updates: { appVersion: string; nodeVersion: string; buildArtifactsReady: boolean; latestMigration: string | null; lastUpdateAt: string | null };
      recentAudit: Array<Record<string, unknown>>;
      recentSecurityEvents: Array<Record<string, unknown>>;
    };
  } | null>(null);
  const [diagResult, setDiagResult] = useState<{
    checkedAt: string;
    dbLatencyMs: number;
    storageWriteOk: boolean;
    hasBackup: boolean;
    clinicalModuleEnabled: boolean;
    driver: string;
  } | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [sessions, setSessions] = useState<Array<{ id: string; ip_address: string | null; user_agent: string | null; last_active_at: string }>>([]);

  // Forms inside tabs
  const [newExam, setNewExam] = useState({ name: '', category_id: '', short_description: '', preparation_instructions: '', fasting_required: 'Não exige jejum', sample_type: 'Sangue venoso', estimated_turnaround: 'Até 24 horas' });
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newDoctor, setNewDoctor] = useState({ full_name: '', specialty_label: '', council_register: '', rqe: '', available_hours: '', photo_url: '' });
  const [newPartner, setNewPartner] = useState({ name: '', logo_url: '', description: '' });
  const [newHoliday, setNewHoliday] = useState({ holiday_date: '', name: '' });
  const [newBlock, setNewBlock] = useState({ block_date: '', start_time: '08:00', end_time: '12:00', reason: '' });
  const [newPatient, setNewPatient] = useState({ full_name: '', cpf: '', phone: '', email: '' });
  const [newOrder, setNewOrder] = useState({ patient_id: '', exam_name: '', estimated_delivery_at: '' });
  const [newStaff, setNewStaff] = useState({ fullName: '', email: '', password: '', roleSlug: 'recepcionista' });
  const [issuedRecovery, setIssuedRecovery] = useState<{ email: string; token: string; expiresInMinutes: number } | null>(null);
  const [blogEditor, setBlogEditor] = useState({
    id: '',
    title: '',
    slug: '',
    excerpt: '',
    content_html: '<p></p>',
    category_id: 'bcat-exames',
    cover_image_url: '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg',
    status: 'draft',
    technical_reviewer: 'Revisão Técnica Prontanálises',
    tags: '',
    scheduled_for: '',
    meta_title: '',
    meta_description: '',
  });
  const [showBlogPreview, setShowBlogPreview] = useState(false);
  const [blogVersions, setBlogVersions] = useState<Array<{ id: string; title: string; created_at: string }>>([]);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [apptFilter, setApptFilter] = useState({ status: 'todos', q: '' });
  const [editingSection, setEditingSection] = useState<Record<string, unknown> | null>(null);
  const [newMenu, setNewMenu] = useState({ label: '', href: '', location: 'header' });

  const mediaFileRef = useRef<HTMLInputElement>(null);

  const hasPerm = useCallback(
    (perm: string) => Boolean(user?.permissions?.includes(perm)),
    [user],
  );

  useEffect(() => {
    apiFetch<BootstrapStatus>('/api/auth/bootstrap-status')
      .then(setBootstrap)
      .catch(() => {});
  }, []);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
  };

  const fail = (err: unknown, fallback: string) => {
    setFeedback(null);
    setErrorMsg(err instanceof ApiError ? err.message : fallback);
  };

  const loadTab = useCallback(
    async (target: AdminTab) => {
      try {
        if (target === 'dashboard') {
          const d = await apiFetch<typeof dashData>('/api/admin/dashboard?days=14');
          setDashData(d);
        } else if (target === 'site' && hasPerm('cms:manage')) {
          const d = await apiFetch<{ settings: Record<string, string>; clinicalModuleEnabled?: boolean }>('/api/admin/site-settings');
          setSiteSettings(d.settings);
          setClinicalModuleEnabled(Boolean(d.clinicalModuleEnabled));
        } else if (target === 'pages' && hasPerm('cms:manage')) {
          const [p, b, m] = await Promise.all([
            apiFetch<typeof pagesData>('/api/admin/pages'),
            apiFetch<{ banners: Array<Record<string, unknown>> }>('/api/admin/banners'),
            apiFetch<{ menus: Array<Record<string, unknown>> }>('/api/admin/menus'),
          ]);
          setPagesData(p);
          setBanners(b.banners || []);
          setMenus(m.menus || []);
        } else if (target === 'exams' && hasPerm('exams:catalog')) {
          const d = await apiFetch<typeof examsData>('/api/admin/exams');
          setExamsData(d);
          if (d.categories[0] && !newExam.category_id) {
            setNewExam((prev) => ({ ...prev, category_id: d.categories[0].id }));
          }
        } else if (target === 'doctors' && hasPerm('doctors:manage')) {
          const [d, ins] = await Promise.all([
            apiFetch<typeof doctorsData>('/api/admin/doctors'),
            apiFetch<{ providers: Array<Record<string, unknown>> }>('/api/admin/insurance'),
          ]);
          setDoctorsData(d);
          setProviders(ins.providers || []);
        } else if (target === 'appointments' && hasPerm('appointments:manage')) {
          const params = new URLSearchParams();
          if (apptFilter.status !== 'todos') params.set('status', apptFilter.status);
          if (apptFilter.q) params.set('q', apptFilter.q);
          const d = await apiFetch<typeof apptData>(`/api/admin/appointments?${params.toString()}`);
          setApptData(d);
        } else if (target === 'clinical' && (hasPerm('patients:basic') || hasPerm('results:upload') || hasPerm('results:validate'))) {
          const pt = await apiFetch<{ patients: Array<Record<string, unknown>> }>('/api/admin/patients');
          setPatients(pt.patients || []);
          const clinicalActive = Boolean(siteData?.clinicalModuleEnabled || clinicalModuleEnabled);
          if (clinicalActive && (hasPerm('results:upload') || hasPerm('results:validate'))) {
            try {
              const resData = await apiFetch<{ orders: Array<Record<string, unknown>> }>('/api/admin/results');
              setOrders(resData.orders || []);
            } catch {
              setOrders([]);
            }
          } else {
            setOrders([]);
          }
        } else if (target === 'blog' && hasPerm('blog:manage')) {
          const d = await apiFetch<typeof blogData>('/api/admin/blog');
          setBlogData(d);
        } else if (target === 'media' && (hasPerm('cms:manage') || hasPerm('blog:manage') || hasPerm('doctors:manage'))) {
          const d = await apiFetch<{ media: typeof mediaItems }>('/api/admin/media');
          setMediaItems(d.media || []);
        } else if (target === 'messages' && hasPerm('messages:manage')) {
          const d = await apiFetch<{ messages: typeof messages }>('/api/admin/messages');
          setMessages(d.messages || []);
        } else if (target === 'users' && hasPerm('users:manage')) {
          const d = await apiFetch<typeof usersData>('/api/admin/users');
          setUsersData(d);
        } else if (target === 'lgpd' && hasPerm('lgpd:manage')) {
          const d = await apiFetch<typeof lgpdData>('/api/admin/lgpd');
          setLgpdData(d);
        } else if (target === 'audit' && hasPerm('audit:read')) {
          const d = await apiFetch<{ logs: typeof auditLogs }>('/api/admin/audit-logs');
          setAuditLogs(d.logs || []);
        } else if (target === 'integrations' && hasPerm('integrations:manage')) {
          const [intRes, setRes] = await Promise.all([
            apiFetch<{ integrations: typeof integrations }>('/api/admin/integrations'),
            apiFetch<{ settings: Record<string, string>; clinicalModuleEnabled?: boolean }>('/api/admin/site-settings'),
          ]);
          setIntegrations(intRes.integrations || []);
          setSiteSettings(setRes.settings || {});
          setClinicalModuleEnabled(Boolean(setRes.clinicalModuleEnabled));
        } else if (target === 'system' && (hasPerm('integrations:manage') || hasPerm('backups:manage') || hasPerm('audit:read') || hasPerm('cms:manage'))) {
          const d = await apiFetch<NonNullable<typeof systemData>>('/api/admin/system-settings');
          setSystemData(d);
        } else if (target === 'backups' && hasPerm('backups:manage')) {
          const d = await apiFetch<{ backups: typeof backups; policy?: { retentionCount: number; autoBackupEnabled: boolean } }>('/api/admin/backups');
          setBackups(d.backups || []);
          if (d.policy) setBackupPolicy(d.policy);
        } else if (target === 'account') {
          const d = await apiFetch<{ sessions: typeof sessions }>('/api/auth/sessions');
          setSessions(d.sessions || []);
        }
      } catch (err) {
        fail(err, 'Não foi possível carregar este módulo.');
      }
    },
    [hasPerm, apptFilter.status, apptFilter.q, newExam.category_id, clinicalModuleEnabled, siteData?.clinicalModuleEnabled],
  );

  useEffect(() => {
    if (user?.isStaff && user.mfaVerified) {
      loadTab(tab);
    }
  }, [user, tab, loadTab]);

  // Auth Actions
  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        mfaSecret: string;
        otpAuthUri: string;
        currentPreviewCode?: string;
        user: NonNullable<typeof user>;
      }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({ fullName: bName, email: bEmail, password: bPass, bootstrapPasscode: bPasscode || undefined }),
      });
      setSessionUser({ ...res.user, permissions: [], isStaff: true }, res.token);
      setMfaEnrollInfo({
        mfaSecret: res.mfaSecret,
        otpAuthUri: res.otpAuthUri,
        currentPreviewCode: res.currentPreviewCode,
      });
      setBootstrap({ needsBootstrap: false, requiresPasscode: false });
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Falha na configuração inicial.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        mfaEnrollmentRequired?: boolean;
        mfaSecret?: string;
        otpAuthUri?: string;
        user: NonNullable<typeof user>;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginEmail, password: loginPass }),
      });
      if (!res.user.isStaff) {
        setAuthError('Esta conta pertence ao Portal do Paciente e não possui acesso administrativo.');
        return;
      }
      setSessionUser(res.user, res.token);
      if (res.mfaEnrollmentRequired) {
        setMfaEnrollInfo({ mfaSecret: res.mfaSecret, otpAuthUri: res.otpAuthUri });
      }
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Credenciais inválidas.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: mfaCode }),
      });
      setMfaEnrollInfo(null);
      setMfaCode('');
      await refreshUser();
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Código TOTP inválido.');
    } finally {
      setAuthBusy(false);
    }
  };

  if (authLoading || !bootstrap) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-80 h-32 bg-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  // First-Run Superadmin Bootstrap Screen (zero hardcoded default passwords!)
  if (bootstrap.needsBootstrap && (!user || !user.isStaff)) {
    const canWebBootstrap = bootstrap.bootstrapEnabled !== false;
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F7F5] px-4 py-12">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider">Primeiro Acesso Seguro</p>
            <h1 className="text-2xl font-bold text-[#0C171A] mt-1">Configurar Superadministrador</h1>
            <p className="text-xs text-[#666B68] mt-1 leading-relaxed">
              Não utilizamos senhas padrão. Crie a primeira conta administrativa da Prontanálises com código de
              inicialização e vincule o autenticador multifator (TOTP) na etapa seguinte.
            </p>
          </div>
          {!canWebBootstrap ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1.5 leading-relaxed">
              <p className="font-bold">Inicialização via navegador aguardando configuração do servidor</p>
              <p>
                Defina a variável <code className="font-mono bg-white px-1 rounded">ADMIN_BOOTSTRAP_PASSCODE</code> (mín.
                16 caracteres) no ambiente da Hostinger e reinicie a aplicação, ou execute{' '}
                <code className="font-mono bg-white px-1 rounded">npm run admin:create</code> diretamente no terminal SSH.
              </p>
            </div>
          ) : null}
          {authError ? <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{authError}</div> : null}
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0C171A] mb-1">Nome completo</label>
              <input type="text" required disabled={!canWebBootstrap} value={bName} onChange={(e) => setBName(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0C171A] mb-1">E-mail corporativo</label>
              <input type="email" required disabled={!canWebBootstrap} value={bEmail} onChange={(e) => setBEmail(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0C171A] mb-1">Senha forte (mín. 10 caracteres)</label>
              <input type="password" required minLength={10} disabled={!canWebBootstrap} value={bPass} onChange={(e) => setBPass(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0C171A] mb-1">Código de inicialização (ADMIN_BOOTSTRAP_PASSCODE)</label>
              <input type="password" required disabled={!canWebBootstrap} value={bPasscode} onChange={(e) => setBPasscode(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100" />
            </div>
            <button type="submit" disabled={authBusy || !canWebBootstrap} className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold disabled:opacity-50">
              {authBusy ? 'Criando conta...' : 'Criar Superadministrador'}
            </button>
          </form>
          <div className="pt-2 border-t border-slate-200 text-center">
            <Link to="/install" className="text-xs font-semibold text-[#26256C] hover:underline">
              Preferir configuração guiada passo a passo? Abrir assistente em /install
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Staff Login OR MFA Verification Screen
  if (!user || !user.isStaff || !user.mfaVerified) {
    const waitingMfa = Boolean(user && user.isStaff && !user.mfaVerified);
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F7F5] px-4 py-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-5">
          <div className="text-center">
            <img src="/images/original/pront-hor-2.png" alt="Prontanálises" className="h-10 mx-auto mb-4" />
            <h1 className="text-xl font-bold text-[#0C171A]">
              {waitingMfa ? 'Autenticação Multifator Obrigatória' : 'Painel Administrativo Prontanálises'}
            </h1>
            <p className="text-xs text-[#666B68] mt-1">
              {waitingMfa
                ? 'Insira o código de 6 dígitos gerado pelo aplicativo autenticador.'
                : 'Acesso restrito à equipe autorizada com MFA e auditoria.'}
            </p>
          </div>

          {authError ? <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{authError}</div> : null}

          {waitingMfa ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              {mfaEnrollInfo?.mfaSecret ? (
                <div className="p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 space-y-2 text-xs">
                  <p className="font-bold text-[#0C171A]">Configure seu autenticador TOTP:</p>
                  <p className="font-mono bg-white p-2 rounded border border-slate-200 break-all">
                    Chave: <strong>{mfaEnrollInfo.mfaSecret}</strong>
                  </p>
                  {mfaEnrollInfo.currentPreviewCode ? (
                    <p className="text-[#26256C] font-mono">
                      Código atual (preview dev): <strong>{mfaEnrollInfo.currentPreviewCode}</strong>
                    </p>
                  ) : null}
                </div>
              ) : null}
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="000000"
                className="w-full px-4 py-3 border border-slate-300 rounded-lg text-center text-xl font-mono tracking-widest"
              />
              <button type="submit" disabled={authBusy} className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold">
                Verificar e acessar painel
              </button>
              <button type="button" onClick={logout} className="w-full py-2 text-xs font-semibold text-[#666B68] hover:underline">
                Cancelar e sair
              </button>
            </form>
          ) : (
            <form onSubmit={handleStaffLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0C171A] mb-1">E-mail corporativo</label>
                <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0C171A] mb-1">Senha</label>
                <input type="password" required value={loginPass} onChange={(e) => setLoginPass(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm" />
              </div>
              <button type="submit" disabled={authBusy} className="w-full py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold">
                {authBusy ? 'Entrando...' : 'Entrar no Painel'}
              </button>
              <div className="pt-2 text-center">
                <Link to="/" className="text-xs font-semibold text-[#26256C] hover:underline">
                  Voltar ao site institucional
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Permission-filtered Sidebar Items
  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }> = [
    { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard, visible: true },
    { id: 'appointments', label: 'Agendamentos e Agenda', icon: CalendarCheck, visible: hasPerm('appointments:manage') },
    { id: 'clinical', label: 'Pacientes e Resultados', icon: FileCheck2, visible: hasPerm('patients:basic') || hasPerm('results:upload') || hasPerm('results:validate') },
    { id: 'exams', label: 'Exames e Preparos', icon: FlaskConical, visible: hasPerm('exams:catalog') },
    { id: 'doctors', label: 'Corpo Clínico e Convênios', icon: Stethoscope, visible: hasPerm('doctors:manage') },
    { id: 'site', label: 'Gerenciar Site e Contatos', icon: Settings, visible: hasPerm('cms:manage') },
    { id: 'pages', label: 'Páginas, Banners e Menus', icon: Globe, visible: hasPerm('cms:manage') },
    { id: 'blog', label: 'Blog e Notícias', icon: BookOpen, visible: hasPerm('blog:manage') },
    { id: 'media', label: 'Biblioteca de Mídia', icon: ImageIcon, visible: hasPerm('cms:manage') || hasPerm('blog:manage') || hasPerm('doctors:manage') },
    { id: 'messages', label: 'Mensagens Recebidas', icon: Mail, visible: hasPerm('messages:manage') },
    { id: 'users', label: 'Usuários e RBAC', icon: Users, visible: hasPerm('users:manage') },
    { id: 'lgpd', label: 'Privacidade e LGPD', icon: Shield, visible: hasPerm('lgpd:manage') },
    { id: 'audit', label: 'Logs de Auditoria', icon: Activity, visible: hasPerm('audit:read') },
    { id: 'integrations', label: 'Integrações e SEO', icon: Plug, visible: hasPerm('integrations:manage') },
    { id: 'system', label: 'Configurações do sistema', icon: Server, visible: hasPerm('integrations:manage') || hasPerm('backups:manage') || hasPerm('audit:read') || hasPerm('cms:manage') },
    { id: 'backups', label: 'Backups Criptografados', icon: Database, visible: hasPerm('backups:manage') },
    { id: 'account', label: 'Minha Conta e Sessões', icon: KeyRound, visible: true },
  ];

  // Action Handlers
  const saveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/site-settings', { method: 'PUT', body: JSON.stringify({ settings: siteSettings }) });
      await refreshSiteData();
      notify('Configurações institucionais atualizadas e publicadas.');
    } catch (err) {
      fail(err, 'Erro ao salvar configurações.');
    }
  };

  const reorderSection = async (index: number, dir: -1 | 1) => {
    const homeSections = pagesData.sections.filter((s) => s.page_id === 'page-home');
    const target = index + dir;
    if (target < 0 || target >= homeSections.length) return;
    const copy = [...homeSections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await apiFetch('/api/admin/page-sections/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: copy.map((c) => c.id) }),
    });
    await loadTab('pages');
    await refreshSiteData();
    notify('Ordem das seções atualizada.');
  };

  const saveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection) return;
    try {
      await apiFetch(`/api/admin/page-sections/${editingSection.id}`, {
        method: 'PUT',
        body: JSON.stringify(editingSection),
      });
      setEditingSection(null);
      await loadTab('pages');
      await refreshSiteData();
      notify('Seção salva e histórico versionado.');
    } catch (err) {
      fail(err, 'Erro ao atualizar seção.');
    }
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('alt_text', file.name);
    try {
      await apiFetch('/api/admin/media/upload', { method: 'POST', body: fd, isFormData: true });
      await loadTab('media');
      notify('Imagem enviada e validada com sucesso.');
    } catch (err) {
      fail(err, 'Falha no envio da imagem.');
    }
  };

  const handleUploadPdfResult = async (orderId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiFetch(`/api/admin/results/${orderId}/upload-pdf`, { method: 'POST', body: fd, isFormData: true });
      await loadTab('clinical');
      notify('Laudo PDF criptografado enviado e encaminhado para validação técnica.');
    } catch (err) {
      fail(err, 'Falha ao enviar laudo PDF.');
    }
  };

  const handleDownloadBackup = async (id: string, filename: string) => {
    try {
      const bearer = getMemoryAuthToken();
      const resp = await fetch(`/api/admin/backups/${id}/download`, {
        credentials: 'include',
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
      });
      if (!resp.ok) throw new Error('Falha no download do backup.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      fail(err, 'Erro ao baixar arquivo de backup.');
    }
  };

  const insertRichSnippet = (snippet: string) => {
    setBlogEditor((prev) => ({ ...prev, content_html: `${prev.content_html}\n${snippet}` }));
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#0C171A]">
      {/* Left Admin Sidebar */}
      <aside className="lg:w-72 bg-[#0C171A] text-slate-200 flex flex-col justify-between shrink-0">
        <div>
          <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="bg-white rounded-lg px-2.5 py-1.5">
              <img src="/images/original/pront-hor-2.png" alt="Prontanálises" className="h-7 w-auto" />
            </div>
            <Link to="/" className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1">
              Ver site <ExternalLink className="w-3 h-3" />
            </Link>
          </div>

          <div className="px-4 py-3 border-b border-slate-800 text-xs">
            <p className="font-bold text-white truncate">{user.fullName}</p>
            <p className="text-slate-400 truncate">{user.roles.join(', ')}</p>
          </div>

          <nav className="p-3 space-y-1 max-h-[calc(100vh-190px)] overflow-y-auto">
            {navItems
              .filter((n) => n.visible)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setFeedback(null);
                      setErrorMsg(null);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors text-left ${
                      tab === item.id ? 'bg-[#26256C] text-white' : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800">
          <button
            type="button"
            onClick={logout}
            className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Encerrar sessão
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto space-y-6">
        {feedback ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        ) : null}
        {errorMsg ? (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {errorMsg}
          </div>
        ) : null}

        {/* DASHBOARD */}
        {tab === 'dashboard' && dashData ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-[#0C171A]">Visão Geral do Sistema</h1>
                <p className="text-xs text-[#666B68]">Indicadores reais filtrados de acordo com o seu perfil de acesso.</p>
              </div>
              <button
                type="button"
                onClick={() => loadTab('dashboard')}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Atualizar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {dashData.kpis.todayAppointments !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Agendamentos hoje</p>
                  <p className="text-3xl font-bold text-[#26256C] mt-1 tabular-nums">{dashData.kpis.todayAppointments}</p>
                </div>
              ) : null}
              {dashData.kpis.pendingAppointments !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Aguardando confirmação</p>
                  <p className="text-3xl font-bold text-[#0C171A] mt-1 tabular-nums">{dashData.kpis.pendingAppointments}</p>
                </div>
              ) : null}
              {dashData.kpis.registeredExams !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Exames no catálogo</p>
                  <p className="text-3xl font-bold text-[#26256C] mt-1 tabular-nums">{dashData.kpis.registeredExams}</p>
                </div>
              ) : null}
              {dashData.kpis.pendingValidationResults !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Laudos aguardando validação</p>
                  <p className="text-3xl font-bold text-amber-700 mt-1 tabular-nums">{dashData.kpis.pendingValidationResults}</p>
                </div>
              ) : null}
              {dashData.kpis.publishedPosts !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Artigos publicados</p>
                  <p className="text-3xl font-bold text-[#26256C] mt-1 tabular-nums">{dashData.kpis.publishedPosts}</p>
                </div>
              ) : null}
              {dashData.kpis.receivedMessages !== null ? (
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-[#666B68]">Mensagens de contato</p>
                  <p className="text-3xl font-bold text-[#0C171A] mt-1 tabular-nums">{dashData.kpis.receivedMessages}</p>
                </div>
              ) : null}
            </div>

            {hasPerm('appointments:manage') ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#0C171A] mb-4">Volume de agendamentos (últimos 14 dias)</h2>
                <div className="h-64">
                  {dashData.appointmentSeries.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-[#666B68]">
                      Sem registros recentes no período selecionado.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashData.appointmentSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="total" name="Agendamentos" fill="#26256C" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* GERENCIAR SITE */}
        {tab === 'site' ? (
          <form onSubmit={saveSiteSettings} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <h1 className="text-2xl font-bold text-[#0C171A]">Identidade Visual, Contatos e Configurações</h1>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                ['company_name', 'Nome comercial'],
                ['phone_primary', 'Telefone fixo'],
                ['phone_whatsapp', 'WhatsApp (exibição)'],
                ['whatsapp_url', 'Link WhatsApp'],
                ['email', 'E-mail institucional'],
                ['opening_hours', 'Horário resumido'],
                ['opening_hours_detail', 'Horário detalhado'],
                ['address', 'Endereço'],
                ['postal_code', 'CEP'],
                ['results_portal_url', 'URL oficial de resultados (Modalidade 1)'],
                ['logo_url', 'Logo URL'],
                ['favicon_url', 'Favicon URL'],
                ['primary_color', 'Cor primária (HEX)'],
                ['ink_color', 'Cor principal do texto (HEX)'],
                ['surface_tint', 'Cor de superfície clara (HEX)'],
                ['font_family', 'Tipografia principal (ex: Rethink Sans)'],
                ['instagram_url', 'Link Instagram'],
                ['facebook_url', 'Link Facebook'],
                ['gsc_verification', 'Código Google Search Console'],
                ['pncq_certified_note', 'Selo / texto de qualidade PNCQ'],
                ['cnpj', 'CNPJ (somente quando confirmado)'],
                ['technical_director', 'Responsável Técnico (CRM/CRF/CRBM)'],
                ['counter_exams', 'Contador real de exames (deixe vazio para ocultar)'],
                ['counter_years', 'Anos reais de experiência (vazio para ocultar)'],
                ['counter_patients', 'Pacientes reais atendidos (vazio para ocultar)'],
                ['seo_title', 'Título SEO padrão'],
                ['seo_description', 'Descrição SEO padrão'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">{label}</label>
                  <input
                    type="text"
                    value={siteSettings[key] || ''}
                    onChange={(e) => setSiteSettings((prev) => ({ ...prev, [key]: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              ))}
            </div>
            <button type="submit" className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold">
              Salvar e publicar alterações
            </button>
          </form>
        ) : null}

        {/* PÁGINAS, BANNERS E MENUS */}
        {tab === 'pages' ? (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="text-2xl font-bold text-[#0C171A]">Banner Principal</h1>
              {banners.map((b) => (
                <div key={String(b.id)} className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 bg-[#F8FAFC] rounded-xl border border-slate-200">
                  <input
                    type="text"
                    value={String(b.title || '')}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, title: e.target.value } : x)))}
                    placeholder="Título do Hero"
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={String(b.subtitle || '')}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, subtitle: e.target.value } : x)))}
                    placeholder="Subtítulo"
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                  <textarea
                    rows={2}
                    value={String(b.description || '')}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, description: e.target.value } : x)))}
                    className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/banners/${b.id}`, { method: 'PUT', body: JSON.stringify(b) });
                        await refreshSiteData();
                        notify('Banner principal atualizado.');
                      }}
                      className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold"
                    >
                      Salvar banner
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[#0C171A]">Seções da Página Inicial</h2>
                  <p className="text-xs text-[#666B68]">Reordene blocos, oculte/exiba seções e edite os textos institucionais.</p>
                </div>
              </div>

              <div className="space-y-3">
                {pagesData.sections
                  .filter((s) => s.page_id === 'page-home')
                  .map((sec, idx, arr) => (
                    <div key={String(sec.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono text-[#26256C]">{String(sec.section_key)}</p>
                        <p className="text-sm font-bold text-[#0C171A]">{String(sec.title)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" disabled={idx === 0} onClick={() => reorderSection(idx, -1)} className="p-2 rounded border border-slate-200 disabled:opacity-40" aria-label="Mover para cima">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" disabled={idx === arr.length - 1} onClick={() => reorderSection(idx, 1)} className="p-2 rounded border border-slate-200 disabled:opacity-40" aria-label="Mover para baixo">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/page-sections/${sec.id}`, {
                              method: 'PUT',
                              body: JSON.stringify({ ...sec, is_visible: sec.is_visible ? 0 : 1 }),
                            });
                            await loadTab('pages');
                            await refreshSiteData();
                            notify('Visibilidade da seção alterada.');
                          }}
                          className="p-2 rounded border border-slate-200"
                          title={sec.is_visible ? 'Ocultar seção' : 'Exibir seção'}
                        >
                          {sec.is_visible ? <Eye className="w-3.5 h-3.5 text-emerald-700" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSection(sec)}
                          className="px-3 py-1.5 rounded bg-[#26256C] text-white text-xs font-semibold"
                        >
                          Editar
                        </button>
                      </div>
                    </div>
                  ))}
              </div>

              {editingSection ? (
                <form onSubmit={saveSection} className="p-5 bg-[#F2F7F5] border border-slate-200 rounded-xl space-y-3">
                  <h3 className="text-sm font-bold text-[#0C171A]">Editando seção: {String(editingSection.section_key)}</h3>
                  <input
                    type="text"
                    value={String(editingSection.title || '')}
                    onChange={(e) => setEditingSection({ ...editingSection, title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                  <textarea
                    rows={4}
                    value={String(editingSection.body || '')}
                    onChange={(e) => setEditingSection({ ...editingSection, body: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Salvar seção</button>
                    <button type="button" onClick={() => setEditingSection(null)} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold">Cancelar</button>
                  </div>
                </form>
              ) : null}

              {pagesData.versions.length > 0 ? (
                <div className="pt-4 border-t border-slate-200">
                  <h3 className="text-sm font-bold text-[#0C171A] mb-2 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#26256C]" /> Histórico de versões da página inicial
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {pagesData.versions.slice(0, 6).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/pages/${v.page_id}/restore/${v.id}`, { method: 'POST' });
                          await loadTab('pages');
                          await refreshSiteData();
                          notify('Versão restaurada.');
                        }}
                        className="px-3 py-1.5 rounded border border-slate-300 text-xs hover:bg-slate-50 tabular-nums"
                      >
                        Restaurar {new Date(v.created_at).toLocaleString('pt-BR')}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-xl font-bold text-[#0C171A]">Menus do Cabeçalho e Rodapé</h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input type="text" placeholder="Rótulo" value={newMenu.label} onChange={(e) => setNewMenu({ ...newMenu, label: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="text" placeholder="Link (/rota ou https://...)" value={newMenu.href} onChange={(e) => setNewMenu({ ...newMenu, href: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <select value={newMenu.location} onChange={(e) => setNewMenu({ ...newMenu, location: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="header">Cabeçalho</option>
                  <option value="footer">Rodapé</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch('/api/admin/menus', { method: 'POST', body: JSON.stringify(newMenu) });
                      setNewMenu({ label: '', href: '', location: 'header' });
                      await loadTab('pages');
                      await refreshSiteData();
                      notify('Item de menu adicionado.');
                    } catch (err) {
                      fail(err, 'Erro ao adicionar menu.');
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold"
                >
                  Adicionar item de menu
                </button>
              </div>
              <div className="space-y-2">
                {menus.map((m) => (
                  <div key={String(m.id)} className="p-3 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                    <span>
                      <span className="inline-block px-2 py-0.5 rounded bg-[#F2F7F5] text-[#26256C] font-semibold mr-2">
                        {m.location === 'footer' ? 'Rodapé' : 'Cabeçalho'}
                      </span>
                      <strong>{String(m.label)}</strong> · <span className="font-mono text-[#666B68]">{String(m.href)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/menus/${m.id}`, { method: 'DELETE' });
                        await loadTab('pages');
                        await refreshSiteData();
                      }}
                      className="text-red-700 hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* EXAMES */}
        {tab === 'exams' ? (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="text-2xl font-bold text-[#0C171A]">Catálogo de Exames Laboratoriais</h1>
              <div className="flex flex-wrap gap-2">
                <input type="text" placeholder="Nova categoria de exame" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/admin/exam-categories', { method: 'POST', body: JSON.stringify({ name: newCategoryName }) });
                    setNewCategoryName('');
                    await loadTab('exams');
                    notify('Categoria criada.');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-[#F2F7F5] text-xs font-semibold"
                >
                  Criar categoria
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/exams', { method: 'POST', body: JSON.stringify(newExam) });
                  setNewExam({ ...newExam, name: '', short_description: '', preparation_instructions: '' });
                  await loadTab('exams');
                  notify('Exame cadastrado no catálogo.');
                }}
                className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl"
              >
                <input type="text" required placeholder="Nome do exame" value={newExam.name} onChange={(e) => setNewExam({ ...newExam, name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <select value={newExam.category_id} onChange={(e) => setNewExam({ ...newExam, category_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  {examsData.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input type="text" placeholder="Jejum" value={newExam.fasting_required} onChange={(e) => setNewExam({ ...newExam, fasting_required: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <input type="text" placeholder="Descrição curta" value={newExam.short_description} onChange={(e) => setNewExam({ ...newExam, short_description: e.target.value })} className="md:col-span-3 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <textarea rows={2} placeholder="Instruções de preparo" value={newExam.preparation_instructions} onChange={(e) => setNewExam({ ...newExam, preparation_instructions: e.target.value })} className="md:col-span-3 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold inline-flex items-center gap-1.5 w-fit">
                  <Plus className="w-4 h-4" /> Adicionar exame
                </button>
              </form>

              <div className="space-y-2">
                {examsData.exams.map((ex) => (
                  <div key={String(ex.id)} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-4 text-sm">
                    <div>
                      <p className="font-bold text-[#0C171A]">{String(ex.name)}</p>
                      <p className="text-xs text-[#666B68]">{String(ex.category_name)} · {String(ex.fasting_required)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/exams/${ex.id}`, { method: 'DELETE' });
                        await loadTab('exams');
                        notify('Exame removido.');
                      }}
                      className="text-red-700 hover:underline text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* CORPO CLÍNICO E CONVÊNIOS */}
        {tab === 'doctors' ? (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="text-2xl font-bold text-[#0C171A]">Corpo Clínico (Médicos Confirmados)</h1>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/doctors', { method: 'POST', body: JSON.stringify(newDoctor) });
                  setNewDoctor({ full_name: '', specialty_label: '', council_register: '', rqe: '', available_hours: '', photo_url: '' });
                  await loadTab('doctors');
                  await refreshSiteData();
                  notify('Profissional adicionado.');
                }}
                className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl"
              >
                <input type="text" required placeholder="Nome completo" value={newDoctor.full_name} onChange={(e) => setNewDoctor({ ...newDoctor, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <input type="text" required placeholder="Especialidade" value={newDoctor.specialty_label} onChange={(e) => setNewDoctor({ ...newDoctor, specialty_label: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <input type="text" required placeholder="CRM / Registro (ex: CRM/RO 0000)" value={newDoctor.council_register} onChange={(e) => setNewDoctor({ ...newDoctor, council_register: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <input type="text" placeholder="URL da foto" value={newDoctor.photo_url} onChange={(e) => setNewDoctor({ ...newDoctor, photo_url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <input type="text" placeholder="Horários de atendimento" value={newDoctor.available_hours} onChange={(e) => setNewDoctor({ ...newDoctor, available_hours: e.target.value })} className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold w-fit">Cadastrar profissional</button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {doctorsData.doctors.map((d) => (
                  <div key={String(d.id)} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#0C171A]">{String(d.full_name)}</p>
                      <p className="text-xs text-[#26256C]">{String(d.specialty_label)} · {String(d.council_register)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/doctors/${d.id}`, { method: 'DELETE' });
                        await loadTab('doctors');
                        await refreshSiteData();
                      }}
                      className="text-xs text-red-700 hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-xl font-bold text-[#0C171A]">Convênios Atendidos</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/insurance', { method: 'POST', body: JSON.stringify(newPartner) });
                  setNewPartner({ name: '', logo_url: '', description: '' });
                  await loadTab('doctors');
                  await refreshSiteData();
                  notify('Convênio adicionado.');
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <input type="text" required placeholder="Nome do convênio" value={newPartner.name} onChange={(e) => setNewPartner({ ...newPartner, name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="text" required placeholder="URL do logotipo (/images/...)" value={newPartner.logo_url} onChange={(e) => setNewPartner({ ...newPartner, logo_url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Adicionar convênio</button>
              </form>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {providers.map((p) => (
                  <div key={String(p.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col justify-between gap-2 text-xs">
                    <p className="font-bold text-[#0C171A]">{String(p.name)}</p>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/insurance/${p.id}`, { method: 'DELETE' });
                        await loadTab('doctors');
                        await refreshSiteData();
                      }}
                      className="text-red-700 hover:underline self-start"
                    >
                      Excluir
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* AGENDAMENTOS */}
        {tab === 'appointments' ? (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold text-[#0C171A]">Gestão de Agendamentos</h1>
                <div className="flex flex-wrap gap-2">
                  <select value={apptFilter.status} onChange={(e) => setApptFilter({ ...apptFilter, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white">
                    <option value="todos">Todos os status</option>
                    <option value="Aguardando confirmação">Aguardando confirmação</option>
                    <option value="Confirmado">Confirmado</option>
                    <option value="Reagendado">Reagendado</option>
                    <option value="Atendimento realizado">Atendimento realizado</option>
                    <option value="Cancelado">Cancelado</option>
                    <option value="Não compareceu">Não compareceu</option>
                  </select>
                  <input type="search" placeholder="Protocolo ou paciente..." value={apptFilter.q} onChange={(e) => setApptFilter({ ...apptFilter, q: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F2F7F5] text-[#0C171A]">
                    <tr>
                      <th className="p-3">Protocolo</th>
                      <th className="p-3">Paciente</th>
                      <th className="p-3">Serviço</th>
                      <th className="p-3">Data / Hora</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {apptData.appointments.map((a) => (
                      <tr key={String(a.id)}>
                        <td className="p-3 font-mono font-semibold text-[#26256C] tabular-nums">{String(a.protocol_code)}</td>
                        <td className="p-3">
                          <p className="font-semibold text-[#0C171A]">{String(a.patient_name)}</p>
                          <p className="text-[#666B68]">{String(a.patient_phone)} · {String(a.patient_email)}</p>
                        </td>
                        <td className="p-3">{String(a.exam_or_specialty)}</td>
                        <td className="p-3 tabular-nums">{String(a.preferred_date)} {String(a.preferred_time)}</td>
                        <td className="p-3">
                          <select
                            value={String(a.status)}
                            onChange={async (e) => {
                              await apiFetch(`/api/admin/appointments/${a.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: e.target.value }),
                              });
                              await loadTab('appointments');
                              notify('Status do agendamento atualizado.');
                            }}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                          >
                            <option value="Aguardando confirmação">Aguardando confirmação</option>
                            <option value="Confirmado">Confirmado</option>
                            <option value="Reagendado">Reagendado</option>
                            <option value="Atendimento realizado">Atendimento realizado</option>
                            <option value="Cancelado">Cancelado</option>
                            <option value="Não compareceu">Não compareceu</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <h2 className="text-base font-bold text-[#0C171A]">Feriados e Fechamentos</h2>
                <div className="flex gap-2">
                  <input type="date" value={newHoliday.holiday_date} onChange={(e) => setNewHoliday({ ...newHoliday, holiday_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  <input type="text" placeholder="Nome do feriado" value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  <button type="button" onClick={async () => { await apiFetch('/api/admin/holidays', { method: 'POST', body: JSON.stringify(newHoliday) }); setNewHoliday({ holiday_date: '', name: '' }); await loadTab('appointments'); }} className="px-3 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Salvar</button>
                </div>
                <div className="space-y-1.5">
                  {apptData.holidays.map((h) => (
                    <div key={h.id} className="flex justify-between items-center text-xs p-2 bg-[#F8FAFC] rounded">
                      <span className="tabular-nums">{h.holiday_date} — {h.name}</span>
                      <button type="button" onClick={async () => { await apiFetch(`/api/admin/holidays/${h.id}`, { method: 'DELETE' }); await loadTab('appointments'); }} className="text-red-700">Remover</button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <h2 className="text-base font-bold text-[#0C171A]">Bloqueio Pontual de Horários</h2>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={newBlock.block_date} onChange={(e) => setNewBlock({ ...newBlock, block_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  <input type="text" placeholder="Motivo" value={newBlock.reason} onChange={(e) => setNewBlock({ ...newBlock, reason: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  <input type="time" value={newBlock.start_time} onChange={(e) => setNewBlock({ ...newBlock, start_time: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                  <input type="time" value={newBlock.end_time} onChange={(e) => setNewBlock({ ...newBlock, end_time: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                </div>
                <button type="button" onClick={async () => { await apiFetch('/api/admin/blocked-slots', { method: 'POST', body: JSON.stringify(newBlock) }); setNewBlock({ block_date: '', start_time: '08:00', end_time: '12:00', reason: '' }); await loadTab('appointments'); }} className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Bloquear horário</button>
              </div>
            </div>
          </div>
        ) : null}

        {/* PACIENTES E RESULTADOS CLÍNICOS */}
        {tab === 'clinical' ? (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="text-2xl font-bold text-[#0C171A]">Pacientes e Validação Cadastral</h1>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/patients', { method: 'POST', body: JSON.stringify(newPatient) });
                  setNewPatient({ full_name: '', cpf: '', phone: '', email: '' });
                  await loadTab('clinical');
                  notify('Paciente cadastrado com validação presencial.');
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3"
              >
                <input type="text" required placeholder="Nome completo" value={newPatient.full_name} onChange={(e) => setNewPatient({ ...newPatient, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                <input type="text" placeholder="CPF" value={newPatient.cpf} onChange={(e) => setNewPatient({ ...newPatient, cpf: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                <input type="email" placeholder="E-mail" value={newPatient.email} onChange={(e) => setNewPatient({ ...newPatient, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs" />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Cadastrar paciente</button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {patients.map((pt) => (
                  <div key={String(pt.id)} className="p-3 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-[#0C171A]">{String(pt.full_name)}</p>
                      <p className="text-[#666B68]">{String(pt.email || 'Sem e-mail')} · {pt.identity_validated ? 'Identidade validada' : 'Aguardando validação presencial'}</p>
                    </div>
                    {!pt.identity_validated ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/patients/${pt.id}/validate`, { method: 'POST' });
                          await loadTab('clinical');
                          notify('Identidade do paciente validada.');
                        }}
                        className="px-3 py-1.5 rounded bg-[#26256C] text-white font-semibold"
                      >
                        Validar identidade
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {(hasPerm('results:upload') || hasPerm('results:validate')) ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-xl font-bold text-[#0C171A]">Pedidos de Exames e Laudos Criptografados (Modalidade 2)</h2>
                {!(siteData?.clinicalModuleEnabled || clinicalModuleEnabled) ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 leading-relaxed">
                    <strong>Módulo clínico interno bloqueado por política de segurança (CLINICAL_MODULE_ENABLED=false).</strong>{' '}
                    Os resultados dos pacientes permanecem direcionados ao portal laboratorial oficial externo (Modalidade 1). O envio e a liberação interna de PDFs só ficam disponíveis após homologação técnica, clínica e jurídica com habilitação da variável no servidor.
                  </div>
                ) : (
                  <>
                    {hasPerm('results:upload') ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            await apiFetch('/api/admin/exam-orders', { method: 'POST', body: JSON.stringify(newOrder) });
                            setNewOrder({ patient_id: '', exam_name: '', estimated_delivery_at: '' });
                            await loadTab('clinical');
                            notify('Pedido de exame criado.');
                          } catch (err) {
                            fail(err, 'Erro ao criar pedido de exame.');
                          }
                        }}
                        className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl"
                      >
                        <select required value={newOrder.patient_id} onChange={(e) => setNewOrder({ ...newOrder, patient_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white">
                          <option value="">Selecione o paciente</option>
                          {patients.map((pt) => <option key={String(pt.id)} value={String(pt.id)}>{String(pt.full_name)}</option>)}
                        </select>
                        <input type="text" required placeholder="Nome do exame solicitado" value={newOrder.exam_name} onChange={(e) => setNewOrder({ ...newOrder, exam_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white" />
                        <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-semibold">Gerar pedido</button>
                      </form>
                    ) : null}

                <div className="space-y-3">
                  {orders.map((o) => (
                    <div key={String(o.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-mono font-bold text-[#26256C] tabular-nums">{String(o.protocol_number)} · {String(o.patient_name)}</p>
                        <p className="text-sm font-bold text-[#0C171A]">{String(o.exam_name)}</p>
                        <p className="text-[#666B68]">Status: <strong>{String(o.result_status || o.order_status)}</strong></p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {hasPerm('results:upload') ? (
                          <label className="px-3 py-2 rounded-lg border border-slate-300 bg-[#F2F7F5] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Enviar PDF criptografado</span>
                            <input
                              type="file"
                              accept="application/pdf"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadPdfResult(String(o.id), f);
                              }}
                            />
                          </label>
                        ) : null}
                        {hasPerm('results:validate') && o.result_id ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/results/${o.result_id}/validate`, { method: 'POST', body: JSON.stringify({ action: 'release' }) });
                                await loadTab('clinical');
                                notify('Laudo conferido e liberado pelo Responsável Técnico.');
                              }}
                              className="px-3 py-2 rounded-lg bg-[#15803D] text-white font-semibold"
                            >
                              Validar e liberar
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/results/${o.result_id}/validate`, { method: 'POST', body: JSON.stringify({ action: 'rectify', reason: 'Retificação técnica' }) });
                                await loadTab('clinical');
                                notify('Laudo marcado como Retificado.');
                              }}
                              className="px-3 py-2 rounded-lg border border-amber-300 text-amber-800 font-semibold"
                            >
                              Retificar
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
                  </>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* BLOG CMS */}
        {tab === 'blog' ? (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  if (blogEditor.id) {
                    await apiFetch(`/api/admin/blog/${blogEditor.id}`, { method: 'PUT', body: JSON.stringify(blogEditor) });
                    notify('Artigo atualizado e versão anterior salva.');
                  } else {
                    await apiFetch('/api/admin/blog', { method: 'POST', body: JSON.stringify(blogEditor) });
                    notify('Novo artigo criado.');
                  }
                  setBlogEditor({
                    id: '',
                    title: '',
                    slug: '',
                    excerpt: '',
                    content_html: '<p></p>',
                    category_id: 'bcat-exames',
                    cover_image_url: '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg',
                    status: 'draft',
                    technical_reviewer: 'Revisão Técnica Prontanálises',
                    tags: '',
                    scheduled_for: '',
                    meta_title: '',
                    meta_description: '',
                  });
                  setShowBlogPreview(false);
                  await loadTab('blog');
                  await refreshSiteData();
                } catch (err) {
                  fail(err, 'Erro ao salvar artigo do blog.');
                }
              }}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h1 className="text-2xl font-bold text-[#0C171A]">{blogEditor.id ? 'Editar Artigo' : 'Novo Artigo do Blog'}</h1>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowBlogPreview((v) => !v)}
                    className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-[#0C171A] hover:bg-slate-50"
                  >
                    {showBlogPreview ? 'Ocultar pré-visualização' : 'Pré-visualizar artigo'}
                  </button>
                  {blogEditor.id ? (
                    <button
                      type="button"
                      onClick={() =>
                        setBlogEditor({
                          ...blogEditor,
                          id: '',
                          title: '',
                          slug: '',
                          tags: '',
                          scheduled_for: '',
                          meta_title: '',
                          meta_description: '',
                        })
                      }
                      className="text-xs text-[#26256C] hover:underline"
                    >
                      Novo artigo
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input type="text" required placeholder="Título do artigo" value={blogEditor.title} onChange={(e) => setBlogEditor({ ...blogEditor, title: e.target.value })} className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <select value={blogEditor.status} onChange={(e) => setBlogEditor({ ...blogEditor, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="draft">Rascunho</option>
                  <option value="published">Publicado</option>
                  <option value="scheduled">Agendado</option>
                  <option value="archived">Arquivado</option>
                </select>
                <input type="text" placeholder="Slug da URL (opcional — gerado do título)" value={blogEditor.slug} onChange={(e) => setBlogEditor({ ...blogEditor, slug: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono" />
                <select value={blogEditor.category_id} onChange={(e) => setBlogEditor({ ...blogEditor, category_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  {blogData.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input type="text" placeholder="Tags (separadas por vírgula)" value={blogEditor.tags} onChange={(e) => setBlogEditor({ ...blogEditor, tags: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="text" placeholder="URL da imagem de capa" value={blogEditor.cover_image_url} onChange={(e) => setBlogEditor({ ...blogEditor, cover_image_url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="text" placeholder="Revisão técnica" value={blogEditor.technical_reviewer} onChange={(e) => setBlogEditor({ ...blogEditor, technical_reviewer: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="datetime-local" title="Agendar publicação (opcional)" value={blogEditor.scheduled_for} onChange={(e) => setBlogEditor({ ...blogEditor, scheduled_for: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>

              <input type="text" placeholder="Resumo curto (excerpt)" value={blogEditor.excerpt} onChange={(e) => setBlogEditor({ ...blogEditor, excerpt: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input type="text" placeholder="Meta Title (SEO)" value={blogEditor.meta_title} onChange={(e) => setBlogEditor({ ...blogEditor, meta_title: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input type="text" placeholder="Meta Description (SEO)" value={blogEditor.meta_description} onChange={(e) => setBlogEditor({ ...blogEditor, meta_description: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>

              {/* Rich Editor Formatting Toolbar (incl. Table support) */}
              <div className="flex flex-wrap gap-1.5 bg-[#F2F7F5] p-2 rounded-lg border border-slate-200 text-xs">
                <button type="button" onClick={() => insertRichSnippet('<h2>Subtítulo</h2>')} className="px-2.5 py-1 bg-white border border-slate-300 rounded font-bold">H2</button>
                <button type="button" onClick={() => insertRichSnippet('<p><strong>Texto em destaque</strong></p>')} className="px-2.5 py-1 bg-white border border-slate-300 rounded font-bold">Negrito</button>
                <button type="button" onClick={() => insertRichSnippet('<ul><li>Item 1</li><li>Item 2</li></ul>')} className="px-2.5 py-1 bg-white border border-slate-300 rounded">Lista</button>
                <button type="button" onClick={() => insertRichSnippet('<table><thead><tr><th>Exame</th><th>Orientação</th></tr></thead><tbody><tr><td>Hemograma</td><td>Sem jejum</td></tr></tbody></table>')} className="px-2.5 py-1 bg-white border border-slate-300 rounded">Inserir Tabela</button>
              </div>

              <textarea rows={7} required value={blogEditor.content_html} onChange={(e) => setBlogEditor({ ...blogEditor, content_html: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono" />

              {showBlogPreview ? (
                <div className="p-5 border border-[#26256C]/30 rounded-xl bg-[#F8FAFC] space-y-3">
                  <p className="text-xs font-bold uppercase text-[#26256C]">Pré-visualização sanitizada do artigo</p>
                  <h2 className="text-xl font-bold text-[#0C171A]">{blogEditor.title || 'Sem título'}</h2>
                  {blogEditor.excerpt ? <p className="text-sm text-[#666B68]">{blogEditor.excerpt}</p> : null}
                  <div
                    className="bg-white border border-slate-200 rounded-xl p-5 prose prose-slate max-w-none"
                    dangerouslySetInnerHTML={{ __html: sanitizeBlogHtml(blogEditor.content_html) }}
                  />
                </div>
              ) : null}

              <button type="submit" className="px-6 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-bold">
                {blogEditor.id ? 'Salvar alterações' : 'Salvar artigo'}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-lg font-bold text-[#0C171A]">Artigos Cadastrados</h2>
              {blogData.posts.map((p) => (
                <div key={String(p.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#0C171A]">{String(p.title)}</p>
                    <p className="text-[#666B68]">
                      {String(p.status)} · {String(p.category_name || 'Geral')}
                      {p.tags ? ` · Tags: ${String(p.tags)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setBlogEditor({
                          id: String(p.id),
                          title: String(p.title),
                          slug: String(p.slug),
                          excerpt: String(p.excerpt || ''),
                          content_html: String(p.content_html || ''),
                          category_id: String(p.category_id || 'bcat-exames'),
                          cover_image_url: String(p.cover_image_url || ''),
                          status: String(p.status || 'draft'),
                          technical_reviewer: String(p.technical_reviewer || ''),
                          tags: String(p.tags || ''),
                          scheduled_for: p.scheduled_for ? String(p.scheduled_for).slice(0, 16).replace(' ', 'T') : '',
                          meta_title: String(p.meta_title || ''),
                          meta_description: String(p.meta_description || ''),
                        });
                        const v = await apiFetch<{ versions: typeof blogVersions }>(`/api/admin/blog/${p.id}/versions`);
                        setBlogVersions(v.versions || []);
                      }}
                      className="px-3 py-1.5 rounded bg-[#26256C] text-white font-semibold"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/blog/${p.id}`, { method: 'DELETE' });
                        await loadTab('blog');
                        await refreshSiteData();
                      }}
                      className="text-red-700 hover:underline"
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              ))}
              {blogVersions.length > 0 ? (
                <div className="pt-3 border-t border-slate-200 text-xs text-[#666B68]">
                  Versões anteriores salvas: {blogVersions.length}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* BIBLIOTECA DE MÍDIA */}
        {tab === 'media' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0C171A]">Biblioteca de Mídia</h1>
                <p className="text-xs text-[#666B68]">Envie imagens PNG, JPEG ou WebP autenticadas com validação de cabeçalho binário.</p>
              </div>
              <input ref={mediaFileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUploadMedia} />
              <button type="button" onClick={() => mediaFileRef.current?.click()} className="px-4 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-bold inline-flex items-center gap-2">
                <Upload className="w-4 h-4" /> Enviar nova imagem
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {mediaItems.map((m) => (
                <div key={m.id} className="border border-slate-200 rounded-xl overflow-hidden bg-[#F8FAFC]">
                  <SafeImage src={m.url} alt={m.filename} className="w-full h-32 object-cover" />
                  <div className="p-3 space-y-1">
                    <p className="text-xs font-semibold truncate">{m.filename}</p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(m.url);
                        notify(`URL copiada: ${m.url}`);
                      }}
                      className="text-[11px] font-semibold text-[#26256C] hover:underline"
                    >
                      Copiar URL
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* MENSAGENS */}
        {tab === 'messages' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h1 className="text-2xl font-bold text-[#0C171A]">Mensagens do Formulário de Contato</h1>
            {messages.length === 0 ? (
              <p className="text-sm text-[#666B68]">Nenhuma mensagem recebida ainda.</p>
            ) : (
              <div className="space-y-3">
                {messages.map((m) => (
                  <div key={String(m.id)} className="p-4 border border-slate-200 rounded-xl space-y-2 text-xs">
                    <div className="flex flex-wrap justify-between gap-2">
                      <p className="font-bold text-sm text-[#0C171A]">{String(m.subject)}</p>
                      <span className="font-semibold text-[#26256C]">{String(m.status)}</span>
                    </div>
                    <p className="text-[#666B68]">{String(m.name)} ({String(m.email)}) {m.phone ? `· ${String(m.phone)}` : ''}</p>
                    <p className="text-sm text-[#0C171A]">{String(m.message)}</p>
                    {m.status !== 'Respondida' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/messages/${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'Respondida' }) });
                          await loadTab('messages');
                        }}
                        className="px-3 py-1.5 rounded bg-[#26256C] text-white font-semibold"
                      >
                        Marcar como respondida
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* USUÁRIOS E RBAC */}
        {tab === 'users' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <h1 className="text-2xl font-bold text-[#0C171A]">Usuários e Permissões (RBAC)</h1>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(newStaff) });
                  setNewStaff({ fullName: '', email: '', password: '', roleSlug: 'recepcionista' });
                  await loadTab('users');
                  notify('Usuário interno criado. MFA será exigido no primeiro login.');
                } catch (err) {
                  fail(err, 'Erro ao criar usuário.');
                }
              }}
              className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl"
            >
              <input type="text" required placeholder="Nome completo" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white" />
              <input type="email" required placeholder="E-mail" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white" />
              <input type="password" required minLength={10} placeholder="Senha forte inicial" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white" />
              <select value={newStaff.roleSlug} onChange={(e) => setNewStaff({ ...newStaff, roleSlug: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white">
                {usersData.roles.map((r) => <option key={r.id} value={r.slug}>{r.name}</option>)}
              </select>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold w-fit">Cadastrar usuário</button>
            </form>

            {issuedRecovery ? (
              <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-xs space-y-1">
                <p className="font-bold text-amber-900">Token temporário de recuperação ({issuedRecovery.expiresInMinutes} min) para {issuedRecovery.email}:</p>
                <p className="font-mono break-all select-all text-[#0C171A] bg-white p-2 rounded border border-amber-200">{issuedRecovery.token}</p>
                <p className="text-amber-800">Repasse este token ao titular por canal seguro para uso em /portal-do-paciente (Redefinir senha). Ele expira em 30 minutos e só pode ser usado uma vez.</p>
              </div>
            ) : null}

            <div className="space-y-2">
              {usersData.users.map((u) => (
                <div key={String(u.id)} className="p-4 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#0C171A]">{String(u.full_name || u.email)}</p>
                    <p className="text-[#666B68]">{String(u.email)} · Perfil: <strong>{String(u.role_slugs || 'nenhum')}</strong></p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch<{ email: string; token: string; expiresInMinutes: number }>(
                          `/api/admin/users/${u.id}/recovery-token`,
                          { method: 'POST' },
                        );
                        setIssuedRecovery(res);
                        notify('Token temporário de recuperação gerado.');
                      }}
                      className="px-3 py-1.5 rounded border border-slate-300 text-[#0C171A] font-semibold hover:bg-slate-50"
                    >
                      Gerar token de recuperação
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ is_active: !u.is_active }),
                        });
                        await loadTab('users');
                        notify(u.is_active ? 'Usuário desativado e sessões revogadas.' : 'Usuário reativado.');
                      }}
                      className={`px-3 py-1.5 rounded font-semibold ${u.is_active ? 'border border-red-300 text-red-700' : 'bg-emerald-700 text-white'}`}
                    >
                      {u.is_active ? 'Desativar e revogar sessões' : 'Reativar usuário'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* LGPD */}
        {tab === 'lgpd' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <h1 className="text-2xl font-bold text-[#0C171A]">Governança LGPD e Eventos de Segurança</h1>
            <div className="space-y-3">
              <h2 className="text-base font-bold">Solicitações de Titulares ({lgpdData.requests.length})</h2>
              {lgpdData.requests.map((r) => (
                <div key={String(r.id)} className="p-4 border border-slate-200 rounded-xl flex flex-wrap justify-between gap-3 text-xs">
                  <div>
                    <p className="font-mono font-bold text-[#26256C]">{String(r.protocol_code)} · {String(r.request_type)}</p>
                    <p className="font-semibold text-[#0C171A]">{String(r.requester_name)} ({String(r.requester_email)})</p>
                    <p className="text-[#666B68] mt-1">{String(r.details)}</p>
                  </div>
                  <select
                    value={String(r.status)}
                    onChange={async (e) => {
                      await apiFetch(`/api/admin/lgpd/requests/${r.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      await loadTab('lgpd');
                    }}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white h-fit"
                  >
                    <option value="Recebida">Recebida</option>
                    <option value="Em análise">Em análise</option>
                    <option value="Concluída">Concluída</option>
                  </select>
                </div>
              ))}
            </div>
            <div className="pt-4 border-t border-slate-200">
              <h2 className="text-base font-bold mb-2">Registros de Consentimento Recentes ({lgpdData.consents.length})</h2>
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs text-[#666B68]">
                {lgpdData.consents.map((c) => (
                  <div key={String(c.id)} className="p-2 bg-[#F8FAFC] rounded">
                    {String(c.subject_identifier)} · {String(c.purpose)} · {String(c.legal_basis)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* LOGS DE AUDITORIA */}
        {tab === 'audit' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h1 className="text-2xl font-bold text-[#0C171A]">Trilha de Auditoria Imutável</h1>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F2F7F5]">
                  <tr>
                    <th className="p-3">Data/Hora</th>
                    <th className="p-3">Operação</th>
                    <th className="p-3">Usuário</th>
                    <th className="p-3">Recurso</th>
                    <th className="p-3">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {auditLogs.map((l) => (
                    <tr key={String(l.id)}>
                      <td className="p-3 tabular-nums">{String(l.created_at)}</td>
                      <td className="p-3 font-mono font-semibold text-[#26256C]">{String(l.operation_type)}</td>
                      <td className="p-3">{String(l.user_email || 'anônimo')}</td>
                      <td className="p-3 font-mono">{String(l.resource)}</td>
                      <td className="p-3 font-semibold">{String(l.outcome)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* INTEGRAÇÕES E MODO DE RESULTADOS */}
        {tab === 'integrations' ? (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="text-2xl font-bold text-[#0C171A]">Modalidade de Resultados de Exames</h1>
              <p className="text-xs text-[#666B68] leading-relaxed">
                A Modalidade 1 direciona ao portal oficial externo ({siteSettings.results_portal_url}). Só ative a
                Modalidade 2 após validação técnica, clínica e jurídica formal do laboratório e habilitação de{' '}
                <code className="font-mono bg-slate-100 px-1 rounded">CLINICAL_MODULE_ENABLED=true</code> no servidor.
              </p>
              {!(siteData?.clinicalModuleEnabled || clinicalModuleEnabled) ? (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900">
                  Bloqueio preventivo ativo: <code className="font-mono">CLINICAL_MODULE_ENABLED=false</code> no servidor.
                  A Modalidade 2 permanece bloqueada até liberação explícita na infraestrutura.
                </div>
              ) : null}
              <div className="flex flex-wrap gap-3 items-center">
                <select
                  value={siteSettings.results_mode || 'external'}
                  onChange={(e) => setSiteSettings({ ...siteSettings, results_mode: e.target.value })}
                  className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="external">Modalidade 1 — Portal Oficial Externo (Padrão)</option>
                  <option value="internal" disabled={!(siteData?.clinicalModuleEnabled || clinicalModuleEnabled)}>
                    Modalidade 2 — Módulo Interno de Laudos Criptografados
                  </option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch('/api/admin/site-settings', {
                        method: 'PUT',
                        body: JSON.stringify({ settings: { results_mode: siteSettings.results_mode || 'external' } }),
                      });
                      await refreshSiteData();
                      notify('Modalidade de entrega de resultados atualizada.');
                    } catch (err) {
                      fail(err, 'Erro ao atualizar modalidade.');
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold"
                >
                  Aplicar modalidade
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-xl font-bold text-[#0C171A]">Integrações Externas e Endpoints</h2>
              <div className="space-y-3">
                {integrations.map((intg) => {
                  const cfgStatus = String(intg.config_status || (intg.endpoint_url ? 'Configurado' : 'Não configurado'));
                  const runStatus = String(intg.runtime_status || (intg.is_enabled ? 'Ativo' : 'Inativo'));
                  const cfgBadgeCls =
                    cfgStatus === 'Configurado'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : cfgStatus === 'Erro de configuração'
                        ? 'bg-red-50 text-red-800 border-red-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <div key={String(intg.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-sm text-[#0C171A]">{String(intg.name)}</p>
                          <span className={`px-2 py-0.5 rounded border font-semibold ${cfgBadgeCls}`}>{cfgStatus}</span>
                          <span className={`px-2 py-0.5 rounded border font-semibold ${runStatus === 'Ativo' ? 'bg-[#F2F7F5] text-[#26256C] border-[#26256C]/20' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                            {runStatus}
                          </span>
                        </div>
                        <p className="text-[#666B68]">{String(intg.category)} · {String(intg.status_details || intg.endpoint_url || 'Aguardando configuração de credencial')}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/integrations/${intg.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ ...intg, is_enabled: !intg.is_enabled }),
                          });
                          await loadTab('integrations');
                        }}
                        className={`px-3 py-1.5 rounded font-semibold shrink-0 ${intg.is_enabled ? 'bg-emerald-700 text-white' : 'border border-slate-300 text-[#0C171A]'}`}
                      >
                        {intg.is_enabled ? 'Ativa no painel' : 'Desativada'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* CONFIGURAÇÕES DO SISTEMA (10 Indicadores & 14 Áreas Operacionais) */}
        {tab === 'system' ? (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0C171A]">Configurações do Sistema</h1>
                <p className="text-xs text-[#666B68] mt-1">
                  Monitoramento em tempo real de infraestrutura, segurança, integrações e backups sem exposição de chaves ou senhas.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadTab('system')}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Atualizar painel
                </button>
                {(hasPerm('integrations:manage') || hasPerm('backups:manage')) ? (
                  <button
                    type="button"
                    disabled={diagRunning}
                    onClick={async () => {
                      setDiagRunning(true);
                      try {
                        const res = await apiFetch<NonNullable<typeof diagResult>>('/api/admin/system-diagnostics/run', { method: 'POST' });
                        setDiagResult(res);
                        await loadTab('system');
                        notify(`Diagnóstico concluído (${res.dbLatencyMs} ms no banco).`);
                      } catch (err) {
                        fail(err, 'Falha ao executar diagnóstico do sistema.');
                      } finally {
                        setDiagRunning(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Activity className="w-3.5 h-3.5" /> {diagRunning ? 'Executando...' : 'Executar diagnóstico do sistema'}
                  </button>
                ) : null}
              </div>
            </div>

            {diagResult ? (
              <div className="bg-[#F2F7F5] border border-[#26256C]/20 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <p className="text-[#666B68]">Último diagnóstico</p>
                  <p className="font-bold text-[#0C171A] mt-0.5 tabular-nums">{diagResult.checkedAt}</p>
                </div>
                <div>
                  <p className="text-[#666B68]">Latência do banco ({diagResult.driver})</p>
                  <p className="font-bold text-[#26256C] mt-0.5 tabular-nums">{diagResult.dbLatencyMs} ms</p>
                </div>
                <div>
                  <p className="text-[#666B68]">Escrita em armazenamento</p>
                  <p className="font-bold text-[#0C171A] mt-0.5">{diagResult.storageWriteOk ? 'Funcionando' : 'Erro de configuração'}</p>
                </div>
                <div>
                  <p className="text-[#666B68]">Backup disponível</p>
                  <p className="font-bold text-[#0C171A] mt-0.5">{diagResult.hasBackup ? 'Funcionando' : 'Não configurado'}</p>
                </div>
              </div>
            ) : null}

            {systemData ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
                  {Object.entries(systemData.indicators).map(([k, ind]) => {
                    const cls =
                      ind.status === 'Funcionando'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : ind.status === 'Erro de configuração'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : ind.status === 'Desativado'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200';
                    return (
                      <div key={k} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-[#0C171A]">{ind.label}</p>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${cls}`}>{ind.status}</span>
                        </div>
                        <p className="text-[11px] text-[#666B68] leading-snug break-words">{ind.detail}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                  {/* 1 & 2. Dados Institucionais + Site */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#0C171A]">1–2. Dados Institucionais & Site</h2>
                      {hasPerm('cms:manage') ? (
                        <button type="button" onClick={() => setTab('site')} className="text-[#26256C] font-semibold hover:underline">Editar</button>
                      ) : null}
                    </div>
                    <p><strong>Empresa:</strong> {systemData.areas.institutional.companyName}</p>
                    <p><strong>Endereço:</strong> {systemData.areas.institutional.address}</p>
                    <p><strong>Contato:</strong> {systemData.areas.institutional.phone} · WhatsApp {systemData.areas.institutional.whatsapp}</p>
                    <p><strong>E-mail:</strong> {systemData.areas.institutional.email}</p>
                    <p><strong>SEO Título:</strong> {systemData.areas.site.seoTitle}</p>
                  </div>

                  {/* 3. Banco de dados */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h2 className="text-base font-bold text-[#0C171A]">3. Banco de Dados e Migrações</h2>
                    <p><strong>Driver ativo:</strong> {systemData.areas.database.driver === 'mysql' ? 'MySQL / MariaDB (Hostinger)' : 'SQLite local (desenvolvimento)'}</p>
                    <p><strong>Trava em produção:</strong> {systemData.areas.database.strictMysqlInProd ? 'MySQL/MariaDB obrigatório em NODE_ENV=production' : 'Flexível'}</p>
                    <div className="space-y-1">
                      {systemData.areas.database.migrations.map((m) => (
                        <p key={m.version} className="font-mono text-[11px] text-[#666B68] bg-[#F8FAFC] px-2.5 py-1 rounded">
                          {m.version} · {m.applied_at}
                        </p>
                      ))}
                    </div>
                  </div>

                  {/* 4. Segurança */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#0C171A]">4. Segurança e Criptografia</h2>
                      {hasPerm('lgpd:manage') ? (
                        <button type="button" onClick={() => setTab('lgpd')} className="text-[#26256C] font-semibold hover:underline">LGPD</button>
                      ) : null}
                    </div>
                    <p><strong>SESSION_SECRET:</strong> {systemData.areas.security.sessionSecretConfigured ? 'Configurado (protegido no servidor)' : 'Não configurado'}</p>
                    <p><strong>CLINICAL_ENCRYPTION_KEY (AES-256-GCM):</strong> {systemData.areas.security.clinicalKeyConfigured ? 'Configurado (protegido no servidor)' : 'Não configurado'}</p>
                    <p><strong>MFA TOTP equipe interna:</strong> {systemData.areas.security.mfaRequiredForStaff ? 'Obrigatório' : 'Opcional'}</p>
                    <p><strong>Módulo clínico interno:</strong> {systemData.areas.security.clinicalModuleEnabled ? 'Habilitado' : 'Desativado (CLINICAL_MODULE_ENABLED=false)'}</p>
                    <p><strong>Trava pós-instalação (/install):</strong> {systemData.areas.security.installCompleted ? 'Bloqueada permanentemente (HTTP 410)' : 'Pendente de finalização'}</p>
                  </div>

                  {/* 5, 6, 7 & 8. Integrações, E-mail, WhatsApp & LIS */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#0C171A]">5–8. Integrações, E-mail, WhatsApp e Lab</h2>
                      {hasPerm('integrations:manage') ? (
                        <button type="button" onClick={() => setTab('integrations')} className="text-[#26256C] font-semibold hover:underline">Gerenciar</button>
                      ) : null}
                    </div>
                    <p><strong>Modalidade de resultados:</strong> {systemData.areas.institutional.resultsMode === 'internal' ? 'Modalidade 2 (Interno)' : `Modalidade 1 — Portal externo (${systemData.areas.institutional.resultsPortalUrl})`}</p>
                    <div className="space-y-1.5">
                      {systemData.areas.integrations.map((intg) => (
                        <div key={intg.id} className="flex items-center justify-between gap-2 p-2 rounded bg-[#F8FAFC] border border-slate-200">
                          <div>
                            <p className="font-semibold text-[#0C171A]">{intg.name}</p>
                            <p className="text-[11px] text-[#666B68]">{intg.details}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-white shrink-0">{intg.systemStatus}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 9 & 10. SEO e Armazenamento */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                    <h2 className="text-base font-bold text-[#0C171A]">9–10. SEO & Armazenamento Persistente</h2>
                    <p><strong>Google Search Console:</strong> {systemData.areas.site.gscConfigured ? 'Código verificado' : 'Não configurado'}</p>
                    <p><strong>Endpoints de indexação:</strong> <a href={systemData.areas.site.robotsUrl} target="_blank" rel="noreferrer" className="text-[#26256C] underline">robots.txt</a> · <a href={systemData.areas.site.sitemapUrl} target="_blank" rel="noreferrer" className="text-[#26256C] underline">sitemap.xml</a></p>
                    <p><strong>Armazenamento:</strong> {systemData.indicators.storage?.status} ({systemData.indicators.storage?.detail})</p>
                  </div>

                  {/* 11 & 13. Backups & Atualizações */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#0C171A]">11 & 13. Backups, Retenção e Atualizações</h2>
                      {hasPerm('backups:manage') ? (
                        <button type="button" onClick={() => setTab('backups')} className="text-[#26256C] font-semibold hover:underline">Abrir backups</button>
                      ) : null}
                    </div>
                    <p><strong>Total de backups:</strong> {systemData.areas.backups.total} · <strong>Retenção configurada:</strong> {systemData.areas.backups.retentionCount} arquivos</p>
                    <p><strong>Backup diário automático:</strong> {systemData.areas.backups.autoBackupEnabled ? 'Ativo' : 'Manual'}</p>
                    <p><strong>Versão da aplicação:</strong> v{systemData.areas.updates.appVersion} (Node.js {systemData.areas.updates.nodeVersion})</p>
                    <p><strong>Artefatos compilados:</strong> {systemData.areas.updates.buildArtifactsReady ? 'dist/ e dist-server/ presentes' : 'Modo desenvolvimento/preview'}</p>
                    <p><strong>Última implantação registrada:</strong> {systemData.areas.updates.lastUpdateAt || 'Sem registro'}</p>
                  </div>
                </div>

                {/* 12 & 14. Auditoria recente & Segurança */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#0C171A]">12 & 14. Auditoria Recente e Eventos de Segurança</h2>
                    {hasPerm('audit:read') ? (
                      <button type="button" onClick={() => setTab('audit')} className="text-[#26256C] font-semibold hover:underline">Ver log completo</button>
                    ) : null}
                  </div>
                  {systemData.areas.recentAudit.length === 0 ? (
                    <p className="text-[#666B68]">Sem registros de auditoria visíveis para este perfil.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {systemData.areas.recentAudit.map((a) => (
                        <div key={String(a.id)} className="p-2 bg-[#F8FAFC] rounded flex flex-wrap justify-between gap-2">
                          <span><strong className="font-mono text-[#26256C]">{String(a.operation_type)}</strong> · {String(a.user_email || 'sistema')} · {String(a.resource)}</span>
                          <span className="text-[#666B68] tabular-nums">{String(a.created_at)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-[#666B68]">Carregando diagnósticos do sistema...</div>
            )}
          </div>
        ) : null}

        {/* BACKUPS CRIPTOGRAFADOS */}
        {tab === 'backups' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-[#0C171A]">Backups Criptografados (AES-256-GCM)</h1>
                <p className="text-xs text-[#666B68]">Gere pacotes completos (banco de dados + mídias enviadas) e valide a integridade SHA-256 antes de arquivar.</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/admin/backups/create', { method: 'POST', body: JSON.stringify({ notes: 'Snapshot manual administrativo' }) });
                  await loadTab('backups');
                  notify('Backup completo criptografado criado com sucesso.');
                }}
                className="px-4 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-bold inline-flex items-center gap-2"
              >
                <Lock className="w-4 h-4" /> Gerar backup agora
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiFetch<{ retentionCount: number; autoBackupEnabled: boolean; prunedCount: number }>(
                    '/api/admin/backups/policy',
                    {
                      method: 'PUT',
                      body: JSON.stringify(backupPolicy),
                    },
                  );
                  await loadTab('backups');
                  notify(`Política salva (reter ${res.retentionCount} cópias${res.prunedCount ? `, ${res.prunedCount} antigos removidos` : ''}).`);
                } catch (err) {
                  fail(err, 'Erro ao atualizar política de backups.');
                }
              }}
              className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl flex flex-wrap items-end gap-4 text-xs"
            >
              <div>
                <label className="block font-semibold text-[#0C171A] mb-1">Retenção máxima de cópias (3 a 100)</label>
                <input
                  type="number"
                  min={3}
                  max={100}
                  value={backupPolicy.retentionCount}
                  onChange={(e) => setBackupPolicy((prev) => ({ ...prev, retentionCount: Number(e.target.value || 14) }))}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white w-36"
                />
              </div>
              <label className="flex items-center gap-2 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={backupPolicy.autoBackupEnabled}
                  onChange={(e) => setBackupPolicy((prev) => ({ ...prev, autoBackupEnabled: e.target.checked }))}
                />
                <span className="font-semibold text-[#0C171A]">Ativar rotina automática diária (24h enquanto servidor ativo)</span>
              </label>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white font-bold">
                Salvar política de retenção
              </button>
            </form>

            <div className="space-y-3">
              {backups.map((b) => (
                <div key={String(b.id)} className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-mono font-bold text-[#0C171A]">{String(b.filename)}</p>
                    <p className="text-[#666B68] font-mono">SHA-256: {String(b.sha256_hash).slice(0, 24)}...</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch<{ valid: boolean }>(`/api/admin/backups/${b.id}/verify`, { method: 'POST' });
                        notify(res.valid ? 'Integridade criptográfica e estrutura do backup verificados com sucesso!' : 'Falha na verificação!');
                      }}
                      className="px-3 py-1.5 rounded border border-slate-300 font-semibold inline-flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#26256C]" /> Verificar integridade
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadBackup(String(b.id), String(b.filename))}
                      className="px-3 py-1.5 rounded bg-[#26256C] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* MINHA CONTA E SESSÕES */}
        {tab === 'account' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <h1 className="text-2xl font-bold text-[#0C171A]">Minha Conta, Senha e Sessões Ativas</h1>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
                  setPwForm({ currentPassword: '', newPassword: '' });
                  notify('Senha alterada com sucesso.');
                } catch (err) {
                  fail(err, 'Erro ao alterar senha.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl"
            >
              <input type="password" required placeholder="Senha atual" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              <input type="password" required minLength={10} placeholder="Nova senha forte" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#26256C] text-white text-xs font-bold">Alterar senha</button>
            </form>

            <div className="space-y-2">
              <h2 className="text-base font-bold text-[#0C171A]">Sessões Ativas</h2>
              {sessions.map((s) => (
                <div key={s.id} className="p-3 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                  <span>{s.ip_address || 'IP'} · {s.user_agent?.slice(0, 60)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/auth/sessions/${s.id}`, { method: 'DELETE' });
                      await loadTab('account');
                    }}
                    className="text-red-700 hover:underline"
                  >
                    Revogar
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
