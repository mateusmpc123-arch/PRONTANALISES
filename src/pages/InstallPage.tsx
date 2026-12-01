import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Globe,
  KeyRound,
  Lock,
  Plug,
  Server,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSite } from '../context/SiteContext';

type InstallStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

interface InstallStatusResponse {
  locked: boolean;
  completed: boolean;
  unlocked?: boolean;
  adminCreated?: boolean;
  passcodeConfigured?: boolean;
  preConfigured?: {
    hasDbEnv: boolean;
    dbDriver: 'mysql' | 'sqlite';
    hasSessionSecret: boolean;
    hasClinicalKey: boolean;
    canPersistSecrets: boolean;
    nodeVersion: string;
    isProductionStrict: boolean;
  };
}

interface EnvCheck {
  id: string;
  label: string;
  status: 'Funcionando' | 'Não configurado' | 'Desativado' | 'Erro de configuração';
  detail: string;
}

const STEP_LABELS: Array<{ step: InstallStep; label: string }> = [
  { step: 1, label: 'Bem-vindo' },
  { step: 2, label: 'Ambiente' },
  { step: 3, label: 'Banco de dados' },
  { step: 4, label: 'Segurança' },
  { step: 5, label: 'Administrador' },
  { step: 6, label: 'Institucional' },
  { step: 7, label: 'Integrações' },
  { step: 8, label: 'Conclusão' },
];

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'Funcionando'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : status === 'Erro de configuração'
        ? 'bg-red-50 text-red-800 border-red-200'
        : status === 'Desativado'
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-slate-100 text-slate-700 border-slate-200';
  return <span className={`px-2.5 py-0.5 rounded border text-[11px] font-semibold ${cls}`}>{status}</span>;
}

