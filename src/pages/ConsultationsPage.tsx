import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, CheckCircle2, Clock, Phone, Stethoscope } from 'lucide-react';
import { useSite } from '../context/SiteContext';
import { SafeImage } from '../components/SafeImage';

export function ConsultationsPage() {
  const { siteData } = useSite();
  const s = siteData?.settings;
  const specialties = siteData?.specialties || [];
  const doctors = siteData?.doctors || [];

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Consultas Médicas</p>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-4">
              Atendimento médico com escuta atenta, avaliação clínica e integração diagnóstica
            </h1>
            <p className="text-base text-[#666B68] leading-relaxed mb-7">
              Na Prontanálises Medicina Diagnóstica, oferecemos consultas médicas e exames complementares em São Miguel
              do Guaporé – RO, facilitando a prevenção, o acompanhamento contínuo e a conduta clínica segura.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/agendar?tipo=Consulta+M%C3%A9dica"
                className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2"
              >
                <CalendarCheck className="w-4 h-4" />
                Agendar consulta médica
              </Link>
              <Link
                to="/corpo-clinico"
                className="px-6 py-3 rounded-lg bg-white border border-slate-300 text-[#0C171A] hover:bg-slate-50 text-sm font-semibold transition-colors"
              >
                Conhecer corpo clínico
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <SafeImage
                src="/images/original/B7706g4585af6tsZx8nN-1275x795.jpg"
                alt="Atendimento médico na Prontanálises Medicina Diagnóstica"
                className="w-full h-64 object-cover rounded-xl"
                fallbackTitle="Consultas Médicas"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Especialidades */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Áreas de Atendimento</p>
          <h2 className="text-3xl font-bold text-[#0C171A] mb-3">Especialidades e procedimentos confirmados</h2>
          <p className="text-sm sm:text-base text-[#666B68]">
            Informações sujeitas à agenda médica semanal. Nossa equipe confirma a disponibilidade no momento do
            agendamento.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {specialties.map((spec) => (
            <div key={spec.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-[#F2F7F5] text-[#26256C] flex items-center justify-center mb-4">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold text-[#0C171A] mb-2">{spec.name}</h3>
                <p className="text-sm text-[#666B68] leading-relaxed">{spec.description}</p>
              </div>
              <Link
                to={`/agendar?tipo=Consulta+M%C3%A9dica&item=${encodeURIComponent(spec.name)}`}
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#26256C] hover:text-[#1B1A52]"
              >
                Solicitar agendamento <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Profissionais em destaque */}
      {doctors.length > 0 ? (
        <section className="bg-white border-y border-slate-200 py-16">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">Equipe Médica</p>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0C171A]">Profissionais em atendimento</h2>
              </div>
              <Link to="/corpo-clinico" className="text-sm font-semibold text-[#26256C] hover:underline inline-flex items-center gap-1.5">
                Ver detalhes completos <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {doctors.map((doc) => (
                <div key={doc.id} className="border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row gap-5 items-start bg-[#F8FAFC]">
                  <SafeImage
                    src={doc.photo_url || undefined}
                    alt={doc.full_name}
                    className="w-28 h-28 rounded-xl object-cover shrink-0 border border-slate-200 bg-white"
                    fallbackTitle={doc.full_name}
                  />
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-[#0C171A]">{doc.full_name}</h3>
                    <p className="text-sm font-semibold text-[#26256C] mt-0.5">{doc.specialty_label}</p>
                    <p className="text-xs text-[#666B68] mt-1 tabular-nums">{doc.council_register}</p>
                    {doc.available_hours ? (
                      <p className="text-xs text-[#666B68] mt-2 inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#26256C]" />
                        {doc.available_hours}
                      </p>
                    ) : null}
                    <div className="mt-4">
                      <Link
                        to={`/agendar?tipo=Consulta+M%C3%A9dica&medico=${encodeURIComponent(doc.id)}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#26256C] hover:bg-[#1B1A52] px-4 py-2 rounded-lg transition-colors"
                      >
                        Solicitar horário
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Orientações ao Paciente */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="text-2xl font-bold text-[#0C171A]">O que levar no dia da sua consulta</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#666B68]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                <span>Documento oficial com foto e carteirinha do convênio (se aplicável).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                <span>Pedidos médicos e laudos de exames laboratoriais ou de imagem recentes.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                <span>Lista atualizada dos medicamentos e suplementos em uso contínuo.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                <span>Chegar com pelo menos 15 minutos de antecedência para conferência cadastral.</span>
              </li>
            </ul>
          </div>
          <div className="lg:col-span-4 bg-[#F2F7F5] rounded-xl p-6 space-y-3">
            <p className="text-sm font-bold text-[#0C171A]">Dúvidas sobre especialidades?</p>
            <p className="text-xs text-[#666B68] leading-relaxed">
              Fale com a nossa recepção para confirmar agendas médicas e orientações de preparo.
            </p>
            <a
              href={`tel:${(s?.phone_primary || '6936422029').replace(/\D/g, '')}`}
              className="inline-flex items-center gap-2 text-sm font-bold text-[#26256C] tabular-nums"
            >
              <Phone className="w-4 h-4" />
              {s?.phone_primary || '(69) 3642-2029'}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
