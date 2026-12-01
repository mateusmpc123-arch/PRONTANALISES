export interface SiteSettings {
  company_name: string;
  segment: string;
  address: string;
  city: string;
  state: string;
  state_abbr: string;
  postal_code: string;
  country: string;
  phone_primary: string;
  phone_whatsapp: string;
  whatsapp_url: string;
  email: string;
  opening_hours: string;
  opening_hours_detail: string;
  results_portal_url: string;
  results_mode: 'external' | 'internal';
  instagram_url: string;
  facebook_url: string;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  ink_color: string;
  surface_tint: string;
  font_family: string;
  cnpj: string;
  technical_director: string;
  counter_exams: string;
  counter_years: string;
  counter_patients: string;
  seo_title: string;
  seo_description: string;
  gsc_verification: string;
  map_lat: string;
  map_lng: string;
  pncq_certified_note: string;
  [key: string]: string;
}

export interface MenuItem {
  id: string;
  location: string;
  label: string;
  href: string;
  is_external: number;
  is_visible?: number;
  sort_order: number;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  image_url: string | null;
  cta_primary_label: string;
  cta_primary_href: string;
  cta_secondary_label: string;
  cta_secondary_href: string;
  is_active: number;
}

export interface PageSection {
  id: string;
  page_id: string;
  section_key: string;
  title: string;
  subtitle: string | null;
  body: string | null;
  cta_primary_label: string | null;
  cta_primary_href: string | null;
  cta_secondary_label: string | null;
  cta_secondary_href: string | null;
  image_url: string | null;
  extra_json: string | null;
  is_visible: number;
  sort_order: number;
}

export interface ServiceItem {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  full_description: string;
  category: string;
  image_url: string | null;
  icon_name: string;
  cta_label: string;
  cta_href: string;
}

export interface InsuranceProvider {
  id: string;
  name: string;
  slug: string;
  logo_url: string;
  description: string | null;
  is_confirmed: number;
  is_active: number;
}

export interface Doctor {
  id: string;
  slug: string;
  full_name: string;
  photo_url: string | null;
  specialty_id: string | null;
  specialty_label: string;
  council_register: string;
  rqe: string | null;
  education: string | null;
  experience: string | null;
  biography: string | null;
  available_hours: string | null;
  services_performed: string | null;
  is_active: number;
}

export interface Specialty {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export interface ExamCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface ExamItem {
  id: string;
  slug: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  name: string;
  short_description: string;
  purpose: string;
  preparation_instructions: string;
  fasting_required: string;
  sample_type: string;
  estimated_turnaround: string;
  availability_info: string;
  additional_notes: string | null;
  clinically_reviewed: number;
  reviewed_by: string | null;
  is_active: number;
}

export interface BlogCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content_html?: string;
  cover_image_url: string | null;
  category_id?: string | null;
  category_name: string | null;
  category_slug: string | null;
  author_name: string;
  technical_reviewer?: string | null;
  status?: string;
  comments_enabled?: number;
  meta_title?: string | null;
  meta_description?: string | null;
  tags?: string;
  published_at: string | null;
  scheduled_for?: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
  mfaEnabled: boolean;
  mfaVerified: boolean;
}
