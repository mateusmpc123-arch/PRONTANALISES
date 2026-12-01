import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type {
  Banner,
  BlogPost,
  Doctor,
  ExamCategory,
  InsuranceProvider,
  MenuItem,
  PageSection,
  ServiceItem,
  SiteSettings,
  Specialty,
} from '../types';

export interface SiteData {
  settings: SiteSettings;
  clinicalModuleEnabled?: boolean;
  menus: MenuItem[];
  banners: Banner[];
  homeSections: PageSection[];
  services: ServiceItem[];
  insuranceProviders: InsuranceProvider[];
  recentPosts: BlogPost[];
  examCategories: ExamCategory[];
  doctors: Doctor[];
  specialties: Specialty[];
}

interface SiteContextValue {
  siteData: SiteData | null;
  loading: boolean;
  error: string | null;
  refreshSiteData: () => Promise<void>;
}

const DEFAULT_SETTINGS: SiteSettings = {
  company_name: 'Prontanálises – Medicina Diagnóstica',
  segment: 'Laboratório de análises clínicas e consultas médicas',
  address: 'Av. Capitão Silvio, 61 B – Centro',
  city: 'São Miguel do Guaporé',
  state: 'Rondônia',
  state_abbr: 'RO',
  postal_code: '76932-000',
  country: 'Brasil',
  phone_primary: '(69) 3642-2029',
  phone_whatsapp: '(69) 99311-0907',
  whatsapp_url: 'https://wa.me/556936422029',
  email: 'prontanalises@gmail.com',
  opening_hours: 'Segunda-feira a Sábado, das 06h30 às 17h00',
  opening_hours_detail: 'Segunda a Sexta: 06h30 às 17h00 | Sábado: 06h30 às 12h00',
  results_portal_url: 'https://www.laboratorioprontanalises.com.br/',
  results_mode: 'external',
  instagram_url: 'https://www.instagram.com/prontanalises/',
  facebook_url: 'https://www.facebook.com/profile.php?id=100090144604353',
  logo_url: '/images/original/pront-hor-2.png',
  favicon_url: '/images/original/ICON-PRONT.png',
  primary_color: '#26256c',
  ink_color: '#0c171a',
  surface_tint: '#f2f7f5',
  font_family: 'Rethink Sans',
  cnpj: '',
  technical_director: '',
  counter_exams: '',
  counter_years: '',
  counter_patients: '',
  seo_title: 'Prontanálises Medicina Diagnóstica | Exames e Consultas em São Miguel do Guaporé – RO',
  seo_description:
    'A Prontanálises Medicina Diagnóstica oferece exames laboratoriais e consultas médicas em São Miguel do Guaporé, Rondônia.',
  gsc_verification: '',
  map_lat: '-11.6939',
  map_lng: '-62.7192',
  pncq_certified_note: 'Controle de Qualidade PNCQ · Plantão 24h · Coletas Domiciliar, Hospitalar e Empresarial',
};

const SiteContext = createContext<SiteContextValue>({
  siteData: null,
  loading: true,
  error: null,
  refreshSiteData: async () => {},
});

export function SiteProvider({ children }: { children: React.ReactNode }) {
  const [siteData, setSiteData] = useState<SiteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshSiteData = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<SiteData>('/api/public/site-data');
      setSiteData({
        ...data,
        settings: { ...DEFAULT_SETTINGS, ...data.settings },
      });
      if (data.settings?.seo_title) {
        document.title = data.settings.seo_title;
      }
      if (data.settings?.seo_description) {
        let descMeta = document.querySelector('meta[name="description"]');
        if (!descMeta) {
          descMeta = document.createElement('meta');
          descMeta.setAttribute('name', 'description');
          document.head.appendChild(descMeta);
        }
        descMeta.setAttribute('content', data.settings.seo_description);
      }
      if (data.settings?.gsc_verification?.trim()) {
        let gscMeta = document.querySelector('meta[name="google-site-verification"]');
        if (!gscMeta) {
          gscMeta = document.createElement('meta');
          gscMeta.setAttribute('name', 'google-site-verification');
          document.head.appendChild(gscMeta);
        }
        gscMeta.setAttribute('content', data.settings.gsc_verification.trim());
      }
      if (data.settings?.primary_color) {
        document.documentElement.style.setProperty('--color-brand-primary', data.settings.primary_color);
      }
      if (data.settings?.ink_color) {
        document.documentElement.style.setProperty('--color-brand-ink', data.settings.ink_color);
      }
      if (data.settings?.surface_tint) {
        document.documentElement.style.setProperty('--color-brand-surface', data.settings.surface_tint);
      }
      if (data.settings?.font_family) {
        document.body.style.fontFamily = `'${data.settings.font_family.replace(/['"]/g, '')}', sans-serif`;
      }
      if (data.settings?.favicon_url?.trim()) {
        let iconLink = document.querySelector('link[rel="icon"]');
        if (!iconLink) {
          iconLink = document.createElement('link');
          iconLink.setAttribute('rel', 'icon');
          document.head.appendChild(iconLink);
        }
        iconLink.setAttribute('href', data.settings.favicon_url.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados da clínica.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSiteData();
  }, [refreshSiteData]);

  return (
    <SiteContext.Provider value={{ siteData, loading, error, refreshSiteData }}>
      {children}
    </SiteContext.Provider>
  );
}

export function useSite() {
  return useContext(SiteContext);
}
