import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarCheck, CheckCircle2, Clock, FlaskConical, Info } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ExamItem } from '../types';

export function ExamDetailPage() {
  const { slug } = useParams();
  const [exam, setExam] = useState<ExamItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ exam: ExamItem }>(`/api/public/exams/${slug}`)
      .then((res) => active && setExam(res.exam))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-16">
        <div className="h-64 bg-slate-200/70 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-[#0C171A] mb-3">Exame não localizado</h1>
        <Link to="/exames-laboratoriais" className="text-sm font-semibold text-[#26256C] underline">
          Voltar ao catálogo de exames
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
      <Link
        to="/exames-laboratoriais"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#26256C] hover:underline mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Voltar para exames laboratoriais
      </Link>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-8">
        <div>
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">{exam.category_name}</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">{exam.name}</h1>
          <p className="text-base text-[#666B68] leading-relaxed">{exam.short_description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#F2F7F5] rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#26256C] flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4" /> Material coletado
            </p>
            <p className="text-sm font-medium text-[#0C171A]">{exam.sample_type}</p>
          </div>

          <div className="bg-[#F2F7F5] rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#26256C] flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> Necessidade de jejum
            </p>
            <p className="text-sm font-medium text-[#0C171A]">{exam.fasting_required}</p>
          </div>

          <div className="bg-[#F2F7F5] rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#26256C] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Prazo estimado de entrega
            </p>
            <p className="text-sm font-medium text-[#0C171A]">{exam.estimated_turnaround}</p>
          </div>

          <div className="bg-[#F2F7F5] rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#26256C] flex items-center gap-1.5">
              <CalendarCheck className="w-4 h-4" /> Disponibilidade
            </p>
            <p className="text-sm font-medium text-[#0C171A]">{exam.availability_info}</p>
          </div>
        </div>

        <div className="space-y-5 border-t border-slate-100 pt-6">
          <div>
            <h2 className="text-lg font-bold text-[#0C171A] mb-1.5">Finalidade do exame</h2>
            <p className="text-sm text-[#666B68] leading-relaxed">{exam.purpose}</p>
          </div>

          <div>
            <h2 className="text-lg font-bold text-[#0C171A] mb-1.5">Orientações de preparo</h2>
            <p className="text-sm text-[#666B68] leading-relaxed">{exam.preparation_instructions}</p>
          </div>

          {exam.additional_notes ? (
            <div>
              <h2 className="text-lg font-bold text-[#0C171A] mb-1.5">Orientações adicionais</h2>
              <p className="text-sm text-[#666B68] leading-relaxed">{exam.additional_notes}</p>
            </div>
          ) : null}
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950 leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <strong>Atenção:</strong> Não suspenda medicamentos de uso contínuo sem orientação expressa do seu médico.
            {exam.reviewed_by ? ` · Conteúdo revisado por ${exam.reviewed_by}.` : ''}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            to={`/agendar?exame=${encodeURIComponent(exam.name)}`}
            className="px-6 py-3.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors"
          >
            Agendar este exame
          </Link>
          <Link
            to="/contato"
            className="px-6 py-3.5 rounded-lg bg-[#F2F7F5] hover:bg-slate-200 text-[#0C171A] text-sm font-semibold transition-colors"
          >
            Tirar dúvida com a equipe
          </Link>
        </div>
      </div>
    </div>
  );
}
