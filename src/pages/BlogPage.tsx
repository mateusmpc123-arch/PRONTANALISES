import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SafeImage } from '../components/SafeImage';
import type { BlogCategory, BlogPost } from '../types';

export function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [activeCat, setActiveCat] = useState('todas');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (activeCat !== 'todas') params.set('categoria', activeCat);
    if (search.trim()) params.set('q', search.trim());
    apiFetch<{ categories: BlogCategory[]; posts: BlogPost[] }>(`/api/public/blog?${params.toString()}`)
      .then((res) => {
        setCategories(res.categories || []);
        setPosts(res.posts || []);
      })
      .finally(() => setLoading(false));
  }, [activeCat, search]);

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#F2F7F5] border-b border-slate-200 py-14">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">Blog e Notícias</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-4">
            Orientação em saúde, exames laboratoriais e prevenção
          </h1>
          <p className="text-base text-[#666B68] max-w-3xl leading-relaxed">
            Conteúdos informativos preparados com linguagem acessível para ajudar você a entender melhor o preparo de
            exames e cuidados preventivos.
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center mb-8">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveCat('todas')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeCat === 'todas'
                  ? 'bg-[#26256C] text-white'
                  : 'bg-white border border-slate-200 text-[#0C171A] hover:bg-slate-50'
              }`}
            >
              Todos os temas
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.slug)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  activeCat === c.slug
                    ? 'bg-[#26256C] text-white'
                    : 'bg-white border border-slate-200 text-[#0C171A] hover:bg-slate-50'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar artigo..."
              aria-label="Buscar artigo no blog"
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#26256C]"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="h-80 bg-slate-200/70 rounded-xl animate-pulse" />
            <div className="h-80 bg-slate-200/70 rounded-xl animate-pulse" />
            <div className="h-80 bg-slate-200/70 rounded-xl animate-pulse" />
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <BookOpen className="w-8 h-8 text-[#26256C] mx-auto mb-3" />
            <h2 className="text-lg font-bold text-[#0C171A]">Nenhum artigo encontrado</h2>
            <p className="text-sm text-[#666B68] mt-1">Tente limpar a busca ou selecionar outra categoria.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {posts.map((post) => (
              <article
                key={post.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-48 bg-slate-100 overflow-hidden">
                    <SafeImage
                      src={post.cover_image_url || undefined}
                      alt={post.title}
                      className="w-full h-full object-cover"
                      fallbackTitle={post.category_name || 'Blog Prontanálises'}
                    />
                  </div>
                  <div className="p-6">
                    <div className="flex items-center gap-2 text-xs text-[#666B68] mb-2">
                      <span className="font-semibold text-[#26256C]">{post.category_name || 'Saúde'}</span>
                      <span aria-hidden="true">·</span>
                      <time className="tabular-nums">
                        {post.published_at ? new Date(post.published_at).toLocaleDateString('pt-BR') : ''}
                      </time>
                    </div>
                    <h2 className="text-lg font-bold text-[#0C171A] leading-snug mb-2">{post.title}</h2>
                    <p className="text-sm text-[#666B68] leading-relaxed line-clamp-3">{post.excerpt}</p>
                  </div>
                </div>
                <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-[#666B68] truncate">{post.author_name}</span>
                  <Link
                    to={`/blog/${post.slug}`}
                    className="font-semibold text-[#26256C] hover:text-[#1B1A52] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    Ler artigo <ArrowRight className="w-3.5 h-3.5" />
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
