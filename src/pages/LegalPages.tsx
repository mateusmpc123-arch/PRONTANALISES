import React, { useState } from 'react';
import { CheckCircle2, Shield } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useSite } from '../context/SiteContext';

export function PrivacyPolicyPage() {
  const { siteData } = useSite();
  const s = siteData?.settings;
  return (
    <div className="bg-[#F8FAFC] py-14">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 space-y-6">
        <div>
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">Conformidade LGPD</p>
          <h1 className="text-3xl font-bold text-[#0C171A]">Política de Privacidade</h1>
          <p className="text-xs text-[#666B68] mt-1">
            Prontanálises Medicina Diagnóstica · São Miguel do Guaporé – RO
          </p>
        </div>

        <section className="space-y-3 text-sm text-[#334155] leading-relaxed">
          <h2 className="text-lg font-bold text-[#0C171A]">1. Controlador e Encarregado pelo Tratamento de Dados</h2>
          <p>
            A <strong>{s?.company_name || 'Prontanálises – Medicina Diagnóstica'}</strong>, sediada em{' '}
            {s?.address || 'Av. Capitão Silvio, 61 B – Centro'}, {s?.city || 'São Miguel do Guaporé'} –{' '}
            {s?.state_abbr || 'RO'}, trata dados pessoais e dados pessoais sensíveis referentes à saúde em conformidade
            com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD) e normas aplicáveis da vigilância
            sanitária e conselhos profissionais.
          </p>
          <p>
            Canal de atendimento sobre privacidade: <strong>{s?.email || 'prontanalises@gmail.com'}</strong> ou pelo
            formulário dedicado em nossa página de Canal LGPD.
          </p>
        </section>

        <section className="space-y-3 text-sm text-[#334155] leading-relaxed">
          <h2 className="text-lg font-bold text-[#0C171A]">2. Finalidades e Bases Legais</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Agendamento e atendimento:</strong> identificação mínima e retorno de confirmação (execução de
              procedimentos preliminares e tutela da saúde).
            </li>
            <li>
              <strong>Exames laboratoriais e consultas médicas:</strong> prestação de serviços de assistência à saúde,
              emissão de laudos e guarda legal de prontuário (Art. 7º, V e Art. 11, II, alíneas "a" e "f" da LGPD).
            </li>
            <li>
              <strong>Segurança da informação:</strong> registros de auditoria, autenticação multifator da equipe e
              prevenção a acessos indevidos (cumprimento de obrigação legal e legítimo interesse de segurança).
            </li>
          </ul>
        </section>

        <section className="space-y-3 text-sm text-[#334155] leading-relaxed">
          <h2 className="text-lg font-bold text-[#0C171A]">3. Proteção Técnica e Armazenamento</h2>
          <p>
            Adotamos criptografia de ponta em repouso para documentos laboratoriais e backups, controle estrito de
            acesso baseado em função (RBAC), bloqueio contra tentativas abusivas de acesso, links temporários para
            download de laudos e trilhas de auditoria imutáveis.
          </p>
        </section>

        <section className="space-y-3 text-sm text-[#334155] leading-relaxed">
          <h2 className="text-lg font-bold text-[#0C171A]">4. Direitos do Titular</h2>
          <p>
            Você pode solicitar confirmação da existência de tratamento, acesso aos dados, correção de dados
            incompletos ou desatualizados, informações sobre compartilhamento e revogação de consentimento (quando
            aplicável) utilizando nosso Canal de Solicitações LGPD. Documentos clínicos sujeitos à guarda obrigatória
            seguem os prazos mínimos estabelecidos pela legislação sanitária brasileira.
          </p>
        </section>
      </div>
    </div>
  );
}

