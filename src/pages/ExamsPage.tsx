import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FlaskConical, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ExamCategory, ExamItem } from '../types';

export function ExamsPage() {
  const [categories, setCategories] = useState<ExamCategory[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [selectedCat, setSelectedCat] = useState('todos');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedCat !== 'todos') params.set('categoria', selectedCat);
    if (search.trim()) params.set('q', search.trim());

    apiFetch<{ categories: ExamCategory[]; exams: ExamItem[] }>(`/api/public/exams?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setCategories(res.categories);
        setExams(res.exams);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [selectedCat, search]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
      <div className="max-w-3xl mb-10">
        <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Catálogo de Exames</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">
          Exames Laboratoriais e Diagnósticos
        </h1>
        <p className="text-base text-[#666B68] leading-relaxed">
          Consulte os exames disponibilizados pela Prontanálises Medicina Diagnóstica, verifique as orientações gerais
          de preparo e solicite seu agendamento.
        </p>
      </div>

      {/* Search & Category Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-8 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#666B68] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar exame por nome ou finalidade (ex.: Hemograma, Glicemia, Ultrassonografia)..."
            aria-label="Pesquisar exame"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#26256C]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCat('todos')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedCat === 'todos' ? 'bg-[#26256C] text-white' : 'bg-[#F2F7F5] text-[#0C171A] hover:bg-slate-200'
            }`}
          >
            Todos os exames
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.slug)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedCat === cat.slug ? 'bg-[#26256C] text-white' : 'bg-[#F2F7F5] text-[#0C171A] hover:bg-slate-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-44 bg-slate-200/70 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : exams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FlaskConical className="w-8 h-8 text-[#26256C] mx-auto mb-3 opacity-60" />
          <h2 className="text-lg font-bold text-[#0C171A] mb-1">Nenhum exame encontrado</h2>
          <p className="text-sm text-[#666B68] mb-5">
            Caso precise confirmar a realização de um exame específico, entre em contato com nossa equipe.
          </p>
          <Link to="/contato" className="inline-flex px-5 py-2.5 rounded-lg bg-[#26256C] text-white text-sm font-semibold">
            Consultar equipe
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {exams.map((exam) => (
            <article key={exam.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#26256C] mb-1.5">{exam.category_name}</p>
                <h2 className="text-lg font-bold text-[#0C171A] mb-2">{exam.name}</h2>
                <p className="text-sm text-[#666B68] leading-relaxed mb-4">{exam.short_description}</p>
                <div className="text-xs text-[#666B68] space-y-1 border-t border-slate-100 pt-3">
                  <p><strong className="text-[#0C171A]">Material:</strong> {exam.sample_type}</p>
                  <p><strong className="text-[#0C171A]">Jejum:</strong> {exam.fasting_required}</p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <Link
                  to={`/exames-laboratoriais/${exam.slug}`}
                  className="text-xs font-semibold text-[#26256C] hover:underline inline-flex items-center gap-1"
                >
                  Ver preparo e detalhes <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to={`/agendar?exame=${encodeURIComponent(exam.name)}`}
                  className="px-3.5 py-2 rounded-lg bg-[#F2F7F5] hover:bg-slate-200 text-[#26256C] text-xs font-semibold whitespace-nowrap"
                >
                  Agendar
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="mt-10 bg-[#F2F7F5] border border-slate-200 rounded-xl p-5 text-xs text-[#666B68] leading-relaxed">
        <strong className="text-[#0C171A]">Aviso clínico importante:</strong> Todas as orientações de preparo possuem
        caráter informativo e devem ser confirmadas conforme sua solicitação médica. Não suspenda medicamentos de uso
        contínuo sem orientação expressa do seu médico.
      </div>
    </div>
  );
}
