import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CalendarCheck, Share2, UserCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SafeImage } from '../components/SafeImage';
import type { BlogPost } from '../types';

const ALLOWED_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's', 'blockquote',
  'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'code', 'pre', 'span', 'div',
]);

const ALLOWED_ATTRS_BY_TAG: Record<string, Set<string>> = {
  a: new Set(['href', 'name', 'target', 'rel', 'title', 'class']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'class']),
  th: new Set(['colspan', 'rowspan', 'class']),
  td: new Set(['colspan', 'rowspan', 'class']),
};

export function sanitizeBlogHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<[^>]+>/g, '');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const sanitizeNode = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      el.remove();
      return;
    }
    const allowedAttrs = ALLOWED_ATTRS_BY_TAG[tag] || new Set(['class']);
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (!allowedAttrs.has(name) || name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      const val = attr.value.trim();
      if (name === 'href') {
        const safeHref = val.startsWith('/') || /^https?:|^mailto:|^tel:/i.test(val);
        if (!safeHref) el.setAttribute('href', '#');
      }
      if (name === 'src') {
        const safeSrc = val.startsWith('/') || /^https?:\/\//i.test(val);
        if (!safeSrc) el.removeAttribute('src');
      }
    }
    if (tag === 'a') {
      el.setAttribute('rel', 'noopener noreferrer');
    }
    for (const child of Array.from(el.children)) {
      sanitizeNode(child);
    }
  };

  for (const child of Array.from(doc.body.children)) {
    sanitizeNode(child);
  }
  return doc.body.innerHTML;
}

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [related, setRelated] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch<{ post: BlogPost; related: BlogPost[] }>(`/api/public/blog/${encodeURIComponent(slug)}`)
      .then((res) => {
        setPost(res.post);
        setRelated(res.related || []);
        if (res.post?.meta_title || res.post?.title) {
          document.title = `${res.post.meta_title || res.post.title} | Prontanálises`;
        }
      })
      .catch(() => setPost(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <div className="h-10 w-3/4 bg-slate-200 rounded animate-pulse" />
        <div className="h-80 bg-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!post) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="text-2xl font-bold text-[#0C171A]">Artigo não encontrado</h1>
        <p className="text-sm text-[#666B68] mt-2">O conteúdo solicitado pode ter sido arquivado ou movido.</p>
        <Link
          to="/blog"
          className="mt-6 inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#26256C] text-white text-sm font-semibold"
        >
          Voltar ao blog
        </Link>
      </div>
    );
  }

  const safeHtml = sanitizeBlogHtml(post.content_html || '');

  return (
    <div className="bg-[#F8FAFC] py-12">
      <article className="max-w-4xl mx-auto px-4 sm:px-6">
        <Link to="/blog" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26256C] hover:underline mb-6">
          <ArrowLeft className="w-4 h-4" />
          Voltar para Blog e Notícias
        </Link>

        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#666B68] mb-3">
            <span className="font-semibold text-[#26256C]">{post.category_name || 'Saúde'}</span>
            <span aria-hidden="true">·</span>
            <time className="tabular-nums">
              {post.published_at ? new Date(post.published_at).toLocaleDateString('pt-BR') : ''}
            </time>
            <span aria-hidden="true">·</span>
            <span>{post.author_name}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight leading-tight mb-4">
            {post.title}
          </h1>
          <p className="text-base sm:text-lg text-[#666B68] leading-relaxed">{post.excerpt}</p>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
            {post.technical_reviewer ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#666B68]">
                <UserCheck className="w-4 h-4 text-[#26256C]" />
                {post.technical_reviewer}
              </span>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0C171A] hover:bg-slate-50"
            >
              <Share2 className="w-3.5 h-3.5 text-[#26256C]" />
              {copied ? 'Link copiado' : 'Compartilhar artigo'}
            </button>
          </div>
        </header>

        {post.cover_image_url ? (
          <div className="mb-8 rounded-2xl overflow-hidden border border-slate-200 bg-white">
            <SafeImage
              src={post.cover_image_url}
              alt={post.title}
              className="w-full max-h-[420px] object-cover"
              fallbackTitle={post.title}
            />
          </div>
        ) : null}

        <div
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 prose prose-slate max-w-none prose-headings:text-[#0C171A] prose-p:text-[#334155] prose-a:text-[#26256C]"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        {post.tags ? (
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-[#666B68]">
            <span className="font-semibold text-[#0C171A]">Assuntos relacionados:</span>
            {post.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
              .map((tag) => (
                <Link
                  key={tag}
                  to={`/blog?tag=${encodeURIComponent(tag.toLowerCase())}`}
                  className="px-2.5 py-1 rounded bg-[#F2F7F5] border border-slate-200 text-[#26256C] font-semibold hover:bg-slate-200/70"
                >
                  #{tag}
                </Link>
              ))}
          </div>
        ) : null}

        <div className="mt-8 bg-[#F2F7F5] border border-slate-200 rounded-xl p-5 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#26256C] shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-[#666B68] leading-relaxed">
            <strong className="text-[#0C171A]">Aviso informativo:</strong> Este artigo tem caráter educativo e não
            substitui consulta médica ou avaliação individualizada do seu pedido de exame.
          </p>
        </div>

        <div className="mt-8 bg-[#26256C] text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">Precisa realizar exames ou consulta?</h2>
            <p className="text-sm text-slate-200 mt-1">Solicite seu agendamento online na Prontanálises.</p>
          </div>
          <Link
            to="/agendar"
            className="px-5 py-3 rounded-lg bg-white text-[#26256C] hover:bg-slate-100 text-sm font-bold inline-flex items-center gap-2 shrink-0"
          >
            <CalendarCheck className="w-4 h-4" />
            Agendar atendimento
          </Link>
        </div>

        {related.length > 0 ? (
          <section className="mt-14">
            <h2 className="text-2xl font-bold text-[#0C171A] mb-6">Leia também</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {related.map((r) => (
                <Link
                  key={r.id}
                  to={`/blog/${r.slug}`}
                  className="bg-white border border-slate-200 rounded-xl p-5 hover:border-[#26256C]/40 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#26256C] mb-1">{r.category_name || 'Saúde'}</p>
                    <h3 className="text-base font-bold text-[#0C171A] leading-snug">{r.title}</h3>
                  </div>
                  <p className="text-xs text-[#666B68] mt-3 tabular-nums">
                    {r.published_at ? new Date(r.published_at).toLocaleDateString('pt-BR') : ''}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </div>
  );
}
