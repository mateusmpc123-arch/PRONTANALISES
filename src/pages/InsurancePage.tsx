import { Link } from 'react-router-dom';
import { CheckCircle2, PhoneCall } from 'lucide-react';
import { useSite } from '../context/SiteContext';
import { SafeImage } from '../components/SafeImage';

export function InsurancePage() {
  const { siteData } = useSite();
  const providers = siteData?.insuranceProviders || [];
  const s = siteData?.settings;

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Convênios e Parcerias</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-4">
            Convênios atendidos na Prontanálises Medicina Diagnóstica
          </h1>
          <p className="text-base text-[#666B68] max-w-3xl leading-relaxed">
            Confira as instituições e convênios confirmados para atendimento de exames laboratoriais e consultas
            médicas em São Miguel do Guaporé – RO.
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {providers.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center text-center justify-between gap-4"
            >
              <div className="h-24 w-full flex items-center justify-center bg-[#F8FAFC] rounded-lg p-3">
                <SafeImage
                  src={p.logo_url}
                  alt={`Logo ${p.name}`}
                  className="max-h-16 w-auto object-contain"
                  fallbackTitle={p.name}
                />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0C171A]">{p.name}</h2>
                {p.description ? (
                  <p className="text-xs text-[#666B68] mt-1 leading-relaxed">{p.description}</p>
                ) : null}
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26256C]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Convênio confirmado
              </span>
            </div>
          ))}
        </div>

        <div className="mt-12 bg-white border border-slate-200 rounded-2xl p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-[#0C171A] mb-2">
              Atendimento particular e cobertura específica de procedimentos
            </h2>
            <p className="text-sm text-[#666B68] leading-relaxed">
              Alguns exames especializados ou pacotes empresariais podem exigir autorização prévia da instituição
              conveniada. Consulte nossa recepção pelo telefone{' '}
              <span className="font-semibold text-[#0C171A] tabular-nums">{s?.phone_primary || '(69) 3642-2029'}</span>{' '}
              ou envie sua dúvida pelo formulário de contato.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/contato"
              className="px-5 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2"
            >
              <PhoneCall className="w-4 h-4" />
              Confirmar cobertura
            </Link>
            <Link
              to="/agendar"
              className="px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0C171A] text-sm font-semibold transition-colors"
            >
              Agendar atendimento
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
