import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Clock, GraduationCap, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SafeImage } from '../components/SafeImage';
import type { Doctor, Specialty } from '../types';

export function DoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState('todas');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ doctors: Doctor[]; specialties: Specialty[] }>('/api/public/doctors')
      .then((res) => {
        setDoctors(res.doctors || []);
        setSpecialties(res.specialties || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered =
    selectedSpecialty === 'todas'
      ? doctors
      : doctors.filter((d) =>
          d.specialty_label.toLowerCase().includes(selectedSpecialty.toLowerCase()),
        );

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Corpo Clínico</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-4">
            Profissionais habilitados e compromisso ético com o seu diagnóstico
          </h1>
          <p className="text-base text-[#666B68] max-w-3xl leading-relaxed">
            Conheça os médicos com registro profissional ativo no CRM/RO que atendem na Prontanálises Medicina
            Diagnóstica em São Miguel do Guaporé.
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12">
        {specialties.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 mb-8">
            <button
              type="button"
              onClick={() => setSelectedSpecialty('todas')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                selectedSpecialty === 'todas'
                  ? 'bg-[#26256C] text-white'
                  : 'bg-white border border-slate-200 text-[#0C171A] hover:bg-slate-50'
              }`}
            >
              Todos os profissionais
            </button>
            {specialties.slice(0, 4).map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSelectedSpecialty(sp.name)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  selectedSpecialty === sp.name
                    ? 'bg-[#26256C] text-white'
                    : 'bg-white border border-slate-200 text-[#0C171A] hover:bg-slate-50'
                }`}
              >
                {sp.name}
              </button>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-72 bg-slate-200/70 rounded-xl animate-pulse" />
            <div className="h-72 bg-slate-200/70 rounded-xl animate-pulse" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-base font-semibold text-[#0C171A]">
              Nenhum profissional listado para o filtro selecionado.
            </p>
            <button
              type="button"
              onClick={() => setSelectedSpecialty('todas')}
              className="mt-4 px-5 py-2.5 rounded-lg bg-[#26256C] text-white text-xs font-semibold"
            >
              Mostrar todos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {filtered.map((doc) => (
              <article
                key={doc.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div className="p-6 sm:p-8 flex flex-col sm:flex-row gap-6">
                  <div className="sm:w-44 shrink-0">
                    <SafeImage
                      src={doc.photo_url || undefined}
                      alt={doc.full_name}
                      className="w-full h-56 sm:h-52 object-cover rounded-xl border border-slate-200 bg-[#F2F7F5]"
                      fallbackTitle={doc.full_name}
                    />
                  </div>
                  <div className="flex-1 space-y-3">
                    <div>
                      <p className="text-xs font-semibold text-[#26256C]">{doc.specialty_label}</p>
                      <h2 className="text-2xl font-bold text-[#0C171A] mt-1">{doc.full_name}</h2>
                      <p className="text-xs font-mono text-[#666B68] mt-1 tabular-nums">
                        {doc.council_register}
                        {doc.rqe ? ` · ${doc.rqe}` : ''}
                      </p>
                    </div>

                    {doc.biography ? (
                      <p className="text-sm text-[#666B68] leading-relaxed">{doc.biography}</p>
                    ) : null}

                    {doc.education ? (
                      <p className="text-xs text-[#666B68] flex items-start gap-2">
                        <GraduationCap className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                        <span>{doc.education}</span>
                      </p>
                    ) : null}

                    {doc.services_performed ? (
                      <p className="text-xs text-[#666B68] flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                        <span>Atuação: {doc.services_performed}</span>
                      </p>
                    ) : null}

                    {doc.available_hours ? (
                      <p className="text-xs text-[#666B68] flex items-start gap-2">
                        <Clock className="w-4 h-4 text-[#26256C] shrink-0 mt-0.5" />
                        <span>{doc.available_hours}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="px-6 sm:px-8 py-4 bg-[#F2F7F5]/60 border-t border-slate-100 flex items-center justify-between gap-4">
                  <span className="text-xs text-[#666B68]">Agendamento sujeito à confirmação de agenda</span>
                  <Link
                    to={`/agendar?tipo=${doc.specialty_label.toLowerCase().includes('ultra') ? 'Ultrassonografia' : 'Consulta+M%C3%A9dica'}&medico=${encodeURIComponent(doc.id)}`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    Solicitar agendamento
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
