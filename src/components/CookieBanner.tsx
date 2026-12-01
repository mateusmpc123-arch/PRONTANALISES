import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Cookie, Settings2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

const CONSENT_KEY = 'prontanalises_cookie_consent_v1';

export function CookieBanner() {
  const location = useLocation();
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  const isPrivateArea =
    location.pathname.startsWith('/portal-do-paciente') ||
    location.pathname.startsWith('/admin');

  useEffect(() => {
    if (isPrivateArea) {
      setVisible(false);
      return;
    }
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, [isPrivateArea]);

  if (isPrivateArea || !visible) return null;

  async function saveChoice(analytics: boolean) {
    const payload = { essential: true, analytics, savedAt: new Date().toISOString() };
    try {
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage failure
    }
    setVisible(false);
    setCustomizing(false);
    try {
      await apiFetch('/api/public/consent', {
        method: 'POST',
        body: JSON.stringify({ preferences: { essential: true, analytics } }),
      });
    } catch {
      // non-blocking consent audit
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Preferências de cookies e privacidade"
      className="fixed bottom-16 md:bottom-4 left-4 right-4 md:left-6 md:max-w-xl z-40 bg-white border border-slate-200 rounded-xl shadow-lg p-5 text-[#0C171A]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#F2F7F5] text-[#26256C] flex items-center justify-center shrink-0">
            <Cookie className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0C171A]">Privacidade e Cookies</h2>
            <p className="text-xs text-[#666B68]">Lei Geral de Proteção de Dados (LGPD)</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveChoice(false)}
          className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
          aria-label="Recusar cookies opcionais e fechar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-[#666B68]">
        Utilizamos cookies essenciais para segurança, autenticação e funcionamento do site. Cookies opcionais de
        desempenho permanecem desativados até sua autorização. Saiba mais em nossa{' '}
        <Link to="/cookies" className="text-[#26256C] font-semibold underline">
          Política de Cookies
        </Link>{' '}
        e{' '}
        <Link to="/privacidade" className="text-[#26256C] font-semibold underline">
          Política de Privacidade
        </Link>
        .
      </p>

      {customizing ? (
        <div className="mt-4 pt-3 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <div>
              <p className="font-semibold text-[#0C171A]">Cookies essenciais e de segurança</p>
              <p className="text-[#666B68]">Necessários para sessões autenticadas e proteção contra fraudes.</p>
            </div>
            <span className="text-xs font-semibold text-[#26256C]">Sempre ativos</span>
          </div>

          <label className="flex items-center justify-between text-xs cursor-pointer">
            <div>
              <p className="font-semibold text-[#0C171A]">Cookies opcionais de análise</p>
              <p className="text-[#666B68]">Nunca utilizados em áreas de pacientes ou resultados.</p>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#26256C]"
            />
          </label>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => saveChoice(analyticsEnabled)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#26256C] hover:bg-[#1B1A52] rounded-lg transition-colors whitespace-nowrap"
            >
              Salvar preferências
            </button>
            <button
              type="button"
              onClick={() => setCustomizing(false)}
              className="px-3 py-2 text-xs font-medium text-[#666B68] hover:text-[#0C171A] rounded-lg"
            >
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => saveChoice(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#26256C] hover:bg-[#1B1A52] rounded-lg transition-colors whitespace-nowrap"
          >
            Aceitar opcionais
          </button>
          <button
            type="button"
            onClick={() => saveChoice(false)}
            className="px-4 py-2 text-xs font-semibold text-[#0C171A] bg-[#F2F7F5] hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Recusar opcionais
          </button>
          <button
            type="button"
            onClick={() => setCustomizing(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#26256C] hover:bg-[#F2F7F5] rounded-lg transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Personalizar preferências
          </button>
        </div>
      )}
    </div>
  );
}