export function InstallPage() {
  const { setSessionUser, refreshUser } = useAuth();
  const { refreshSiteData } = useSite();

  const [status, setStatus] = useState<InstallStatusResponse | null>(null);
  const [step, setStep] = useState<InstallStep>(1);
  const [installToken, setInstallToken] = useState<string>('');
  const [installCode, setInstallCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Step 2: Environment checks
  const [envChecks, setEnvChecks] = useState<EnvCheck[]>([]);
  const [detectedEnv, setDetectedEnv] = useState<{
    host: string;
    port: string;
    database: string;
    userConfigured: boolean;
    passwordConfigured: boolean;
    hasMysqlEnv: boolean;
    isProductionStrict: boolean;
    canPersistSecrets: boolean;
  } | null>(null);

  // Step 3: Database config
  const [dbMode, setDbMode] = useState<'mysql' | 'sqlite-local'>('mysql');
  const [dbHost, setDbHost] = useState('127.0.0.1');
  const [dbPort, setDbPort] = useState('3306');
  const [dbName, setDbName] = useState('');
  const [dbUser, setDbUser] = useState('');
  const [dbPass, setDbPass] = useState('');
  const [dbTestedOk, setDbTestedOk] = useState<string | null>(null);
  const [migrationResult, setMigrationResult] = useState<{
    driver: string;
    persistedDbNotice: string;
    migrations: Array<{ version: string; applied_at: string }>;
    counts: Record<string, number>;
  } | null>(null);

  // Step 4: Security
  const [secResult, setSecResult] = useState<{
    sessionSecretReady: boolean;
    clinicalKeyReady: boolean;
    bootstrapPasscodeReady: boolean;
    clinicalModuleEnabled: boolean;
    persistenceNotice: string;
  } | null>(null);

  // Step 5: Admin + MFA
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('prontanalises@gmail.com');
  const [adminPass, setAdminPass] = useState('');
  const [adminPassConfirm, setAdminPassConfirm] = useState('');
  const [mfaSetup, setMfaSetup] = useState<{
    token: string;
    mfaSecret: string;
    otpAuthUri: string;
    currentPreviewCode?: string;
    user: { id: string; email: string; fullName: string; roles: string[]; mfaEnabled: boolean; mfaVerified: boolean };
  } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaVerifiedDone, setMfaVerifiedDone] = useState(false);

  // Step 6: Institutional
  const [instSettings, setInstSettings] = useState<Record<string, string>>({});
  const [instSummary, setInstSummary] = useState<{
    doctors: Array<{ full_name: string; specialty_label: string; council_register: string }>;
    insuranceProviders: Array<{ name: string }>;
    examsCount: number;
    publishedPostsCount: number;
  } | null>(null);

  // Step 7: Optional Integrations
  const [gscCode, setGscCode] = useState('');

  // Step 8: Completion
  const [completionInfo, setCompletionInfo] = useState<{ adminEmail: string; driver: string } | null>(null);

  const installHeaders = installToken ? { 'X-Install-Token': installToken } : undefined;

  useEffect(() => {
    apiFetch<InstallStatusResponse>('/api/install/status')
      .then(async (res) => {
        setStatus(res);
        if (!res.locked && res.unlocked && res.adminCreated) {
          try {
            const inst = await apiFetch<{
              settings: Record<string, string>;
              summary: NonNullable<typeof instSummary>;
            }>('/api/install/institutional');
            setInstSettings(inst.settings);
            setInstSummary(inst.summary);
            setStep(6);
          } catch {
            // stay on step 1 if cookie expired
          }
        }
      })
      .catch(() => {
        setErrorMsg('Não foi possível consultar o estado inicial do instalador.');
      });
  }, []);

  const loadEnvironment = async (tokenOverride?: string) => {
    const hdrs = tokenOverride || installToken ? { 'X-Install-Token': tokenOverride || installToken } : undefined;
    const data = await apiFetch<{
      checks: EnvCheck[];
      detectedEnv: NonNullable<typeof detectedEnv>;
    }>('/api/install/environment', { headers: hdrs });
    setEnvChecks(data.checks);
    setDetectedEnv(data.detectedEnv);
    setDbHost(data.detectedEnv.host || '127.0.0.1');
    setDbPort(data.detectedEnv.port || '3306');
    if (data.detectedEnv.database) setDbName(data.detectedEnv.database);
    if (!data.detectedEnv.hasMysqlEnv && !data.detectedEnv.isProductionStrict) {
      setDbMode('sqlite-local');
    } else {
      setDbMode('mysql');
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ unlocked: boolean; installToken: string }>('/api/install/unlock', {
        method: 'POST',
        body: JSON.stringify({ installCode }),
      });
      setInstallToken(res.installToken);
      await loadEnvironment(res.installToken);
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Código de instalação inválido.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestDb = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setDbTestedOk(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/install/test-db', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({
          mode: dbMode,
          host: dbHost,
          port: Number(dbPort || 3306),
          database: dbName,
          user: dbUser,
          password: dbPass,
        }),
      });
      setDbTestedOk(res.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Falha na conexão com o banco de dados.');
    } finally {
      setBusy(false);
    }
  };

  const handleMigrateDb = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<NonNullable<typeof migrationResult>>('/api/install/migrate', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({
          mode: dbMode,
          host: dbHost,
          port: Number(dbPort || 3306),
          database: dbName,
          user: dbUser,
          password: dbPass,
        }),
      });
      setMigrationResult(res);
      setInfoMsg('Estrutura e conteúdos institucionais verificados sem sobrescrever dados existentes.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao executar migrações do banco.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSecurityStep = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<NonNullable<typeof secResult>>('/api/install/security', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({}),
      });
      setSecResult(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao configurar segurança automática.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (adminPass !== adminPassConfirm) {
      setErrorMsg('As senhas digitadas não conferem.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<NonNullable<typeof mfaSetup>>('/api/install/create-admin', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({
          fullName: adminName,
          email: adminEmail,
          password: adminPass,
          confirmPassword: adminPassConfirm,
        }),
      });
      setMfaSetup(res);
      setSessionUser({ ...res.user, permissions: [], isStaff: true }, res.token);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Falha ao cadastrar o Superadministrador.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiFetch('/api/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: mfaCode }),
      });
      await refreshUser();
      setMfaVerifiedDone(true);
      const inst = await apiFetch<{
        settings: Record<string, string>;
        summary: NonNullable<typeof instSummary>;
      }>('/api/install/institutional', { headers: installHeaders });
      setInstSettings(inst.settings);
      setInstSummary(inst.summary);
      setGscCode(inst.settings.gsc_verification || '');
      setStep(6);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Código MFA inválido.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmInstitutional = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiFetch('/api/install/institutional', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({ settings: instSettings }),
      });
      setStep(7);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao confirmar configurações institucionais.');
    } finally {
      setBusy(false);
    }
  };

  const handleIntegrationsStep = async (skipped: boolean) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiFetch('/api/install/integrations', {
        method: 'POST',
        headers: installHeaders,
        body: JSON.stringify({ skipped, gscVerification: skipped ? '' : gscCode }),
      });
      const done = await apiFetch<{ completed: boolean; locked: boolean; adminEmail: string; driver: string }>(
        '/api/install/complete',
        {
          method: 'POST',
          headers: installHeaders,
          body: JSON.stringify({}),
        },
      );
      setCompletionInfo({ adminEmail: done.adminEmail, driver: done.driver });
      setInstallToken('');
      await refreshSiteData();
      setStep(8);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao concluir a instalação.');
    } finally {
      setBusy(false);
    }
  };

  if (!status) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F7F5] p-6">
        <div className="w-80 h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  // Permanently locked after completion
  if (status.locked && step !== 8) {
    return (
      <div className="min-h-screen bg-[#F2F7F5] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center space-y-5">
          <img src="/images/original/pront-hor-2.png" alt="Prontanálises Medicina Diagnóstica" className="h-12 mx-auto object-contain" />
          <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-[#0C171A]">Instalação já concluída</h1>
          <p className="text-sm text-[#666B68] leading-relaxed">
            O assistente de instalação da Prontanálises Medicina Diagnóstica já foi finalizado e desativado
            permanentemente para proteger a segurança do sistema e dos dados de saúde.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link to="/" className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-[#0C171A] hover:bg-slate-50">
              Acessar meu site
            </Link>
            <Link to="/admin" className="px-5 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold">
              Acessar painel administrativo
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2F7F5] text-[#0C171A] py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Installer Header */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img src="/images/original/pront-hor-2.png" alt="Prontanálises" className="h-10 w-auto object-contain" />
            <div className="border-l border-slate-200 pl-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#26256C]">Assistente Protegido de Implantação</p>
              <p className="text-sm font-semibold text-[#0C171A]">Prontanálises Medicina Diagnóstica</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#666B68] tabular-nums">Etapa {step} de 8</span>
        </div>

        {/* Stepper */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm overflow-x-auto">
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 min-w-[640px]">
            {STEP_LABELS.map((item) => {
              const active = step === item.step;
              const done = step > item.step || (step === 8 && item.step === 8);
              return (
                <div
                  key={item.step}
                  className={`px-2.5 py-2 rounded-lg border text-center text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#26256C] text-white border-[#26256C]'
                      : done
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-50 text-[#666B68] border-slate-200'
                  }`}
                >
                  {item.step}. {item.label}
                </div>
              );
            })}
          </div>
        </div>

        {errorMsg ? (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {infoMsg ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        ) : null}

        {/* STEP 1: WELCOME + EXCLUSIVE INSTALL CODE */}
        {step === 1 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="text-center space-y-3">
              <img src="/images/original/pront-hor-2.png" alt="Prontanálises Medicina Diagnóstica" className="h-14 mx-auto object-contain" />
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0C171A]">
                Configuração inicial da Prontanálises Medicina Diagnóstica
              </h1>
              <p className="text-sm text-[#666B68] max-w-2xl mx-auto leading-relaxed">
                Este assistente verifica o ambiente Node.js, valida a conexão com o banco de dados, aplica migrações
                seguras sem sobrescrever conteúdos existentes e cria o primeiro Superadministrador com autenticação
                multifator (MFA).
              </p>
            </div>

            {status.passcodeConfigured === false ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1.5 leading-relaxed">
                <p className="font-bold">Código de instalação não configurado no servidor</p>
                <p>
                  Por segurança, visitantes públicos não podem inicializar o sistema. Configure a variável{' '}
                  <code className="font-mono bg-white px-1.5 py-0.5 rounded">ADMIN_BOOTSTRAP_PASSCODE</code> (mínimo 16
                  caracteres) nas variáveis de ambiente do hPanel da Hostinger e reinicie a aplicação antes de prosseguir.
                </p>
              </div>
            ) : null}

            <form onSubmit={handleUnlock} className="max-w-md mx-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0C171A] mb-1.5">
                  Código exclusivo de instalação (ADMIN_BOOTSTRAP_PASSCODE)
                </label>
                <input
                  type="password"
                  required
                  disabled={status.passcodeConfigured === false}
                  value={installCode}
                  onChange={(e) => setInstallCode(e.target.value)}
                  placeholder="Informe o código configurado no servidor"
                  className="w-full px-4 py-3 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy || status.passcodeConfigured === false}
                className="w-full py-3.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {busy ? 'Validando acesso...' : 'Iniciar instalação'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : null}

        {/* STEP 2: ENVIRONMENT VERIFICATION */}
        {step === 2 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <Server className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 2 — Verificação automática do ambiente</h2>
                <p className="text-xs text-[#666B68]">Diagnóstico em tempo real de runtime, permissões, segurança e conectividade.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {envChecks.map((chk) => (
                <div key={chk.id} className="p-4 border border-slate-200 rounded-xl bg-[#F8FAFC] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0C171A]">{chk.label}</span>
                    <StatusBadge status={chk.status} />
                  </div>
                  <p className="text-xs text-[#666B68] leading-relaxed">{chk.detail}</p>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => loadEnvironment()}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#0C171A]"
              >
                Reverificar ambiente
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center gap-2"
              >
                Continuar para Banco de dados <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 3: DATABASE & AUTO-MIGRATION */}
        {step === 3 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <Database className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 3 — Banco de dados e migrações</h2>
                <p className="text-xs text-[#666B68]">
                  Configure apenas os campos que não foram detectados automaticamente pelo ambiente da hospedagem.
                </p>
              </div>
            </div>

            {detectedEnv?.hasMysqlEnv ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                Credenciais MySQL já detectadas nas variáveis de ambiente da hospedagem (Host: <strong>{detectedEnv.host}</strong> ·
                Banco: <strong>{detectedEnv.database}</strong>). Você pode testar a conexão e aplicar as migrações diretamente.
              </div>
            ) : null}

            {!detectedEnv?.isProductionStrict ? (
              <div className="flex flex-wrap gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setDbMode('mysql')}
                  className={`px-3.5 py-2 rounded-lg border font-semibold ${dbMode === 'mysql' ? 'bg-[#26256C] text-white border-[#26256C]' : 'border-slate-300 text-[#0C171A]'}`}
                >
                  MySQL / MariaDB (Hostinger)
                </button>
                <button
                  type="button"
                  onClick={() => setDbMode('sqlite-local')}
                  className={`px-3.5 py-2 rounded-lg border font-semibold ${dbMode === 'sqlite-local' ? 'bg-[#26256C] text-white border-[#26256C]' : 'border-slate-300 text-[#0C171A]'}`}
                >
                  SQLite local (apenas desenvolvimento/preview)
                </button>
              </div>
            ) : null}

            {dbMode === 'mysql' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Servidor do banco (DB_HOST)</label>
                  <input
                    type="text"
                    value={dbHost}
                    onChange={(e) => setDbHost(e.target.value)}
                    placeholder="127.0.0.1"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Porta (DB_PORT)</label>
                  <input
                    type="number"
                    value={dbPort}
                    onChange={(e) => setDbPort(e.target.value)}
                    placeholder="3306"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Nome do banco (DB_NAME)</label>
                  <input
                    type="text"
                    value={dbName}
                    onChange={(e) => setDbName(e.target.value)}
                    placeholder={detectedEnv?.hasMysqlEnv ? 'Detectado via ambiente' : 'u123456_prontanalises'}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Usuário do banco (DB_USER)</label>
                  <input
                    type="text"
                    value={dbUser}
                    onChange={(e) => setDbUser(e.target.value)}
                    placeholder={detectedEnv?.userConfigured ? 'Configurado no ambiente (opcional alterar)' : 'u123456_pront'}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Senha do banco (DB_PASSWORD)</label>
                  <input
                    type="password"
                    value={dbPass}
                    onChange={(e) => setDbPass(e.target.value)}
                    placeholder={detectedEnv?.passwordConfigured ? 'Já definida no ambiente (preencha apenas se quiser testar outra)' : 'Senha do MySQL'}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs text-[#666B68]">
                Modo desenvolvimento/preview selecionado: o banco SQLite local será validado sem necessidade de MySQL externo.
              </div>
            )}

            {dbTestedOk ? (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">
                {dbTestedOk}
              </div>
            ) : null}

            {migrationResult ? (
              <div className="p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 space-y-2 text-xs">
                <p className="font-bold text-[#0C171A]">Migrações versionadas aplicadas ({migrationResult.driver}):</p>
                <p className="text-[#666B68]">{migrationResult.persistedDbNotice}</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 tabular-nums">
                  <span>Exames importados: <strong>{migrationResult.counts.exams}</strong></span>
                  <span>Serviços: <strong>{migrationResult.counts.services}</strong></span>
                  <span>Profissionais: <strong>{migrationResult.counts.doctors}</strong></span>
                  <span>Convênios: <strong>{migrationResult.counts.insuranceProviders}</strong></span>
                  <span>Artigos publicados: <strong>{migrationResult.counts.publishedPosts}</strong></span>
                  <span>Configurações: <strong>{migrationResult.counts.settings}</strong></span>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-between gap-3 pt-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleTestDb}
                  className="px-4 py-2.5 rounded-lg border border-[#26256C] text-[#26256C] text-xs font-bold hover:bg-[#F2F7F5]"
                >
                  Testar conexão
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleMigrateDb}
                  className="px-5 py-2.5 rounded-lg bg-[#0C171A] text-white text-xs font-bold"
                >
                  Criar tabelas e importar conteúdo
                </button>
              </div>
              <button
                type="button"
                disabled={!migrationResult}
                onClick={async () => {
                  await handleRunSecurityStep();
                  setStep(4);
                }}
                className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
              >
                Avançar para Segurança <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 4: AUTOMATIC SECURITY */}
        {step === 4 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 4 — Segurança automática</h2>
                <p className="text-xs text-[#666B68]">
                  Chaves geradas no servidor com <code className="font-mono">crypto.randomBytes</code> sem exposição ao navegador.
                </p>
              </div>
            </div>

            {secResult ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="font-bold">SESSION_SECRET</span>
                    <StatusBadge status={secResult.sessionSecretReady ? 'Funcionando' : 'Não configurado'} />
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="font-bold">CLINICAL_ENCRYPTION_KEY (AES-256-GCM)</span>
                    <StatusBadge status={secResult.clinicalKeyReady ? 'Funcionando' : 'Não configurado'} />
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="font-bold">ADMIN_BOOTSTRAP_PASSCODE</span>
                    <StatusBadge status={secResult.bootstrapPasscodeReady ? 'Funcionando' : 'Não configurado'} />
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="font-bold">CLINICAL_MODULE_ENABLED=false</span>
                    <StatusBadge status={!secResult.clinicalModuleEnabled ? 'Funcionando' : 'Desativado'} />
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 text-[#0C171A] leading-relaxed">
                  {secResult.persistenceNotice}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy || !secResult?.sessionSecretReady || !secResult?.clinicalKeyReady}
                onClick={() => setStep(5)}
                className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
              >
                Continuar para Administrador <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 5: SUPERADMIN CREATION + MFA */}
        {step === 5 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <UserCheck className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 5 — Criação do administrador e MFA</h2>
                <p className="text-xs text-[#666B68]">
                  Após o cadastro inicial, o código de instalação é invalidado para impedir criação simultânea ou duplicada.
                </p>
              </div>
            </div>

            {!mfaSetup ? (
              <form onSubmit={handleCreateAdmin} className="space-y-4 max-w-lg">
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Nome completo</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Nome do responsável administrativo"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">E-mail administrativo</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="prontanalises@gmail.com"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">
                    Senha forte (mín. 10 caracteres, maiúscula, minúscula, número e símbolo)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={adminPass}
                    onChange={(e) => setAdminPass(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Confirmação da senha</label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={adminPassConfirm}
                    onChange={(e) => setAdminPassConfirm(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold disabled:opacity-50"
                >
                  {busy ? 'Criando administrador...' : 'Criar administrador e gerar MFA'}
                </button>
              </form>
            ) : !mfaVerifiedDone ? (
              <form onSubmit={handleVerifyMfa} className="space-y-4 max-w-lg">
                <div className="p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 space-y-2 text-xs">
                  <p className="font-bold text-[#0C171A] flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-[#26256C]" /> Configure seu autenticador TOTP (Google Authenticator / Authy):
                  </p>
                  <p className="font-mono bg-white p-2.5 rounded border border-slate-200 break-all">
                    Chave secreta: <strong>{mfaSetup.mfaSecret}</strong>
                  </p>
                  {mfaSetup.currentPreviewCode ? (
                    <p className="font-mono text-[#26256C]">
                      Código atual (ambiente não-produção): <strong>{mfaSetup.currentPreviewCode}</strong>
                    </p>
                  ) : null}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">Código TOTP de 6 dígitos</label>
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
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold"
                >
                  Validar MFA e continuar
                </button>
              </form>
            ) : null}
          </div>
        ) : null}

        {/* STEP 6: INSTITUTIONAL DATA */}
        {step === 6 ? (
          <form onSubmit={handleConfirmInstitutional} className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <Globe className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 6 — Configurações institucionais preservadas</h2>
                <p className="text-xs text-[#666B68]">
                  Dados carregados automaticamente da base oficial da Prontanálises Medicina Diagnóstica.
                </p>
              </div>
            </div>

            {instSummary ? (
              <div className="p-4 rounded-xl bg-[#F2F7F5] border border-slate-200 text-xs space-y-1.5">
                <p className="font-bold text-[#0C171A]">Conteúdo oficial preservado:</p>
                <p>Corpo clínico ({instSummary.doctors.length}): {instSummary.doctors.map((d) => `${d.full_name} (${d.council_register})`).join(' · ')}</p>
                <p>Convênios ({instSummary.insuranceProviders.length}): {instSummary.insuranceProviders.map((i) => i.name).join(', ')}</p>
                <p>Catálogo ativo: {instSummary.examsCount} exames/procedimentos · Blog: {instSummary.publishedPostsCount} artigos publicados</p>
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                ['company_name', 'Nome da clínica'],
                ['address', 'Endereço'],
                ['phone_primary', 'Telefone fixo'],
                ['phone_whatsapp', 'WhatsApp'],
                ['email', 'E-mail oficial'],
                ['opening_hours', 'Horário de funcionamento'],
                ['instagram_url', 'Instagram'],
                ['facebook_url', 'Facebook'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-xs font-semibold text-[#0C171A] mb-1">{label}</label>
                  <input
                    type="text"
                    value={instSettings[key] || ''}
                    onChange={(e) => setInstSettings((prev) => ({ ...prev, [key]: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center gap-2"
              >
                Confirmar dados institucionais <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        ) : null}

        {/* STEP 7: OPTIONAL INTEGRATIONS */}
        {step === 7 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <Plug className="w-6 h-6 text-[#26256C]" />
              <div>
                <h2 className="text-xl font-bold text-[#0C171A]">Etapa 7 — Integrações opcionais</h2>
                <p className="text-xs text-[#666B68]">
                  Nenhuma dessas integrações é obrigatória. Você pode concluir a instalação agora e configurá-las depois no painel.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                ['E-mail SMTP', 'Não configurado', 'Configurado via variáveis SMTP_* na Hostinger quando desejar envios automáticos.'],
                ['WhatsApp Business API', 'Não configurado', 'Os botões oficiais wa.me já funcionam sem API externa.'],
                ['API Laboratorial (LIS)', 'Desativado', 'Portal externo oficial mantido ativo (CLINICAL_MODULE_ENABLED=false).'],
                ['Gemini AI (Opcional)', 'Desativado', 'O site e o painel não dependem de inteligência artificial.'],
              ].map(([name, st, desc]) => (
                <div key={name} className="p-4 border border-slate-200 rounded-xl bg-[#F8FAFC] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0C171A]">{name}</span>
                    <StatusBadge status={st} />
                  </div>
                  <p className="text-[#666B68]">{desc}</p>
                </div>
              ))}
            </div>

            <div className="max-w-md">
              <label className="block text-xs font-semibold text-[#0C171A] mb-1">
                Google Search Console (código de verificação — opcional)
              </label>
              <input
                type="text"
                value={gscCode}
                onChange={(e) => setGscCode(e.target.value)}
                placeholder="Deixe vazio para configurar depois"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div className="flex flex-wrap justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleIntegrationsStep(true)}
                className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-[#0C171A] hover:bg-slate-50"
              >
                Configurar posteriormente
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleIntegrationsStep(false)}
                className="px-6 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center gap-2"
              >
                Salvar e concluir instalação <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 8: COMPLETION */}
        {step === 8 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center space-y-6">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-[#0C171A]">Instalação concluída com sucesso!</h2>
              <p className="text-sm text-[#666B68] max-w-xl mx-auto leading-relaxed">
                O banco de dados ({completionInfo?.driver || 'ativo'}), o Superadministrador ({completionInfo?.adminEmail}),
                a autenticação multifator e todas as configurações institucionais foram persistidos. A rota pública{' '}
                <code className="font-mono">/install</code> e o código de instalação foram permanentemente desativados.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-4 pt-2">
              <Link
                to="/"
                className="px-6 py-3 rounded-lg border border-slate-300 text-sm font-bold text-[#0C171A] hover:bg-slate-50"
              >
                Acessar meu site
              </Link>
              <Link
                to="/admin"
                className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold"
              >
                Acessar painel administrativo
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
