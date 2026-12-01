import { Link } from 'react-router-dom';
import { ExternalLink, FileCheck2, Lock, ShieldCheck, UserCircle2 } from 'lucide-react';
import { useSite } from '../context/SiteContext';

export function ResultsPage() {
  const { siteData } = useSite();
  const s = siteData?.settings;
  const portalUrl = s?.results_portal_url || 'https://www.laboratorioprontanalises.com.br/';
  const isInternalMode = Boolean(siteData?.clinicalModuleEnabled) && s?.results_mode === 'internal';

  return (
    <div className="bg-[#F8FAFC] py-14">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
        <div>
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
            Resultados de Exames
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">
            Acesse o resultado do seu exame com segurança
          </h1>
          <p className="text-base text-[#666B68] leading-relaxed">
            Seus laudos laboratoriais são protegidos por controle de acesso individual. Utilize o canal oficial abaixo
            para consultar seus exames liberados.
          </p>
        </div>

        {/* Modalidade 1: Portal Oficial Ativo */}
        <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#26256C]">
                <ShieldCheck className="w-4 h-4" />
                <span>Canal Oficial de Laudos — Modalidade Ativa</span>
              </div>
              <h2 className="text-2xl font-bold text-[#0C171A]">Portal de Resultados Prontanálises</h2>
              <p className="text-sm text-[#666B68] leading-relaxed">
                O sistema oficial do laboratório (<strong>{portalUrl}</strong>) realiza a autenticação com o usuário e
                senha informados no seu comprovante de atendimento.
              </p>
            </div>

            <a
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-4 rounded-xl bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
            >
              <span>Acessar Portal de Resultados</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* Portal do Paciente (Modalidade 2 / Acompanhamento) */}
        <div className="bg-[#F2F7F5] border border-slate-200 rounded-2xl p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#26256C]">
                <Lock className="w-4 h-4" />
                <span>Área do Paciente Prontanálises</span>
              </div>
              <h2 className="text-xl font-bold text-[#0C171A]">
                {isInternalMode
                  ? 'Portal integrado de laudos criptografados ativo'
                  : 'Gerencie agendamentos e acompanhe seu atendimento'}
              </h2>
              <p className="text-sm text-[#666B68] leading-relaxed">
                {isInternalMode
                  ? 'Entre no Portal do Paciente para visualizar seus laudos liberados pelo responsável técnico, baixar PDFs com link temporário e gerenciar seus agendamentos.'
                  : 'No Portal do Paciente você acompanha seus agendamentos, atualiza seu cadastro e acessa solicitações LGPD. A entrega direta de PDFs nesta área só é habilitada após validação técnica e jurídica da direção do laboratório.'}
              </p>
            </div>

            <Link
              to="/portal-do-paciente"
              className="px-6 py-3.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#0C171A] text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0"
            >
              <UserCircle2 className="w-4 h-4 text-[#26256C]" />
              <span>Entrar no Portal do Paciente</span>
            </Link>
          </div>
        </div>

        {/* Dúvidas */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileCheck2 className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[#666B68]">
              Perdeu seu protocolo ou senha do comprovante de coleta? Entre em contato com nossa recepção pelo telefone{' '}
              <strong className="text-[#0C171A] tabular-nums">{s?.phone_primary || '(69) 3642-2029'}</strong>.
            </p>
          </div>
          <Link to="/contato" className="text-xs font-semibold text-[#26256C] hover:underline whitespace-nowrap">
            Falar com atendimento
          </Link>
        </div>
      </div>
    </div>
  );
}
