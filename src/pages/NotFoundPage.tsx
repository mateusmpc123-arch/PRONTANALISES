import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="bg-[#F8FAFC] py-24">
      <div className="max-w-xl mx-auto px-4 sm:px-6 text-center bg-white border border-slate-200 rounded-2xl p-10">
        <p className="text-xs font-mono font-semibold text-[#26256C] uppercase tracking-wider mb-2">Erro 404</p>
        <h1 className="text-3xl font-bold text-[#0C171A] mb-3">Página não encontrada</h1>
        <p className="text-sm text-[#666B68] leading-relaxed mb-8">
          O endereço acessado não existe ou foi atualizado no site institucional da Prontanálises Medicina Diagnóstica.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="px-5 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao início
          </Link>
          <Link
            to="/exames-laboratoriais"
            className="px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0C171A] text-sm font-semibold"
          >
            Ver exames
          </Link>
        </div>
      </div>
    </div>
  );
}
