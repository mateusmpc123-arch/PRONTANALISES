import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Home, Hospital, Building2, ShieldCheck } from 'lucide-react';
import { useSite } from '../context/SiteContext';
import { SafeImage } from '../components/SafeImage';

export function AboutPage() {
  const { siteData } = useSite();
  const s = siteData?.settings;

  const pillars = [
    'Atendimento humanizado',
    'Tecnologia laboratorial',
    'Cuidado profissional',
    'Segurança das informações',
    'Compromisso com a qualidade',
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Sobre nós</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-5">
            Cuidando da sua saúde com tecnologia, precisão e atendimento humanizado.
          </h1>
          <div className="space-y-4 text-base text-[#666B68] leading-relaxed">
            <p>
              A Prontanálises Medicina Diagnóstica atua em São Miguel do Guaporé – RO na realização de exames
              laboratoriais, diagnóstico por imagem, exames ocupacionais e consultas médicas, oferecendo serviços
              voltados à prevenção, ao diagnóstico e ao acompanhamento contínuo da saúde.
            </p>
            <p>
              Nosso compromisso é proporcionar uma experiência de atendimento acolhedora, com responsabilidade,
              qualidade e respeito aos nossos pacientes.
            </p>
            <p>
              Valorizamos o cuidado individualizado, a segurança das informações clínicas e o aprimoramento contínuo
              dos nossos processos técnicos, contando com controle de qualidade PNCQ (Programa Nacional de Controle de
              Qualidade).
            </p>
          </div>

          <ul className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pillars.map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#0C171A]">
                <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/agendar"
              className="px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors"
            >
              Agendar atendimento
            </Link>
            <Link
              to="/corpo-clinico"
              className="px-6 py-3 rounded-lg bg-[#F2F7F5] hover:bg-slate-200 text-[#0C171A] text-sm font-semibold transition-colors"
            >
              Conhecer corpo clínico
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <SafeImage
              src="/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg"
              alt="Estrutura laboratorial Prontanálises"
              className="w-full h-80 object-cover"
              fallbackTitle="Estrutura Laboratorial Prontanálises"
            />
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0C171A]">
                <ShieldCheck className="w-5 h-5 text-[#26256C]" />
                <span>Controle de Qualidade PNCQ</span>
              </div>
              <p className="text-xs text-[#666B68] leading-relaxed">
                Processos laboratoriais acompanhados pelo Programa Nacional de Controle de Qualidade para garantir
                segurança e confiabilidade nos resultados.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Modalidades de Coleta e Plantão */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <Home className="w-6 h-6 text-[#26256C] mb-3" />
          <h2 className="text-base font-bold text-[#0C171A] mb-1">Coleta Domiciliar</h2>
          <p className="text-xs text-[#666B68]">Conforto e segurança na realização de exames em sua residência.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <Hospital className="w-6 h-6 text-[#26256C] mb-3" />
          <h2 className="text-base font-bold text-[#0C171A] mb-1">Coleta Hospitalar</h2>
          <p className="text-xs text-[#666B68]">Apoio diagnóstico com agilidade para pacientes em ambiente hospitalar.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <Building2 className="w-6 h-6 text-[#26256C] mb-3" />
          <h2 className="text-base font-bold text-[#0C171A] mb-1">Atendimento a Empresas</h2>
          <p className="text-xs text-[#666B68]">Exames admissionais, demissionais, periódicos e coletas corporativas.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <Clock className="w-6 h-6 text-[#26256C] mb-3" />
          <h2 className="text-base font-bold text-[#0C171A] mb-1">Plantão 24h</h2>
          <p className="text-xs text-[#666B68]">
            Atendimento regular: {s?.opening_hours || 'Segunda a Sábado, das 06h30 às 17h00'}, com plantão 24h.
          </p>
        </div>
      </div>
    </div>
  );
}