export function CookiePolicyPage() {
  return (
    <div className="bg-[#F8FAFC] py-14">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 space-y-6">
        <h1 className="text-3xl font-bold text-[#0C171A]">Política de Cookies</h1>
        <p className="text-sm text-[#334155] leading-relaxed">
          Utilizamos cookies estritamente necessários para manter a segurança de sessão, proteção contra requisições
          forjadas (CSRF) e registro da sua escolha no banner de privacidade. Cookies analíticos opcionais permanecem
          desativados até que você forneça consentimento explícito.
        </p>
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F2F7F5] text-[#0C171A] text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Finalidade</th>
                <th className="px-4 py-3">Ativação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-[#666B68]">
              <tr>
                <td className="px-4 py-3 font-semibold text-[#0C171A]">Cookies essenciais</td>
                <td className="px-4 py-3">Sessão autenticada segura (HttpOnly), preferências de navegação e proteção</td>
                <td className="px-4 py-3">Sempre ativos</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-[#0C171A]">Cookies analíticos</td>
                <td className="px-4 py-3">Medição agregada de acessos ao site institucional (opcional)</td>
                <td className="px-4 py-3">Somente mediante consentimento</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function TermsOfUsePage() {
  return (
    <div className="bg-[#F8FAFC] py-14">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 space-y-6">
        <h1 className="text-3xl font-bold text-[#0C171A]">Termos de Uso</h1>
        <p className="text-sm text-[#334155] leading-relaxed">
          O conteúdo publicado neste site institucional e no blog tem finalidade exclusivamente informativa e não
          substitui consulta presencial, diagnóstico médico ou interpretação laboratorial individualizada.
        </p>
        <p className="text-sm text-[#334155] leading-relaxed">
          As solicitações enviadas pela página de agendamento passam por verificação de disponibilidade e confirmação
          pela recepção da Prontanálises Medicina Diagnóstica. O acesso à Área do Paciente e aos resultados é pessoal e
          intransferível.
        </p>
      </div>
    </div>
  );
}

export function LgpdPage() {
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [requestType, setRequestType] = useState<
    | 'Acesso aos dados'
    | 'Correção de dados'
    | 'Exclusão ou anonimização'
    | 'Informações sobre tratamento'
    | 'Revogação de consentimento'
  >('Acesso aos dados');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [protocol, setProtocol] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ protocolCode: string }>('/api/public/lgpd/request', {
        method: 'POST',
        body: JSON.stringify({ requesterName, requesterEmail, requesterPhone, requestType, details }),
      });
      setProtocol(res.protocolCode);
      setDetails('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao registrar solicitação LGPD.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] py-14">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-6">
        <div>
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">Direitos do Titular</p>
          <h1 className="text-3xl font-bold text-[#0C171A]">Canal de Atendimento LGPD</h1>
          <p className="text-sm text-[#666B68] mt-2 leading-relaxed">
            Exerça seus direitos previstos na Lei nº 13.709/2018 com protocolo de acompanhamento registrado.
          </p>
        </div>

        {protocol ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#15803D] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#0C171A]">Solicitação LGPD registrada</h2>
            <p className="text-sm text-[#666B68] mt-1">Protocolo para acompanhamento:</p>
            <p className="text-2xl font-mono font-bold text-[#26256C] mt-2 tabular-nums">{protocol}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
            {error ? (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Nome completo</label>
                <input
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">E-mail do titular</label>
                <input
                  type="email"
                  required
                  value={requesterEmail}
                  onChange={(e) => setRequesterEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Telefone (opcional)</label>
                <input
                  type="tel"
                  value={requesterPhone}
                  onChange={(e) => setRequesterPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0C171A] mb-1">Tipo de solicitação</label>
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value as typeof requestType)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="Acesso aos dados">Acesso aos dados</option>
                  <option value="Correção de dados">Correção de dados</option>
                  <option value="Exclusão ou anonimização">Exclusão ou anonimização</option>
                  <option value="Informações sobre tratamento">Informações sobre tratamento</option>
                  <option value="Revogação de consentimento">Revogação de consentimento</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0C171A] mb-1">Descrição detalhada</label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Descreva sua solicitação (mínimo 10 caracteres)"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Shield className="w-4 h-4" />
              {submitting ? 'Registrando...' : 'Registrar solicitação LGPD'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
