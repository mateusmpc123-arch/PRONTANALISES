import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CalendarCheck,
  Clock,
  FileCheck2,
  Home,
  Instagram,
  Facebook,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Shield,
  UserCircle2,
  X,
} from 'lucide-react';
import { useSite } from '../context/SiteContext';
import { SafeImage } from './SafeImage';
import { CookieBanner } from './CookieBanner';

export function Layout({ children }: { children: React.ReactNode }) {
  const { siteData } = useSite();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const s = siteData?.settings;

  const menus = siteData?.menus?.filter((m) => m.location === 'header') || [
    { id: '1', location: 'header', label: 'Início', href: '/', is_external: 0, sort_order: 1 },
    { id: '2', location: 'header', label: 'Sobre nós', href: '/sobre-nos', is_external: 0, sort_order: 2 },
    { id: '3', location: 'header', label: 'Exames laboratoriais', href: '/exames-laboratoriais', is_external: 0, sort_order: 3 },
    { id: '4', location: 'header', label: 'Consultas médicas', href: '/consultas-medicas', is_external: 0, sort_order: 4 },
    { id: '5', location: 'header', label: 'Corpo clínico', href: '/corpo-clinico', is_external: 0, sort_order: 5 },
    { id: '6', location: 'header', label: 'Convênios', href: '/convenios', is_external: 0, sort_order: 6 },
    { id: '7', location: 'header', label: 'Blog e notícias', href: '/blog', is_external: 0, sort_order: 7 },
    { id: '8', location: 'header', label: 'Contato', href: '/contato', is_external: 0, sort_order: 8 },
    { id: '9', location: 'header', label: 'Área do paciente', href: '/portal-do-paciente', is_external: 0, sort_order: 9 },
  ];

  const isActive = (href: string) => {
    if (href === '/') return location.pathname === '/';
    return location.pathname.startsWith(href);
  };

  const isAdminRoute = location.pathname.startsWith('/admin');
  const isInstallRoute = location.pathname.startsWith('/install');
  const isPortalRoute = location.pathname.startsWith('/portal-do-paciente');

  if (isAdminRoute || isInstallRoute) {
    return <div className="min-h-screen bg-[#F8FAFC] text-[#0C171A]">{children}</div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0C171A] pb-16 md:pb-0">
      {/* Top Info Bar */}
      <div className="hidden lg:block bg-[#26256C] text-white text-xs">
        <div className="max-w-[1280px] mx-auto px-6 py-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <a href={`tel:${(s?.phone_primary || '6936422029').replace(/\D/g, '')}`} className="inline-flex items-center gap-1.5 hover:text-slate-200 transition-colors whitespace-nowrap tabular-nums">
              <Phone className="w-3.5 h-3.5" />
              <span>{s?.phone_primary || '(69) 3642-2029'}</span>
            </a>
            <a href={`mailto:${s?.email || 'prontanalises@gmail.com'}`} className="inline-flex items-center gap-1.5 hover:text-slate-200 transition-colors whitespace-nowrap">
              <Mail className="w-3.5 h-3.5" />
              <span>{s?.email || 'prontanalises@gmail.com'}</span>
            </a>
            <span className="inline-flex items-center gap-1.5 text-slate-200 whitespace-nowrap">
              <Clock className="w-3.5 h-3.5" />
              <span>{s?.opening_hours || 'Segunda a Sábado, 06h30 - 17h00'}</span>
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <a
              href={s?.instagram_url || 'https://www.instagram.com/prontanalises/'}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram oficial Prontanálises"
              className="hover:text-slate-200 transition-colors"
            >
              <Instagram className="w-3.5 h-3.5" />
            </a>
            <a
              href={s?.facebook_url || 'https://www.facebook.com/profile.php?id=100090144604353'}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook oficial Prontanálises"
              className="hover:text-slate-200 transition-colors"
            >
              <Facebook className="w-3.5 h-3.5" />
            </a>
            <Link
              to="/resultados-de-exames"
              className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-1 rounded text-white font-semibold transition-colors whitespace-nowrap"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Resultado do meu exame
            </Link>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <Link to="/" className="shrink-0 flex items-center" aria-label="Prontanálises Medicina Diagnóstica - Início">
            <SafeImage
              src={s?.logo_url || '/images/original/pront-hor-2.png'}
              alt="Prontanálises – Medicina Diagnóstica"
              className="h-11 sm:h-12 w-auto object-contain"
              fallbackTitle="Prontanálises"
            />
          </Link>

          <nav aria-label="Menu principal" className="hidden xl:flex items-center gap-5">
            {menus.map((item) => (
              <Link
                key={item.id}
                to={item.href}
                className={`text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  isActive(item.href)
                    ? 'text-[#26256C] border-[#26256C]'
                    : 'text-[#0C171A]/80 border-transparent hover:text-[#26256C]'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            <Link
              to="/agendar"
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#26256C] hover:bg-[#1B1A52] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Agendar atendimento
            </Link>
            <Link
              to="/resultados-de-exames"
              className="px-4 py-2.5 text-xs font-semibold text-[#26256C] bg-[#F2F7F5] hover:bg-slate-200 border border-[#26256C]/15 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Resultado do meu exame
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="xl:hidden p-2.5 rounded-lg border border-slate-200 text-[#0C171A] hover:bg-slate-50"
            aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile / Tablet Drawer */}
        {mobileOpen ? (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
            {menus.map((item) => (
              <Link
                key={item.id}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3 py-2.5 rounded-lg text-sm font-semibold ${
                  isActive(item.href) ? 'bg-[#F2F7F5] text-[#26256C]' : 'text-[#0C171A] hover:bg-slate-50'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link
                to="/agendar"
                onClick={() => setMobileOpen(false)}
                className="text-center px-4 py-3 rounded-lg bg-[#26256C] text-white text-sm font-semibold"
              >
                Agendar atendimento
              </Link>
              <Link
                to="/resultados-de-exames"
                onClick={() => setMobileOpen(false)}
                className="text-center px-4 py-3 rounded-lg bg-[#F2F7F5] text-[#26256C] text-sm font-semibold"
              >
                Resultado do meu exame
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Institutional Footer */}
      <footer className="bg-[#0C171A] text-slate-300 mt-16">
        <div className="max-w-[1280px] mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          <div>
            <div className="bg-white inline-block rounded-lg px-3 py-2 mb-4">
              <SafeImage
                src={s?.logo_url || '/images/original/pront-hor-2.png'}
                alt="Prontanálises Medicina Diagnóstica"
                className="h-9 w-auto object-contain"
              />
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              Laboratório de análises clínicas e consultas médicas em São Miguel do Guaporé – RO. Tecnologia, precisão
              e cuidado humanizado em todas as etapas.
            </p>
            {s?.cnpj ? <p className="mt-3 text-xs text-slate-400 tabular-nums">CNPJ: {s.cnpj}</p> : null}
          </div>

          <div>
            <h3 className="text-white font-semibold text-base mb-4">Links rápidos</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/" className="hover:text-white transition-colors">Início</Link></li>
              <li><Link to="/sobre-nos" className="hover:text-white transition-colors">Sobre nós</Link></li>
              <li><Link to="/corpo-clinico" className="hover:text-white transition-colors">Corpo clínico</Link></li>
              <li><Link to="/convenios" className="hover:text-white transition-colors">Convênios</Link></li>
              <li><Link to="/blog" className="hover:text-white transition-colors">Blog e notícias</Link></li>
              <li><Link to="/portal-do-paciente" className="hover:text-white transition-colors">Área do paciente</Link></li>
              {(siteData?.menus?.filter((m) => m.location === 'footer') || []).map((fm) => (
                <li key={fm.id}>
                  {fm.is_external || /^https?:\/\//i.test(fm.href) ? (
                    <a href={fm.href} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                      {fm.label}
                    </a>
                  ) : (
                    <Link to={fm.href} className="hover:text-white transition-colors">{fm.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-white font-semibold text-base mb-4">Serviços e Resultados</h3>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/exames-laboratoriais" className="hover:text-white transition-colors">Exames laboratoriais</Link></li>
              <li><Link to="/consultas-medicas" className="hover:text-white transition-colors">Consultas médicas</Link></li>
              <li><Link to="/agendar" className="hover:text-white transition-colors">Agendar atendimento</Link></li>
              <li><Link to="/resultados-de-exames" className="hover:text-white transition-colors">Resultados de exames</Link></li>
              <li><Link to="/contato" className="hover:text-white transition-colors">Fale conosco</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-semibold text-base mb-4">Contato e Privacidade</h3>
            <ul className="space-y-2.5 text-sm text-slate-300">
              <li>{s?.address || 'Av. Capitão Silvio, 61 B – Centro'}, {s?.city || 'São Miguel do Guaporé'} – {s?.state_abbr || 'RO'}</li>
              <li className="tabular-nums">Telefone: {s?.phone_primary || '(69) 3642-2029'}</li>
              <li className="tabular-nums">WhatsApp: {s?.phone_whatsapp || '(69) 99311-0907'}</li>
              <li>E-mail: {s?.email || 'prontanalises@gmail.com'}</li>
              <li className="pt-2 flex items-center gap-3">
                <a
                  href={s?.instagram_url || 'https://www.instagram.com/prontanalises/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-300 hover:text-white"
                  aria-label="Instagram Prontanálises"
                >
                  <Instagram className="w-5 h-5" />
                </a>
                <a
                  href={s?.facebook_url || 'https://www.facebook.com/profile.php?id=100090144604353'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-300 hover:text-white"
                  aria-label="Facebook Prontanálises"
                >
                  <Facebook className="w-5 h-5" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-800">
          <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <p className="tabular-nums">
              Prontanálises Medicina Diagnóstica © {new Date().getFullYear()} · Todos os direitos reservados.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link to="/privacidade" className="hover:text-white transition-colors">Política de Privacidade</Link>
              <Link to="/cookies" className="hover:text-white transition-colors">Política de Cookies</Link>
              <Link to="/termos-de-uso" className="hover:text-white transition-colors">Termos de Uso</Link>
              <Link to="/lgpd" className="hover:text-white transition-colors inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                Canal LGPD
              </Link>
              <Link to="/admin" className="hover:text-white transition-colors inline-flex items-center gap-1">
                <UserCircle2 className="w-3.5 h-3.5" />
                Área administrativa
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Button (configurable in admin, not shown inside sensitive private portal) */}
      {!isPortalRoute ? (
        <a
          href={s?.whatsapp_url || 'https://wa.me/556936422029'}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Atendimento via WhatsApp Prontanálises"
          className="fixed bottom-20 md:bottom-6 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold shadow-lg transition-transform hover:scale-105"
        >
          <MessageCircle className="w-4 h-4" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      ) : null}

      {/* Mobile Bottom Thumb Navigation (<= 15% viewport height) */}
      <nav
        aria-label="Atalhos rápidos mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 grid grid-cols-4 h-14 text-[11px] font-semibold"
      >
        <Link to="/" className={`flex flex-col items-center justify-center gap-0.5 ${isActive('/') ? 'text-[#26256C]' : 'text-[#666B68]'}`}>
          <Home className="w-4 h-4" />
          <span>Início</span>
        </Link>
        <Link to="/agendar" className={`flex flex-col items-center justify-center gap-0.5 ${isActive('/agendar') ? 'text-[#26256C]' : 'text-[#666B68]'}`}>
          <CalendarCheck className="w-4 h-4" />
          <span>Agendar</span>
        </Link>
        <Link to="/resultados-de-exames" className={`flex flex-col items-center justify-center gap-0.5 ${isActive('/resultados-de-exames') ? 'text-[#26256C]' : 'text-[#666B68]'}`}>
          <FileCheck2 className="w-4 h-4" />
          <span>Resultados</span>
        </Link>
        <Link to="/contato" className={`flex flex-col items-center justify-center gap-0.5 ${isActive('/contato') ? 'text-[#26256C]' : 'text-[#666B68]'}`}>
          <Phone className="w-4 h-4" />
          <span>Contato</span>
        </Link>
      </nav>

      <CookieBanner />
    </div>
  );
}
