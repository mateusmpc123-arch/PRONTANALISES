import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  FileCheck2,
  FlaskConical,
  HeartHandshake,
  Lock,
  Microscope,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { useSite } from '../context/SiteContext';
import { SafeImage } from '../components/SafeImage';
import { InteractiveMap } from '../components/InteractiveMap';
import type { PageSection } from '../types';

function AnimatedCounter({ value, label }: { value: string; label: string }) {
  const num = Number(value.replace(/\D/g, ''));
  const [display, setDisplay] = useState(0);
  const started = useRef(false);
  const elRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!num || started.current) return;
    const el = elRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !started.current) {
          started.current = true;
          const start = performance.now();
          const duration = 900;
          const tick = (now: number) => {
            const p = Math.min((now - start) / duration, 1);
            setDisplay(Math.round(p * num));
            if (p < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [num]);

  if (!num) return null;
  return (
    <div ref={elRef} className="bg-white border border-slate-200 rounded-xl p-6 text-center">
      <p className="text-3xl sm:text-4xl font-bold text-[#26256C] tabular-nums">
        {display.toLocaleString('pt-BR')}+
      </p>
      <p className="mt-1 text-sm font-medium text-[#666B68]">{label}</p>
    </div>
  );
}

function getServiceIcon(iconName: string) {
  switch (iconName) {
    case 'FlaskConical':
      return <FlaskConical className="w-6 h-6" />;
    case 'Activity':
      return <Activity className="w-6 h-6" />;
    default:
      return <Stethoscope className="w-6 h-6" />;
  }
}

export function HomePage() {
  const { siteData, loading } = useSite();
  const s = siteData?.settings;
  const banner = siteData?.banners?.[0];
  const sections = siteData?.homeSections || [];

  const renderSection = (sec: PageSection) => {
    switch (sec.section_key) {
      case 'service_cards':
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 -mt-8 relative z-10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-mono font-semibold text-[#26256C]">01</span>
                    <Stethoscope className="w-6 h-6 text-[#26256C]" />
                  </div>
                  <h2 className="text-xl font-bold text-[#0C171A] mb-2">Consultas médicas</h2>
                  <p className="text-sm text-[#666B68] leading-relaxed">
                    Atendimento médico voltado à avaliação, orientação e acompanhamento da saúde.
                  </p>
                </div>
                <Link
                  to="/consultas-medicas"
                  className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#26256C] hover:text-[#1B1A52]"
                >
                  Conhecer consultas <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-mono font-semibold text-[#26256C]">02</span>
                    <FlaskConical className="w-6 h-6 text-[#26256C]" />
                  </div>
                  <h2 className="text-xl font-bold text-[#0C171A] mb-2">Exames laboratoriais</h2>
                  <p className="text-sm text-[#666B68] leading-relaxed">
                    Exames destinados à prevenção, investigação diagnóstica e acompanhamento da saúde.
                  </p>
                </div>
                <Link
                  to="/exames-laboratoriais"
                  className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#26256C] hover:text-[#1B1A52]"
                >
                  Conhecer exames <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="bg-[#26256C] text-white rounded-xl p-7 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-mono font-semibold text-slate-300">03</span>
                    <FileCheck2 className="w-6 h-6 text-white" />
                  </div>
                  <h2 className="text-xl font-bold text-white mb-2">Resultados de exames</h2>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    Consulte seus resultados por meio de um ambiente digital seguro e de acesso individual.
                  </p>
                </div>
                <Link
                  to="/resultados-de-exames"
                  className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-slate-200"
                >
                  Acessar resultados <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </section>
        );

      case 'about_us': {
        let highlights: string[] = [];
        try {
          if (sec.extra_json) highlights = JSON.parse(sec.extra_json);
        } catch {
          highlights = [];
        }
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 bg-white">
                <SafeImage
                  src={sec.image_url || '/images/original/63-600x525.jpg'}
                  alt="Atendimento médico na Prontanálises Medicina Diagnóstica"
                  className="w-full h-full min-h-[320px] object-cover"
                  fallbackTitle="Prontanálises Medicina Diagnóstica"
                />
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
                  {sec.subtitle || 'Sobre nós'}
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight leading-tight mb-5">
                  {sec.title}
                </h2>
                <div className="space-y-4 text-base text-[#666B68] leading-relaxed">
                  {(sec.body || '').split('\n\n').map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>

                {highlights.length > 0 ? (
                  <ul className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#0C171A]">
                        <CheckCircle2 className="w-4 h-4 text-[#26256C] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {sec.cta_primary_label ? (
                  <div className="mt-8">
                    <Link
                      to={sec.cta_primary_href || '/sobre-nos'}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors"
                    >
                      {sec.cta_primary_label}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        );
      }

      case 'our_services':
        return (
          <section key={sec.id} className="bg-[#F2F7F5] py-16 lg:py-20 border-y border-slate-200/70">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
              <div className="max-w-2xl mb-10">
                <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
                  {sec.subtitle || 'Nossos serviços'}
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">{sec.title}</h2>
                {sec.body ? <p className="text-base text-[#666B68] leading-relaxed">{sec.body}</p> : null}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {(siteData?.services || []).map((srv) => (
                  <article
                    key={srv.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-48 overflow-hidden bg-slate-100">
                        <SafeImage
                          src={srv.image_url || undefined}
                          alt={srv.title}
                          className="w-full h-full object-cover"
                          fallbackTitle={srv.title}
                        />
                      </div>
                      <div className="p-6">
                        <div className="flex items-center gap-2.5 text-[#26256C] mb-3">
                          {getServiceIcon(srv.icon_name)}
                          <span className="text-xs font-semibold text-[#666B68]">{srv.category}</span>
                        </div>
                        <h3 className="text-xl font-bold text-[#0C171A] mb-2">{srv.title}</h3>
                        <p className="text-sm text-[#666B68] leading-relaxed">{srv.short_description}</p>
                      </div>
                    </div>
                    <div className="px-6 pb-6">
                      <Link
                        to={srv.cta_href}
                        className="inline-flex items-center gap-2 text-sm font-semibold text-[#26256C] hover:text-[#1B1A52]"
                      >
                        {srv.cta_label} <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );

      case 'differentials': {
        const hasCounters = Boolean(s?.counter_exams || s?.counter_years || s?.counter_patients);
        const diffIcons = [HeartHandshake, UserCheck, CalendarCheck, FileCheck2, Lock, ShieldCheck];
        let items: string[] = [];
        try {
          if (sec.extra_json) items = JSON.parse(sec.extra_json);
        } catch {
          items = [];
        }
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 lg:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
                {sec.subtitle || 'Diferenciais'}
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold text-[#0C171A] tracking-tight mb-3">{sec.title}</h2>
              {sec.body ? <p className="text-base text-[#666B68] leading-relaxed">{sec.body}</p> : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {items.map((label, idx) => {
                const Icon = diffIcons[idx % diffIcons.length];
                return (
                  <div key={label} className="bg-white border border-slate-200 rounded-xl p-6 flex items-start gap-4">
                    <div className="w-10 h-10 rounded-lg bg-[#F2F7F5] text-[#26256C] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-[#0C171A]">{label}</h3>
                      <p className="mt-1 text-xs text-[#666B68]">
                        Padrão Prontanálises de atendimento e segurança diagnóstica.
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Real-only animated counters: rendered ONLY when admin enters real figures */}
            {hasCounters ? (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5">
                {s?.counter_exams ? <AnimatedCounter value={s.counter_exams} label="Exames realizados" /> : null}
                {s?.counter_years ? <AnimatedCounter value={s.counter_years} label="Anos de experiência" /> : null}
                {s?.counter_patients ? <AnimatedCounter value={s.counter_patients} label="Pacientes atendidos" /> : null}
              </div>
            ) : null}
          </section>
        );
      }

      case 'booking_cta':
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6">
            <div className="bg-[#26256C] text-white rounded-2xl p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  {sec.subtitle || 'Agendamento'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-3">{sec.title}</h2>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed">{sec.body}</p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <Link
                  to={sec.cta_primary_href || '/agendar'}
                  className="px-6 py-3.5 rounded-lg bg-white text-[#26256C] hover:bg-slate-100 text-sm font-bold transition-colors whitespace-nowrap"
                >
                  {sec.cta_primary_label || 'Agendar atendimento'}
                </Link>
                <Link
                  to={sec.cta_secondary_href || '/contato'}
                  className="px-6 py-3.5 rounded-lg border border-white/30 text-white hover:bg-white/10 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {sec.cta_secondary_label || 'Falar com nossa equipe'}
                </Link>
              </div>
            </div>
          </section>
        );

      case 'blog_feed':
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
                  {sec.subtitle || 'Conteúdo informativo'}
                </p>
                <h2 className="text-3xl font-bold text-[#0C171A] tracking-tight">{sec.title}</h2>
              </div>
              <Link to="/blog" className="text-sm font-semibold text-[#26256C] hover:text-[#1B1A52] inline-flex items-center gap-1.5">
                Ver todos os artigos <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {(siteData?.recentPosts || []).map((post) => (
                <article key={post.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                  <div>
                    <div className="h-44 overflow-hidden bg-slate-100">
                      <SafeImage
                        src={post.cover_image_url || undefined}
                        alt={post.title}
                        className="w-full h-full object-cover"
                        fallbackTitle={post.category_name || 'Blog Prontanálises'}
                      />
                    </div>
                    <div className="p-5">
                      <div className="flex items-center gap-2 text-xs text-[#666B68] mb-2">
                        <span>{post.category_name || 'Exames'}</span>
                        <span aria-hidden="true">·</span>
                        <time className="tabular-nums">
                          {post.published_at ? new Date(post.published_at).toLocaleDateString('pt-BR') : ''}
                        </time>
                      </div>
                      <h3 className="text-base font-bold text-[#0C171A] leading-snug mb-2">{post.title}</h3>
                      <p className="text-xs text-[#666B68] line-clamp-3 leading-relaxed">{post.excerpt}</p>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-[#666B68] truncate max-w-[130px]">{post.author_name}</span>
                    <Link to={`/blog/${post.slug}`} className="font-semibold text-[#26256C] hover:underline whitespace-nowrap">
                      Ler artigo
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );

      case 'insurance_list':
        return (
          <section key={sec.id} className="bg-[#F2F7F5] py-14 border-y border-slate-200/70">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-1">
                    {sec.subtitle || 'Convênios'}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#0C171A]">{sec.title}</h2>
                </div>
                <Link to="/convenios" className="text-sm font-semibold text-[#26256C] hover:underline inline-flex items-center gap-1.5">
                  Ver todos os convênios <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
                {(siteData?.insuranceProviders || []).map((partner) => (
                  <div
                    key={partner.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-center gap-3"
                  >
                    <SafeImage
                      src={partner.logo_url}
                      alt={`Convênio ${partner.name}`}
                      className="h-16 w-auto object-contain"
                      fallbackTitle={partner.name}
                    />
                    <span className="text-xs font-semibold text-[#0C171A]">{partner.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'location_map':
        return (
          <section key={sec.id} className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16">
            <div className="mb-8">
              <p className="text-xs font-semibold text-[#26256C] uppercase tracking-wider mb-2">
                {sec.subtitle || 'Localização'}
              </p>
              <h2 className="text-3xl font-bold text-[#0C171A]">{sec.title}</h2>
            </div>
            <InteractiveMap />
          </section>
        );

      default:
        return null;
    }
  };

  if (loading && !siteData) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-20 space-y-6">
        <div className="h-72 bg-slate-200/70 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-44 bg-slate-200/70 rounded-xl animate-pulse" />
          <div className="h-44 bg-slate-200/70 rounded-xl animate-pulse" />
          <div className="h-44 bg-slate-200/70 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Hero Banner (Editable via Admin CMS) */}
      <section className="bg-gradient-to-br from-[#F2F7F5] via-white to-[#EEF2FF] border-b border-slate-200/80">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-12 pb-20 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-[#26256C] tracking-wide mb-3">
              Prontanálises Medicina Diagnóstica · São Miguel do Guaporé – RO
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold text-[#0C171A] tracking-tight leading-[1.1] mb-4">
              {banner?.title || 'Diagnósticos rápidos e confiáveis'}
            </h1>
            <p className="text-lg sm:text-xl font-semibold text-[#26256C] mb-3">
              {banner?.subtitle || 'Exames com segurança, rapidez e acompanhamento profissional.'}
            </p>
            <p className="text-base text-[#666B68] leading-relaxed max-w-2xl mb-8">
              {banner?.description ||
                'Na Prontanálises Medicina Diagnóstica, trabalhamos para oferecer um atendimento humanizado, com qualidade e cuidado em todas as etapas.'}
            </p>

            <div className="flex flex-wrap items-center gap-3.5">
              <Link
                to={banner?.cta_primary_href || '/agendar'}
                className="px-6 py-3.5 rounded-lg bg-[#26256C] hover:bg-[#1B1A52] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {banner?.cta_primary_label || 'Agendar exame'}
              </Link>
              <Link
                to={banner?.cta_secondary_href || '/resultados-de-exames'}
                className="px-6 py-3.5 rounded-lg bg-white hover:bg-slate-50 text-[#0C171A] border border-slate-300 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {banner?.cta_secondary_label || 'Ver resultados'}
              </Link>
            </div>

            {s?.pncq_certified_note ? (
              <p className="mt-8 text-xs font-medium text-[#666B68] flex items-center gap-2">
                <Microscope className="w-4 h-4 text-[#26256C] shrink-0" />
                <span>{s.pncq_certified_note}</span>
              </p>
            ) : null}
          </div>

          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <SafeImage
                src={banner?.image_url || '/images/original/Image-1-1.png'}
                alt="Equipe de atendimento Prontanálises Medicina Diagnóstica"
                className="w-full h-[340px] object-contain object-bottom rounded-xl bg-[#F2F7F5]"
                fallbackTitle="Prontanálises Medicina Diagnóstica"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic DB-driven ordered & toggleable sections */}
      {sections.map((sec) => renderSection(sec))}
    </div>
  );
}
